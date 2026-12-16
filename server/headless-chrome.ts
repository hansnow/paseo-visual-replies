// Portions adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
/// <reference types="node" />
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Duplex, Readable, Writable } from "node:stream";
import type { ThemeAppearance } from "../shared/theme";
import { startPublicProxy } from "./public-proxy";

export interface ConsoleMessage {
  readonly level: "log" | "info" | "warning" | "error";
  readonly text: string;
}

export interface HtmlPreviewCapture {
  readonly pngBase64: string;
  readonly width: number;
  readonly contentHeight: number;
  readonly capturedHeight: number;
  readonly consoleMessages: ReadonlyArray<ConsoleMessage>;
  readonly layoutWarnings: ReadonlyArray<string>;
}

const PAGE_ORIGIN = "http://inline-page.localhost";
const PAGE_URL = `${PAGE_ORIGIN}/page.html`;
const VIEWPORT_HEIGHT = 800;
const MAX_CAPTURE_HEIGHT = 4000;
const MAX_CONSOLE_MESSAGES = 20;
const MAX_CONSOLE_TEXT_CHARS = 500;
const CAPTURE_TIMEOUT_MS = 20_000;
const MEASURE_TIMEOUT_MS = 7_000;

const MAC_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
];

const LINUX_CANDIDATES = [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/usr/bin/microsoft-edge",
];

const WIN_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

export async function resolveChromeExecutable(customPath?: string): Promise<string | null> {
  const candidates: string[] = [];
  if (customPath && customPath.trim()) {
    candidates.push(customPath.trim());
  }
  if (process.platform === "darwin") {
    candidates.push(...MAC_CANDIDATES);
  } else if (process.platform === "win32") {
    candidates.push(...WIN_CANDIDATES);
  } else {
    candidates.push(...LINUX_CANDIDATES);
  }

  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // keep looking
    }
  }
  return null;
}

class Semaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly limit: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

const browserSemaphore = new Semaphore(2);

function clipText(text: string, max = MAX_CONSOLE_TEXT_CHARS): string {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  const end = last >= 0xd800 && last <= 0xdbff ? max - 1 : max;
  return `${text.slice(0, end)}…`;
}

const SETTLE_EXPRESSION = `Promise.resolve(document.fonts ? document.fonts.ready : true).then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => resolve(true), 90)))))`;

const MEASURE_EXPRESSION = `(() => { const root = document.documentElement; return root.scrollHeight > root.clientHeight ? root.scrollHeight : root.getBoundingClientRect().height; })()`;

const LAYOUT_LINT_EXPRESSION = `(() => {
  const warnings = [];
  const root = document.documentElement;
  const vw = window.innerWidth;
  if (root.scrollWidth > vw + 3) {
    let culprit = "";
    const all = document.querySelectorAll("body *");
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      const r = el.getBoundingClientRect();
      if (r.right > vw + 4) {
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\\s+/)[0] : "";
        culprit = " (e.g. <" + tag + cls + "> reaches " + Math.round(r.right) + "px)";
        break;
      }
    }
    warnings.push("Horizontal overflow: page scrollWidth is " + root.scrollWidth + "px in a " + vw + "px frame" + culprit + ". Wrap wide tables in overflow-x:auto or use fluid grid/flex widths.");
  }
  const canvases = document.querySelectorAll("canvas, svg");
  let collapsedCount = 0;
  for (let i = 0; i < canvases.length; i++) {
    const el = canvases[i];
    if (el.closest("[hidden]") || getComputedStyle(el).display === "none") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) collapsedCount++;
  }
  if (collapsedCount > 0) {
    warnings.push(collapsedCount + " visible <canvas>/<svg> element(s) rendered with ~0px width or height. Give chart containers an explicit pixel height (e.g. height: 240px).");
  }
  const imgs = document.images;
  for (let i = 0; i < imgs.length; i++) {
    const img = imgs[i];
    if (!img.complete || img.naturalWidth === 0) {
      warnings.push("Broken image failed to load: " + (img.getAttribute("src") || "<empty src>").slice(0, 120));
    }
  }
  if (document.body) {
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    if (bodyBg === "rgb(0, 0, 0)" || bodyBg === "rgb(255, 255, 255)") {
      warnings.push("<body> has a hardcoded solid background (" + bodyBg + "). Leave html/body background unset so the visual blends seamlessly into the chat theme, and use var(--card) on inner cards.");
    }
  }
  return warnings;
})()`;

interface CdpPending {
  method: string;
  resolve: (value: any) => void;
  reject: (err: Error) => void;
}

interface PageSessionState {
  mainFrameId: string;
  bodyBase64: string;
  onLoaded?: () => void;
  consoleMessages: ConsoleMessage[];
  omittedCount: number;
}

const CONSOLE_LEVEL_MAP: Record<string, ConsoleMessage["level"]> = {
  log: "log",
  debug: "log",
  dir: "log",
  table: "log",
  trace: "log",
  info: "info",
  warning: "warning",
  error: "error",
  assert: "error",
};

async function withHeadlessBrowser<T>(
  executable: string,
  timeoutMs: number,
  work: (driver: {
    openAndLoadPage: (opts: {
      width: number;
      deviceScaleFactor?: number;
      appearance: ThemeAppearance;
      html: string;
      urlFragment: string;
      captureScreenshot: boolean;
    }) => Promise<{
      contentHeight: number;
      capturedHeight: number;
      pngBase64: string;
      consoleMessages: ConsoleMessage[];
      layoutWarnings: string[];
    }>;
  }) => Promise<T>,
): Promise<T> {
  return browserSemaphore.run(async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-visual-replies-"));
    const proxy = await startPublicProxy();
    let child: ReturnType<typeof spawn> | null = null;

    const cleanup = async () => {
      if (child && child.exitCode === null && !child.killed) {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }
      await proxy.close().catch(() => undefined);
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    };

    try {
      const noSandbox =
        process.platform === "linux" && typeof process.getuid === "function" && process.getuid() === 0;

      child = spawn(
        executable,
        [
          "--headless=new",
          "--remote-debugging-pipe",
          "--no-first-run",
          "--no-default-browser-check",
          "--disable-gpu",
          "--hide-scrollbars",
          "--mute-audio",
          "--block-new-web-contents",
          `--proxy-server=socks5://127.0.0.1:${proxy.port}`,
          "--proxy-bypass-list=<-loopback>",
          "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
          ...(noSandbox ? ["--no-sandbox"] : []),
          `--user-data-dir=${path.join(tempDir, "profile")}`,
          "about:blank",
        ],
        {
          stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
        },
      );

      const pipeIn = child.stdio[3] as Writable | Duplex;
      const pipeOut = child.stdio[4] as Readable | Duplex;
      const stderr = child.stdio[2] as Readable;

      let stderrTail = "";
      stderr.setEncoding("utf8");
      stderr.on("data", (chunk: string) => {
        stderrTail = (stderrTail + chunk).slice(-2048);
      });

      let nextId = 0;
      const pending = new Map<number, CdpPending>();
      const sessions = new Map<string, PageSessionState>();
      let closedError: Error | null = null;

      const failAll = (err: Error) => {
        if (closedError) return;
        closedError = err;
        for (const waiter of pending.values()) {
          waiter.reject(err);
        }
        pending.clear();
      };

      child.on("error", (err) => {
        failAll(new Error(`Headless Chrome failed to launch: ${err.message}`));
      });

      child.on("exit", (code, sig) => {
        failAll(
          new Error(
            `Headless Chrome exited (${code !== null ? `code ${code}` : `signal ${sig}`}): ${stderrTail.trim()}`,
          ),
        );
      });

      const sendRaw = (payload: Record<string, unknown>) => {
        if (closedError) return;
        pipeIn.write(`${JSON.stringify(payload)}\0`);
      };

      const sendCommand = <R = any>(
        method: string,
        params: Record<string, unknown> = {},
        sessionId?: string,
      ): Promise<R> =>
        new Promise<R>((resolve, reject) => {
          if (closedError) {
            reject(closedError);
            return;
          }
          const id = ++nextId;
          pending.set(id, { method, resolve, reject });
          sendRaw({ id, method, params, ...(sessionId ? { sessionId } : {}) });
        });

      const handleCdpMessage = (raw: string) => {
        if (!raw) return;
        let msg: any;
        try {
          msg = JSON.parse(raw);
        } catch {
          return;
        }

        if (typeof msg.id === "number") {
          const waiter = pending.get(msg.id);
          if (!waiter) return;
          pending.delete(msg.id);
          if (msg.error) {
            waiter.reject(new Error(`${waiter.method} failed: ${msg.error.message ?? "CDP error"}`));
          } else {
            waiter.resolve(msg.result);
          }
          return;
        }

        const sessionId = typeof msg.sessionId === "string" ? msg.sessionId : undefined;
        const page = sessionId ? sessions.get(sessionId) : undefined;
        if (!sessionId || !page || typeof msg.method !== "string") return;

        if (msg.method === "Page.loadEventFired") {
          page.onLoaded?.();
          return;
        }

        if (msg.method === "Fetch.requestPaused") {
          const reqId = msg.params?.requestId;
          const reqUrl = String(msg.params?.request?.url ?? "").split("#", 1)[0]!;
          if (!reqId) return;

          if (reqUrl === PAGE_URL) {
            sendRaw({
              id: ++nextId,
              sessionId,
              method: "Fetch.fulfillRequest",
              params: {
                requestId: reqId,
                responseCode: 200,
                responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
                body: page.bodyBase64,
              },
            });
            return;
          }

          if (reqUrl === `${PAGE_ORIGIN}/favicon.ico`) {
            sendRaw({
              id: ++nextId,
              sessionId,
              method: "Fetch.fulfillRequest",
              params: {
                requestId: reqId,
                responseCode: 204,
                responseHeaders: [],
                body: "",
              },
            });
            return;
          }

          const isSubframeDoc =
            msg.params?.resourceType === "Document" &&
            msg.params?.frameId !== page.mainFrameId &&
            !reqUrl.startsWith(`${PAGE_ORIGIN}/`);

          sendRaw({
            id: ++nextId,
            sessionId,
            method: isSubframeDoc ? "Fetch.continueRequest" : "Fetch.failRequest",
            params: isSubframeDoc
              ? { requestId: reqId }
              : { requestId: reqId, errorReason: "AccessDenied" },
          });
          return;
        }

        let consoleEntry: ConsoleMessage | undefined;
        if (msg.method === "Runtime.consoleAPICalled") {
          const level = CONSOLE_LEVEL_MAP[String(msg.params?.type ?? "")];
          const args = Array.isArray(msg.params?.args) ? msg.params.args : [];
          if (level) {
            const text = args
              .map((a: any) =>
                typeof a?.value === "string"
                  ? a.value
                  : (a?.description ?? (a?.value === undefined ? String(a?.type ?? "") : String(a.value))),
              )
              .join(" ");
            consoleEntry = { level, text };
          }
        } else if (msg.method === "Runtime.exceptionThrown") {
          const details = msg.params?.exceptionDetails;
          if (details) {
            consoleEntry = {
              level: "error",
              text: String(details.exception?.description ?? details.text ?? "Uncaught exception"),
            };
          }
        } else if (msg.method === "Log.entryAdded") {
          const entry = msg.params?.entry;
          if (entry && (entry.level === "error" || entry.level === "warning")) {
            consoleEntry = {
              level: entry.level,
              text: entry.url ? `${entry.text} ${entry.url}` : String(entry.text),
            };
          }
        }

        if (consoleEntry) {
          if (page.consoleMessages.length < MAX_CONSOLE_MESSAGES) {
            page.consoleMessages.push({
              level: consoleEntry.level,
              text: clipText(consoleEntry.text.replaceAll(PAGE_URL, "page.html")),
            });
          } else {
            page.omittedCount += 1;
          }
        }
      };

      let bufferParts: string[] = [];
      pipeOut.setEncoding("utf8");
      pipeOut.on("data", (chunk: string) => {
        let start = 0;
        for (let end = chunk.indexOf("\0"); end !== -1; end = chunk.indexOf("\0", start)) {
          bufferParts.push(chunk.slice(start, end));
          const full = bufferParts.join("");
          bufferParts = [];
          start = end + 1;
          handleCdpMessage(full);
        }
        if (start < chunk.length) {
          bufferParts.push(chunk.slice(start));
        }
      });

      const runTask = async () => {
        const { browserContextId } = await sendCommand<{ browserContextId: string }>(
          "Target.createBrowserContext",
        );

        const openAndLoadPage = async (opts: {
          width: number;
          deviceScaleFactor?: number;
          appearance: ThemeAppearance;
          html: string;
          urlFragment: string;
          captureScreenshot: boolean;
        }) => {
          const scale = opts.deviceScaleFactor ?? 1;
          const { targetId } = await sendCommand<{ targetId: string }>("Target.createTarget", {
            url: "about:blank",
            browserContextId,
          });
          const { sessionId } = await sendCommand<{ sessionId: string }>("Target.attachToTarget", {
            targetId,
            flatten: true,
          });

          const bodyBase64 = Buffer.from(opts.html, "utf8").toString("base64");
          let resolveLoad: (() => void) | undefined;
          const loadedPromise = new Promise<void>((res) => {
            resolveLoad = res;
          });

          const state: PageSessionState = {
            mainFrameId: targetId,
            bodyBase64,
            onLoaded: () => resolveLoad?.(),
            consoleMessages: [],
            omittedCount: 0,
          };
          sessions.set(sessionId, state);

          try {
            await sendCommand("Page.enable", {}, sessionId);
            await sendCommand("Runtime.enable", {}, sessionId);
            await sendCommand("Log.enable", {}, sessionId);
            await sendCommand(
              "Emulation.setEmulatedMedia",
              { features: [{ name: "prefers-color-scheme", value: opts.appearance }] },
              sessionId,
            );
            await sendCommand(
              "Page.addScriptToEvaluateOnNewDocument",
              {
                source: "delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection;",
                runImmediately: true,
              },
              sessionId,
            );
            await sendCommand(
              "Fetch.enable",
              {
                patterns: [
                  { urlPattern: `${PAGE_ORIGIN}/*` },
                  { urlPattern: "*", resourceType: "Document" },
                ],
              },
              sessionId,
            );
            await sendCommand(
              "Emulation.setDeviceMetricsOverride",
              {
                width: opts.width,
                height: VIEWPORT_HEIGHT,
                deviceScaleFactor: scale,
                mobile: false,
              },
              sessionId,
            );

            const nav = await sendCommand<{ errorText?: string }>(
              "Page.navigate",
              { url: `${PAGE_URL}${opts.urlFragment}` },
              sessionId,
            );
            if (nav?.errorText) {
              throw new Error(`Navigation failed: ${nav.errorText}`);
            }

            await loadedPromise;
            await sendCommand(
              "Runtime.evaluate",
              { expression: SETTLE_EXPRESSION, awaitPromise: true },
              sessionId,
            );

            const measured = await sendCommand<{ result?: { value?: number } }>(
              "Runtime.evaluate",
              { expression: MEASURE_EXPRESSION, returnByValue: true },
              sessionId,
            );
            const contentHeight = Math.max(
              1,
              Math.ceil(Number(measured?.result?.value) || VIEWPORT_HEIGHT),
            );
            const capturedHeight = Math.max(1, Math.min(contentHeight, MAX_CAPTURE_HEIGHT));

            let layoutWarnings: string[] = [];
            let pngBase64 = "";

            if (opts.captureScreenshot) {
              const lintRes = await sendCommand<{ result?: { value?: unknown } }>(
                "Runtime.evaluate",
                { expression: LAYOUT_LINT_EXPRESSION, returnByValue: true },
                sessionId,
              ).catch(() => undefined);
              if (Array.isArray(lintRes?.result?.value)) {
                layoutWarnings = lintRes.result.value.filter(
                  (item): item is string => typeof item === "string",
                );
              }

              const shot = await sendCommand<{ data: string }>(
                "Page.captureScreenshot",
                {
                  format: "png",
                  captureBeyondViewport: true,
                  clip: { x: 0, y: 0, width: opts.width, height: capturedHeight, scale: 1 },
                },
                sessionId,
              );
              pngBase64 = shot.data;
            }

            const fakeIpNotes: ConsoleMessage[] = [...proxy.fakeIpHosts].map(([host, addr]) => ({
              level: "warning",
              text: clipText(
                `DNS returned blocked Fake-IP ${addr} for ${host} (likely Clash/Mihomo). Inline this script/resource or use an unaffected CDN.`,
              ),
            }));

            const allConsole: ConsoleMessage[] = [
              ...state.consoleMessages,
              ...(state.omittedCount > 0
                ? [
                    {
                      level: "warning" as const,
                      text: `${state.omittedCount} additional console messages omitted.`,
                    },
                  ]
                : []),
              ...fakeIpNotes,
            ];

            return {
              contentHeight,
              capturedHeight,
              pngBase64,
              consoleMessages: allConsole,
              layoutWarnings,
            };
          } finally {
            sessions.delete(sessionId);
            await sendCommand("Target.closeTarget", { targetId }).catch(() => undefined);
          }
        };

        const result = await work({ openAndLoadPage });
        sendRaw({ id: ++nextId, method: "Browser.close", params: {} });
        return result;
      };

      return await Promise.race([
        runTask(),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`Headless Chrome timed out after ${timeoutMs}ms`)),
            timeoutMs,
          ),
        ),
      ]);
    } finally {
      await cleanup();
    }
  });
}

export async function captureHtmlPreview(input: {
  executable: string;
  html: string;
  width: number;
  deviceScaleFactor?: number;
  appearance: ThemeAppearance;
  urlFragment: string;
}): Promise<HtmlPreviewCapture> {
  return withHeadlessBrowser(input.executable, CAPTURE_TIMEOUT_MS, async ({ openAndLoadPage }) => {
    const res = await openAndLoadPage({
      width: input.width,
      deviceScaleFactor: input.deviceScaleFactor,
      appearance: input.appearance,
      html: input.html,
      urlFragment: input.urlFragment,
      captureScreenshot: true,
    });
    return {
      pngBase64: res.pngBase64,
      width: input.width,
      contentHeight: res.contentHeight,
      capturedHeight: res.capturedHeight,
      consoleMessages: res.consoleMessages,
      layoutWarnings: res.layoutWarnings,
    };
  });
}

export async function measureHtmlHeights(input: {
  executable: string;
  html: string;
  widths: ReadonlyArray<number>;
  appearance: ThemeAppearance;
  urlFragment: string;
}): Promise<Array<[number, number]> | undefined> {
  try {
    return await withHeadlessBrowser(
      input.executable,
      MEASURE_TIMEOUT_MS,
      async ({ openAndLoadPage }) => {
        const pairs: Array<[number, number]> = [];
        for (const width of input.widths) {
          const res = await openAndLoadPage({
            width,
            appearance: input.appearance,
            html: input.html,
            urlFragment: input.urlFragment,
            captureScreenshot: false,
          });
          pairs.push([width, res.contentHeight]);
        }
        return pairs.sort((a, b) => a[0] - b[0]);
      },
    );
  } catch {
    return undefined;
  }
}
