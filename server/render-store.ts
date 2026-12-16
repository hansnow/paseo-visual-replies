// Portions adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
/// <reference types="node" />
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginHookContext } from "@getpaseo/plugin/server";
type PaseoApi = PluginHookContext["paseo"];
import { HTML_RENDER_POST_MESSAGE } from "../shared/prompts";
import {
  buildHtmlRenderTheme,
  clampHtmlRenderHeight,
  DEFAULT_DARK_PASEO_COLORS,
  encodeThemeFragment,
  findViewportHeightUnit,
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_MAX_TITLE_LENGTH,
  HTML_RENDER_MEASURE_WIDTHS,
  HTML_TIMELINE_KIND,
  injectHtmlRenderBootstrap,
  type ThemeAppearance,
} from "../shared/theme";
import {
  captureHtmlPreview,
  measureHtmlHeights,
  resolveChromeExecutable,
  type ConsoleMessage,
} from "./headless-chrome";

const MIB = 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * MIB;
const MAX_PAGE_BYTES = 25 * MIB;
const MAX_STORED_RENDERS = 250;
const MAX_STORED_PREVIEWS = 60;
const MIN_PREVIEW_WIDTH = 240;
const MAX_PREVIEW_WIDTH = 1600;

const IMAGE_MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  ico: "image/x-icon",
};

const IMAGE_EXTENSIONS = Object.keys(IMAGE_MIME_TYPES).join("|");
const ABSOLUTE_PATH = String.raw`(?:/(?!/)|[a-z]:[\\/])`;
const LOCAL_IMAGE_PATTERN = new RegExp(
  String.raw`(["'\x60])(${ABSOLUTE_PATH}(?:(?!\1)[^\r\n]){0,2048}?\.(?:${IMAGE_EXTENSIONS}))(?:(?<=\.svg)#(?:(?!\1)[^\r\n]){0,2048})?\1` +
    String.raw`|url\(\s*(${ABSOLUTE_PATH}[^\s"'\x60()]{0,2048}?\.(?:${IMAGE_EXTENSIONS}))(?:(?<=\.svg)#[^\s"'\x60()]{0,2048})?\s*\)`,
  "gi",
);

function isImageMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(12, bytes.byteLength)));
  if (
    head.startsWith("\x89PNG") ||
    head.startsWith("\xff\xd8\xff") ||
    head.startsWith("GIF8") ||
    head.startsWith("\0\0\x01\0") ||
    (head.startsWith("BM") && head.slice(6, 10) === "\0\0\0\0") ||
    (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") ||
    /^ftyp(?:avif|avis|mif1)$/.test(head.slice(4, 12))
  ) {
    return true;
  }
  const textHead = new TextDecoder().decode(bytes.subarray(0, Math.min(4096, bytes.byteLength)));
  return /(?:^\s*(?:<\?xml[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*|<!doctype[\s\S]*?>\s*)*)<svg[\s/>]/i.test(
    textHead,
  );
}

async function inlineLocalImages(html: string): Promise<{ html: string; missing: string[] }> {
  const matches: Array<{ start: number; end: number; filePath: string }> = [];

  for (const match of html.matchAll(LOCAL_IMAGE_PATTERN)) {
    const full = match[0]!;
    const matchIndex = match.index ?? 0;
    const rawPath = match[2] ?? match[3];
    if (!rawPath) continue;
    const innerOffset = full.indexOf(rawPath);
    if (innerOffset < 0) continue;
    matches.push({
      start: matchIndex + innerOffset,
      end: matchIndex + innerOffset + rawPath.length,
      filePath: rawPath,
    });
  }

  if (matches.length === 0) {
    return { html, missing: [] };
  }

  const uniquePaths = [...new Set(matches.map((m) => m.filePath))];
  const dataUris = new Map<string, string>();
  const missing: string[] = [];
  let totalAddedBytes = Buffer.byteLength(html, "utf8");

  for (const candidate of uniquePaths) {
    const candidatesToTry = [candidate];
    try {
      const decoded = decodeURIComponent(candidate);
      if (decoded !== candidate && !decoded.includes("\0")) {
        candidatesToTry.push(decoded);
      }
    } catch {
      // ignore malformed percent encoding
    }

    let resolvedBytes: Uint8Array | null = null;
    for (const fileCandidate of candidatesToTry) {
      try {
        const stat = await fs.stat(fileCandidate);
        if (!stat.isFile()) continue;
        if (stat.size > MAX_IMAGE_BYTES) {
          throw new Error(
            `Local image ${candidate} is ${(stat.size / MIB).toFixed(1)} MiB (max 10.0 MiB).`,
          );
        }
        const buf = await fs.readFile(fileCandidate);
        const arr = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
        if (!isImageMagicBytes(arr)) continue;
        resolvedBytes = arr;
        break;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith("Local image ")) {
          throw err;
        }
      }
    }

    if (!resolvedBytes) {
      missing.push(candidate);
      continue;
    }

    const ext = candidate.slice(candidate.lastIndexOf(".") + 1).toLowerCase();
    const mime = IMAGE_MIME_TYPES[ext] ?? "application/octet-stream";
    const uri = `data:${mime};base64,${Buffer.from(resolvedBytes).toString("base64")}`;
    totalAddedBytes += uri.length;
    if (totalAddedBytes > MAX_PAGE_BYTES) {
      throw new Error("With local images inlined, the HTML page exceeds the 25.0 MiB limit.");
    }
    dataUris.set(candidate, uri);
  }

  const parts: string[] = [];
  let cursor = 0;
  for (const ref of matches) {
    const uri = dataUris.get(ref.filePath);
    if (!uri) continue;
    parts.push(html.slice(cursor, ref.start), uri);
    cursor = ref.end;
  }
  parts.push(html.slice(cursor));

  return {
    html: parts.join(""),
    missing,
  };
}

export interface StoredHtmlRender {
  readonly renderId: string;
  readonly title: string;
  readonly height: number;
  readonly heights?: Array<[number, number]>;
  readonly html: string;
  readonly createdAt: number;
}

export interface PreviewPageInput {
  readonly html?: string;
  readonly path?: string;
  readonly width?: number;
  readonly deviceScaleFactor?: number;
  readonly appearance?: ThemeAppearance;
  readonly agentCwd?: string;
}

export interface PreviewPageResult {
  readonly width: number;
  readonly contentHeight: number;
  readonly capturedHeight: number;
  readonly consoleMessages: ReadonlyArray<ConsoleMessage>;
  readonly layoutWarnings: ReadonlyArray<string>;
  readonly missingImages?: ReadonlyArray<string>;
  readonly screenshotPath?: string;
  readonly pngBase64?: string;
}

export interface PublishPageInput {
  readonly html?: string;
  readonly path?: string;
  readonly title: string;
  readonly height: number;
  readonly agentId: string;
  readonly agentCwd?: string;
  readonly paseo: PaseoApi;
}

export class RenderStore {
  private readonly baseDir: string;
  private readonly rendersDir: string;
  private readonly previewsDir: string;
  private readonly memoryCache = new Map<string, StoredHtmlRender>();
  private viewerColors: PluginTheme["colors"] = DEFAULT_DARK_PASEO_COLORS;

  constructor(private readonly getCustomChromePath: () => Promise<string>) {
    this.baseDir = path.join(os.homedir(), ".paseo-visual-replies");
    this.rendersDir = path.join(this.baseDir, "renders");
    this.previewsDir = path.join(this.baseDir, "previews");
  }

  async init(): Promise<void> {
    await fs.mkdir(this.rendersDir, { recursive: true });
    await fs.mkdir(this.previewsDir, { recursive: true });
  }

  setViewerColors(colors: PluginTheme["colors"]): void {
    this.viewerColors = colors;
  }

  getViewerColors(): PluginTheme["colors"] {
    return this.viewerColors;
  }

  async detectChrome(): Promise<string | null> {
    const custom = await this.getCustomChromePath();
    return resolveChromeExecutable(custom);
  }

  async countStoredRenders(): Promise<number> {
    try {
      const files = await fs.readdir(this.rendersDir);
      return files.filter((f) => f.endsWith(".json")).length;
    } catch {
      return this.memoryCache.size;
    }
  }

  private async readHtmlInput(
    input: { html?: string; path?: string },
    agentCwd?: string,
  ): Promise<string> {
    const hasHtml = typeof input.html === "string" && input.html.trim().length > 0;
    const hasPath = typeof input.path === "string" && input.path.trim().length > 0;

    if (hasHtml === hasPath) {
      throw new Error("Pass exactly one of `html` (inline markup) or `path` (path to an .html file).");
    }

    if (hasHtml) {
      const byteLen = Buffer.byteLength(input.html!, "utf8");
      if (byteLen > MAX_PAGE_BYTES) {
        throw new Error(
          `Inline HTML is ${(byteLen / MIB).toFixed(1)} MiB; maximum allowed is 25.0 MiB.`,
        );
      }
      return input.html!;
    }

    const rawPath = input.path!.trim();
    const candidatePath = path.isAbsolute(rawPath)
      ? rawPath
      : agentCwd
        ? path.resolve(agentCwd, rawPath)
        : rawPath;

    if (!path.isAbsolute(candidatePath)) {
      throw new Error(`File path must be absolute: ${rawPath}`);
    }

    const real = await fs.realpath(candidatePath).catch(() => {
      throw new Error(
        `${rawPath} could not be found. Pass an absolute path to an existing .html file, or pass inline html.`,
      );
    });

    if (!/\.html?$/i.test(real)) {
      throw new Error(`${rawPath} is not an .html/.htm file. Pass an .html file or inline html.`);
    }

    const stat = await fs.lstat(real);
    if (!stat.isFile() || stat.nlink > 1) {
      throw new Error(`${rawPath} is not a regular single-link HTML file.`);
    }
    if (stat.size > MAX_PAGE_BYTES) {
      throw new Error(
        `${rawPath} is ${(stat.size / MIB).toFixed(1)} MiB; maximum allowed is 25.0 MiB.`,
      );
    }

    const content = await fs.readFile(real, "utf8");
    if (!/^\s*<(?:!doctype\s+html|html)[\s>]/i.test(content)) {
      throw new Error(
        `${rawPath} is an HTML fragment rather than a full document starting with <!doctype html> or <html>. Pass fragments via the \`html\` parameter instead of \`path\`.`,
      );
    }
    return content;
  }

  async previewPage(input: PreviewPageInput): Promise<PreviewPageResult> {
    await this.init();
    const rawHtml = await this.readHtmlInput(input, input.agentCwd);
    const badVh = findViewportHeightUnit(rawHtml);
    if (badVh) {
      throw new Error(
        `The page uses a viewport height unit (${badVh}). Inline frames grow to fit content, so viewport height units cause infinite growth loops. Let content set the height or use fixed pixel heights (e.g. 260px).`,
      );
    }

    const width = Math.min(
      MAX_PREVIEW_WIDTH,
      Math.max(MIN_PREVIEW_WIDTH, Math.round(input.width ?? HTML_RENDER_COLUMN_WIDTH)),
    );
    const theme = buildHtmlRenderTheme(this.viewerColors, input.appearance);
    const bootstrapped = injectHtmlRenderBootstrap(rawHtml, theme);
    const inlined = await inlineLocalImages(bootstrapped);

    const chrome = await this.detectChrome();
    if (!chrome) {
      return {
        width,
        contentHeight: 420,
        capturedHeight: 420,
        consoleMessages: [
          {
            level: "warning",
            text: "Headless Chrome/Chromium was not found on this host; returning fallback height 420px.",
          },
        ],
        layoutWarnings: [],
        ...(inlined.missing.length > 0 ? { missingImages: inlined.missing } : {}),
      };
    }

    const capture = await captureHtmlPreview({
      executable: chrome,
      html: inlined.html,
      width,
      deviceScaleFactor: input.deviceScaleFactor,
      appearance: theme.appearance,
      urlFragment: encodeThemeFragment(theme),
    });

    let screenshotPath: string | undefined;
    if (capture.pngBase64) {
      const fileName = `preview-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}.png`;
      const fullPath = path.join(this.previewsDir, fileName);
      await fs
        .writeFile(fullPath, Buffer.from(capture.pngBase64, "base64"))
        .then(() => {
          screenshotPath = fullPath;
        })
        .catch(() => undefined);
      void this.pruneDirectory(this.previewsDir, MAX_STORED_PREVIEWS);
    }

    return {
      width,
      contentHeight: capture.contentHeight,
      capturedHeight: capture.capturedHeight,
      consoleMessages: capture.consoleMessages,
      layoutWarnings: capture.layoutWarnings,
      ...(inlined.missing.length > 0 ? { missingImages: inlined.missing } : {}),
      ...(screenshotPath ? { screenshotPath } : {}),
      ...(capture.pngBase64 ? { pngBase64: capture.pngBase64 } : {}),
    };
  }

  async publishPage(input: PublishPageInput): Promise<{
    htmlRender: {
      renderId: string;
      title: string;
      height: number;
      heights?: Array<[number, number]>;
    };
    message: string;
  }> {
    await this.init();
    const rawHtml = await this.readHtmlInput(input, input.agentCwd);
    const badVh = findViewportHeightUnit(rawHtml);
    if (badVh) {
      throw new Error(
        `The page uses a viewport height unit (${badVh}). Inline frames grow to fit content, so viewport height units cause infinite growth loops. Let content set the height or use fixed pixel heights.`,
      );
    }

    const initialTheme = buildHtmlRenderTheme(this.viewerColors);
    const bootstrapped = injectHtmlRenderBootstrap(rawHtml, initialTheme);
    const inlined = await inlineLocalImages(bootstrapped);
    if (inlined.missing.length > 0) {
      throw new Error(
        `These local images could not be read: ${inlined.missing.join(", ")}. Use valid absolute paths to existing image files or inline data URIs.`,
      );
    }

    const clampedHeight = clampHtmlRenderHeight(input.height);
    const cleanTitle = input.title.trim().slice(0, HTML_RENDER_MAX_TITLE_LENGTH) || "Visual";

    let heights: Array<[number, number]> | undefined;
    const chrome = await this.detectChrome();
    if (chrome) {
      heights = await measureHtmlHeights({
        executable: chrome,
        html: inlined.html,
        widths: HTML_RENDER_MEASURE_WIDTHS,
        appearance: initialTheme.appearance,
        urlFragment: encodeThemeFragment(initialTheme),
      });
    }

    const renderId = `render_${Date.now().toString(36)}_${crypto.randomBytes(5).toString("hex")}`;
    const record: StoredHtmlRender = {
      renderId,
      title: cleanTitle,
      height: clampedHeight,
      ...(heights ? { heights } : {}),
      html: inlined.html,
      createdAt: Date.now(),
    };

    this.rememberInMemory(record);
    await fs.writeFile(
      path.join(this.rendersDir, `${renderId}.json`),
      JSON.stringify(record),
      "utf8",
    );
    void this.pruneDirectory(this.rendersDir, MAX_STORED_RENDERS);

    await input.paseo.agents.ref(input.agentId).timeline.append({
      type: "plugin",
      id: renderId,
      kind: HTML_TIMELINE_KIND,
      version: 1,
      data: {
        renderId,
        title: cleanTitle,
        height: clampedHeight,
        ...(heights ? { heights } : {}),
      },
    });

    return {
      htmlRender: {
        renderId,
        title: cleanTitle,
        height: clampedHeight,
        ...(heights ? { heights } : {}),
      },
      message: HTML_RENDER_POST_MESSAGE,
    };
  }

  async getRender(renderId: string): Promise<StoredHtmlRender | null> {
    if (!/^[a-z0-9_-]{3,80}$/i.test(renderId)) return null;
    const cached = this.memoryCache.get(renderId);
    if (cached) return cached;

    try {
      const raw = await fs.readFile(path.join(this.rendersDir, `${renderId}.json`), "utf8");
      const parsed = JSON.parse(raw) as StoredHtmlRender;
      if (parsed && typeof parsed.html === "string") {
        this.rememberInMemory(parsed);
        return parsed;
      }
    } catch {
      // not found
    }
    return null;
  }

  private rememberInMemory(record: StoredHtmlRender): void {
    this.memoryCache.delete(record.renderId);
    this.memoryCache.set(record.renderId, record);
    while (this.memoryCache.size > 80) {
      const oldest = this.memoryCache.keys().next().value;
      if (!oldest) break;
      this.memoryCache.delete(oldest);
    }
  }

  private async pruneDirectory(dir: string, keepMax: number): Promise<void> {
    try {
      const entries = await fs.readdir(dir);
      if (entries.length <= keepMax) return;
      const stats = await Promise.all(
        entries.map(async (name) => {
          const full = path.join(dir, name);
          const s = await fs.stat(full).catch(() => null);
          return s ? { full, mtimeMs: s.mtimeMs } : null;
        }),
      );
      const valid = stats.filter((s): s is { full: string; mtimeMs: number } => s !== null);
      valid.sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const stale of valid.slice(keepMax)) {
        await fs.rm(stale.full, { force: true }).catch(() => undefined);
      }
    } catch {
      // ignore pruning races
    }
  }
}
