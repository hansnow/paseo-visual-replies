// Portions adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
import type { PluginTheme } from "@getpaseo/plugin";

export const HTML_PREVIEW_TOOL_NAME = "html_preview";
export const HTML_RENDER_TOOL_NAME = "html_render";
export const HTML_TIMELINE_KIND = "visual-reply-render";
export const HTML_PREVIEW_STATUS_KIND = "visual-reply-status";

export const HTML_RENDER_COLUMN_WIDTH = 728;
export const HTML_RENDER_MIN_HEIGHT = 80;
export const HTML_RENDER_MAX_HEIGHT = 2400;
export const HTML_RENDER_MAX_FIT_HEIGHT = 12000;
export const HTML_RENDER_MAX_TITLE_LENGTH = 200;

export const HTML_RENDER_MEASURE_WIDTHS = [360, 520, 728, 960] as const;

export const DEFAULT_ALLOWED_CDNS = [
  "https://cdn.jsdelivr.net/",
  "https://unpkg.com/",
  "https://cdnjs.cloudflare.com/",
  "https://esm.sh/",
  "https://d3js.org/",
] as const;

export type ThemeAppearance = "light" | "dark";

export interface HtmlRenderThemePayload {
  readonly appearance: ThemeAppearance;
  readonly variables: Readonly<Record<string, string>>;
}

export const DEFAULT_DARK_PASEO_COLORS: PluginTheme["colors"] = {
  surface0: "#0f1115",
  surface1: "#161920",
  surface2: "#1e222b",
  border: "#282e3a",
  foreground: "#eceff4",
  foregroundMuted: "#8f96a3",
  accent: "#3b82f6",
  accentForeground: "#ffffff",
  statusSuccess: "#10b981",
  statusWarning: "#f59e0b",
  statusDanger: "#ef4444",
};

export const DEFAULT_LIGHT_PASEO_COLORS: PluginTheme["colors"] = {
  surface0: "#ffffff",
  surface1: "#f7f8fa",
  surface2: "#eef0f4",
  border: "#e2e5ec",
  foreground: "#14171f",
  foregroundMuted: "#636b78",
  accent: "#2563eb",
  accentForeground: "#ffffff",
  statusSuccess: "#059669",
  statusWarning: "#d97706",
  statusDanger: "#dc2626",
};

type Rgb = readonly [number, number, number];

export function parseColorToRgb(input: string): Rgb | undefined {
  const trimmed = input.trim();
  const hex6 = /^#([0-9a-f]{6})([0-9a-f]{2})?$/iu.exec(trimmed);
  if (hex6) {
    const raw = hex6[1]!;
    return [
      Number.parseInt(raw.slice(0, 2), 16),
      Number.parseInt(raw.slice(2, 4), 16),
      Number.parseInt(raw.slice(4, 6), 16),
    ];
  }
  const hex3 = /^#([0-9a-f]{3})([0-9a-f])?$/iu.exec(trimmed);
  if (hex3) {
    const raw = hex3[1]!;
    return [
      Number.parseInt(raw[0]! + raw[0]!, 16),
      Number.parseInt(raw[1]! + raw[1]!, 16),
      Number.parseInt(raw[2]! + raw[2]!, 16),
    ];
  }
  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})/iu.exec(trimmed);
  if (rgbMatch) {
    return [
      Math.min(255, Number.parseInt(rgbMatch[1]!, 10)),
      Math.min(255, Number.parseInt(rgbMatch[2]!, 10)),
      Math.min(255, Number.parseInt(rgbMatch[3]!, 10)),
    ];
  }
  return undefined;
}

function rgbToHex(rgb: Rgb): string {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

export function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [l1, l2] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Ensures strokes/accents reach WCAG 3:1 graphical contrast against `background`. */
export function graphicColorOn(color: string, background: string): string {
  const ink = parseColorToRgb(color);
  const paper = parseColorToRgb(background);
  if (!ink || !paper || contrastRatio(ink, paper) >= 3) {
    return ink ? rgbToHex(ink) : color;
  }
  const target = contrastRatio([255, 255, 255], paper) >= contrastRatio([0, 0, 0], paper) ? 255 : 0;
  let mixed: Rgb = ink;
  for (let step = 1; step <= 20 && contrastRatio(mixed, paper) < 3; step += 1) {
    const toward = (c: number) => Math.round(c + ((target - c) * step) / 20);
    mixed = [toward(ink[0]), toward(ink[1]), toward(ink[2])];
  }
  return rgbToHex(mixed);
}

function mixColors(foreground: string, background: string, weight: number): string {
  const fg = parseColorToRgb(foreground);
  const bg = parseColorToRgb(background);
  if (!fg || !bg) return background;
  const mix = (a: number, b: number) => Math.round(a * weight + b * (1 - weight));
  return rgbToHex([mix(fg[0], bg[0]), mix(fg[1], bg[1]), mix(fg[2], bg[2])]);
}

export function detectAppearance(colors: PluginTheme["colors"]): ThemeAppearance {
  const bg = parseColorToRgb(colors.surface0);
  if (!bg) return "dark";
  return relativeLuminance(bg) > 0.45 ? "light" : "dark";
}

const CHART_PALETTES = {
  light: {
    info: "#2563eb",
    infoForeground: "#1d4ed8",
    successForeground: "#047857",
    warningForeground: "#b45309",
    dangerForeground: "#b91c1c",
    series: ["#0d9488", "#d97706", "#7c3aed", "#e11d48", "#4f46e5"],
  },
  dark: {
    info: "#3b82f6",
    infoForeground: "#60a5fa",
    successForeground: "#34d399",
    warningForeground: "#fbbf24",
    dangerForeground: "#f87171",
    series: ["#2dd4bf", "#fbbf24", "#c084fc", "#fb7185", "#818cf8"],
  },
} as const;

export const HTML_RENDER_DEFAULT_FONTS = {
  sans: '-apple-system, BlinkMacSystemFont, "Inter", "SF Pro Text", "Segoe UI", system-ui, sans-serif',
  mono: '"SF Mono", "JetBrains Mono", Menlo, Consolas, "Liberation Mono", monospace',
} as const;

export function buildHtmlRenderTheme(
  colors: PluginTheme["colors"],
  overrideAppearance?: ThemeAppearance,
): HtmlRenderThemePayload {
  const appearance = overrideAppearance ?? detectAppearance(colors);
  const palette = CHART_PALETTES[appearance];
  const surfaceRatio = appearance === "dark" ? 0.16 : 0.11;
  const accent = graphicColorOn(colors.accent, colors.surface0);
  const success = graphicColorOn(colors.statusSuccess, colors.surface0);
  const warning = graphicColorOn(colors.statusWarning, colors.surface0);
  const destructive = graphicColorOn(colors.statusDanger, colors.surface0);

  return {
    appearance,
    variables: {
      "--background": colors.surface0,
      "--foreground": colors.foreground,
      "--muted": colors.surface2,
      "--muted-foreground": colors.foregroundMuted,
      "--card": colors.surface1,
      "--card-foreground": colors.foreground,
      "--popover": colors.surface2,
      "--popover-foreground": colors.foreground,
      "--secondary": colors.surface2,
      "--secondary-foreground": colors.foreground,
      "--border": colors.border,
      "--input": colors.border,
      "--ring": accent,
      "--primary": accent,
      "--primary-foreground": colors.accentForeground,
      "--accent": accent,
      "--accent-foreground": colors.accentForeground,
      "--accent-surface": mixColors(accent, colors.surface0, surfaceRatio),
      "--accent-surface-foreground": accent,
      "--destructive": destructive,
      "--destructive-foreground": palette.dangerForeground,
      "--destructive-surface": mixColors(destructive, colors.surface0, surfaceRatio),
      "--warning": warning,
      "--warning-foreground": palette.warningForeground,
      "--warning-surface": mixColors(warning, colors.surface0, surfaceRatio),
      "--success": success,
      "--success-foreground": palette.successForeground,
      "--success-surface": mixColors(success, colors.surface0, surfaceRatio),
      "--info": palette.info,
      "--info-foreground": palette.infoForeground,
      "--info-surface": mixColors(palette.info, colors.surface0, surfaceRatio),
      "--code-background": mixColors(colors.surface2, colors.surface1, 0.65),
      "--code-foreground": colors.foreground,
      "--chart-1": accent,
      "--chart-2": palette.series[0],
      "--chart-3": palette.series[1],
      "--chart-4": palette.series[2],
      "--chart-5": palette.series[3],
      "--chart-6": palette.series[4],
      "--radius": "0.625rem",
      "--font-sans": HTML_RENDER_DEFAULT_FONTS.sans,
      "--font-mono": HTML_RENDER_DEFAULT_FONTS.mono,
    },
  };
}

export function clampHtmlRenderHeight(height: number): number {
  return Math.min(HTML_RENDER_MAX_HEIGHT, Math.max(HTML_RENDER_MIN_HEIGHT, Math.round(height)));
}

export function interpolateFrameHeight(
  baseHeight: number,
  heights: ReadonlyArray<readonly [number, number]> | undefined,
  width: number,
  liveContentHeight?: number,
): number {
  if (liveContentHeight !== undefined && Number.isFinite(liveContentHeight) && liveContentHeight > 0) {
    return Math.min(
      HTML_RENDER_MAX_FIT_HEIGHT,
      Math.max(HTML_RENDER_MIN_HEIGHT, Math.ceil(liveContentHeight)),
    );
  }
  if (!heights || heights.length === 0) {
    return clampHtmlRenderHeight(baseHeight);
  }
  const sorted = [...heights].sort((a, b) => a[0] - b[0]);
  const above = sorted.findIndex(([w]) => w >= width);
  if (above === -1) {
    return clampHtmlRenderHeight(sorted[sorted.length - 1]![1]);
  }
  const low = sorted[above]![0] === width ? above : Math.max(0, above - 1);
  return clampHtmlRenderHeight(Math.max(sorted[low]![1], sorted[above]![1]));
}

export function encodeThemeFragment(theme: HtmlRenderThemePayload): string {
  return `#inline-theme=${encodeURIComponent(JSON.stringify(theme))}`;
}

// Rejects viewport height units (`100vh`, `dvh`, `svh`, `vb`, `vmax`) that make auto-sizing frames loop.
const TAG_BODY = String.raw`(?:=[\t\n\f\r ]*(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^\s>]*)|[^>])*`;
const HTML_CSS_SOURCE = new RegExp(
  String.raw`<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<script(?=[\s/>])(${TAG_BODY})(?:>|$)([\s\S]*?)(?:<\/script\s*>|$)|<style(?=[\s/>])${TAG_BODY}(?:>|$)([\s\S]*?)(?:<\/style\s*>|$)|<[a-z](${TAG_BODY})`,
  "gi",
);
const TAG_STYLE =
  /\sstyle\s*=\s*(?:"([^"]*)(?:"|$)|'([^']*)(?:'|$)|([^\s>]+))|=\s*(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^\s>]*)/gi;
const SCRIPT_STYLE =
  /<!--[\s\S]*?(?:-->|$)|<style(?=[\s/>])[^>]*(?:>|$)([\s\S]*?)(?:<\/style\s*>|$)|\sstyle\s*=\s*(?:"([^"]*)(?:"|$)|'([^']*)(?:'|$)|([^\s>]+))/gi;
const VIEWPORT_HEIGHT_LENGTH = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?[sld]?v(?:h|b|max)(?![\w-])`;
const VIEWPORT_HEIGHT_UNIT = new RegExp(String.raw`(?<![\w.+/\\-])${VIEWPORT_HEIGHT_LENGTH}`, "i");
const CSS_VIEWPORT_HEIGHT_UNIT = new RegExp(
  String.raw`\\[\s\S][\w-]*|url\((?!\s*["'])[^)]*\)?|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n\f])*"?|'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n\f])*'?|((?<![\w.+\\-])${VIEWPORT_HEIGHT_LENGTH})`,
  "gi",
);

function findVhInCss(css: string): string | undefined {
  for (const [, found] of css.matchAll(CSS_VIEWPORT_HEIGHT_UNIT)) {
    if (found !== undefined) return found;
  }
  return undefined;
}

function findVhInStyleAttrs(tag: string): string | undefined {
  for (const [, ...values] of tag.matchAll(TAG_STYLE)) {
    for (const css of values) {
      if (css !== undefined) {
        const found = findVhInCss(css);
        if (found !== undefined) return found;
      }
    }
  }
  return undefined;
}

function findVhInScript(script: string): string | undefined {
  for (const [, ...captures] of script.matchAll(SCRIPT_STYLE)) {
    for (const css of captures) {
      if (css !== undefined) {
        const found = VIEWPORT_HEIGHT_UNIT.exec(css)?.[0];
        if (found !== undefined) return found;
      }
    }
  }
  return undefined;
}

export function findViewportHeightUnit(html: string): string | undefined {
  for (const [, scriptTag, script, sheet, tag] of html.matchAll(HTML_CSS_SOURCE)) {
    const found =
      script !== undefined
        ? (findVhInStyleAttrs(scriptTag ?? "") ?? findVhInScript(script))
        : tag !== undefined
          ? findVhInStyleAttrs(tag)
          : findVhInCss(sheet ?? "");
    if (found !== undefined) return found;
  }
  return undefined;
}

const BASE_CSS = [
  "*,*::before,*::after{box-sizing:border-box}",
  "html{box-sizing:border-box;padding:8px;background:var(--background);color:var(--foreground);font-family:var(--font-sans);font-size:14px;line-height:1.5;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;-webkit-text-size-adjust:100%;scrollbar-width:none}",
  "html::-webkit-scrollbar{display:none}",
  "body{margin:0;background:transparent;color:inherit}",
  "code,kbd,pre,samp{font-family:var(--font-mono)}",
  "table{border-collapse:collapse;font-variant-numeric:tabular-nums}",
  ":where(:focus-visible){outline:2px solid var(--ring)}:focus-visible{outline-width:2px!important;outline-offset:-2px!important}",
  ":where(img:not(a[href] img,button img)){cursor:zoom-in;max-width:100%}",
].join("");

function rootRule(theme: HtmlRenderThemePayload): string {
  const declarations = Object.entries(theme.variables)
    .map(([k, v]) => `${k}:${v};`)
    .join("");
  return `:root{color-scheme:${theme.appearance};${declarations}}`;
}

// Prevents inner scrollIntoView calls from jumping the outer chat scroll container.
const CONTAINED_SCROLL_INTO_VIEW = `Element.prototype.scrollIntoView=function(v){var o=v!==null&&(typeof v==="object"||typeof v==="function")?v:{block:v===undefined||v===null||v?"start":"end"},B=o.block||"start",I=o.inline||"nearest",H=o.behavior||"auto",m=function(z){return parseFloat(z)||0;},g=getComputedStyle(this),r=this.getBoundingClientRect(),t=r.top-m(g.scrollMarginTop),b=r.bottom+m(g.scrollMarginBottom),l=r.left-m(g.scrollMarginLeft),R=r.right+m(g.scrollMarginRight),x=0,y=0,e=this,f=g.position==="fixed",d=function(a,z,lo,hi,k){var L=z-a>hi-lo;return k==="start"?a-lo:k==="end"?z-hi:k==="center"?(a+z-lo-hi)/2:a<lo&&z>hi?0:a<lo?L?z-hi:a-lo:z>hi?L?a-lo:z-hi:0;},w=function(top,left,c,s,go){var p=function(n){return m(s["scrollPadding"+n]);},n=s.direction==="rtl"?c.clientWidth-c.scrollWidth:0,dy=d(t-y,b-y,top+p("Top"),top+c.clientHeight-p("Bottom"),B),dx=d(l-x,R-x,left+p("Left"),left+c.clientWidth-p("Right"),I);dy=Math.max(-c.scrollTop,Math.min(c.scrollHeight-c.clientHeight-c.scrollTop,dy));dx=Math.max(n-c.scrollLeft,Math.min(n+c.scrollWidth-c.clientWidth-c.scrollLeft,dx));if(dx||dy)go({left:dx,top:dy,behavior:H});x+=dx;y+=dy;},u=document.scrollingElement||document.documentElement;while(!f){e=e.parentElement||(e.getRootNode&&e.getRootNode().host);if(!e)break;if(e===u||e===document.documentElement)continue;var h=getComputedStyle(document.documentElement),s=getComputedStyle(e),c=e.getBoundingClientRect();if(e===document.body&&h.overflowX+h.overflowY==="visiblevisible")continue;if(/auto|scroll|hidden/.test(s.overflowX+s.overflowY))w(c.top+e.clientTop,c.left+e.clientLeft,e,s,e.scrollBy.bind(e));f=s.position==="fixed";}if(!f)w(0,0,u,getComputedStyle(u),window.scrollBy.bind(window));};`;

const BOOTSTRAP_SCRIPT = `(function(){var s=document.getElementById("inline-html-theme");if(!s)return;var b=${JSON.stringify(BASE_CSS)};function applyTheme(t){if(!t||typeof t!=="object"||!t.variables||typeof t.variables!=="object")return;var c=":root{color-scheme:"+(t.appearance==="light"?"light":"dark")+";";for(var k in t.variables){if(/^--[a-z0-9-]+$/.test(k))c+=k+":"+String(t.variables[k]).replace(/[;{}<>]/g,"")+";";}s.textContent=c+"}"+b;}try{var m=/[#&]inline-theme=([^&]*)/.exec(location.hash);if(m){applyTheme(JSON.parse(decodeURIComponent(m[1])));if(history&&history.replaceState)history.replaceState(history.state,"",location.pathname+location.search);}}catch(e){}window.addEventListener("message",function(e){var d=e.data;if(!d||typeof d!=="object")return;if(d.type==="inline-html:theme"&&d.theme){applyTheme(d.theme);}else if(d.jsonrpc==="2.0"&&d.method==="ui/notifications/host-context-changed"&&d.params&&d.params.styles){applyTheme({appearance:d.params.theme,variables:d.params.styles.variables});}});document.addEventListener("click",function(e){var path=e.composedPath?e.composedPath():[e.target];var a=path.find(function(n){return n&&n.matches&&n.matches("a[href]");});if(a){var href=a.getAttribute("href")||"";if(href.startsWith("#"))return;e.preventDefault();try{var u=new URL(href,document.baseURI);if(/^https?:$/i.test(u.protocol)&&window.parent!==window){window.parent.postMessage({type:"inline-html:open-link",url:u.href},"*");}}catch(err){}return;}var t=path[0];if(!t||t.nodeType!==1||t.tagName!=="IMG"||t.closest("a[href],button"))return;var src=t.currentSrc||t.src;if(!src||window.parent===window)return;window.parent.postMessage({type:"inline-html:open-image",src:src,alt:t.alt||t.title||"Image"},"*");},true);if(window.parent!==window){try{${CONTAINED_SCROLL_INTO_VIEW}}catch(e){}var lastH=0,report=function(){var r=document.documentElement;if(!r)return;var h=Math.ceil(r.scrollHeight>r.clientHeight?r.scrollHeight:r.getBoundingClientRect().height);if(h>0&&h!==lastH){lastH=h;window.parent.postMessage({type:"inline-html:size",height:h},"*");}};if(window.ResizeObserver){var ro=new ResizeObserver(report);ro.observe(document.documentElement);document.addEventListener("DOMContentLoaded",function(){if(document.body)ro.observe(document.body);report();});}window.addEventListener("load",report);window.parent.postMessage({type:"inline-html:ready"},"*");}})();`;

function hasViewportMeta(markup: string): boolean {
  return /<meta\s[^>]*name\s*=\s*["']?viewport["']?/i.test(markup.slice(0, 8192));
}

function blankNonMarkup(html: string): string {
  return html.replace(
    /<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<(script|style|textarea|title|xmp|iframe|noembed|noframes|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)|<plaintext\b[\s\S]*$/gi,
    (match) => " ".repeat(match.length),
  );
}

export function patchHtmlThemeStyle(
  html: string,
  theme: HtmlRenderThemePayload,
): string {
  const replacement = `<style id="inline-html-theme">${rootRule(theme)}${BASE_CSS}</style>`;
  if (/<style\s+id=["']inline-html-theme["'][^>]*>[\s\S]*?<\/style>/i.test(html)) {
    return html.replace(
      /<style\s+id=["']inline-html-theme["'][^>]*>[\s\S]*?<\/style>/i,
      () => replacement,
    );
  }
  return injectHtmlRenderBootstrap(html, theme);
}

export function injectHtmlRenderBootstrap(
  html: string,
  initialTheme?: HtmlRenderThemePayload,
): string {
  const scan = blankNonMarkup(html);
  const dark = buildHtmlRenderTheme(DEFAULT_DARK_PASEO_COLORS, "dark");
  const light = buildHtmlRenderTheme(DEFAULT_LIGHT_PASEO_COLORS, "light");
  const defaultCss = initialTheme
    ? `${rootRule(initialTheme)}${BASE_CSS}`
    : `${rootRule(dark)}@media (prefers-color-scheme: light){${rootRule(light)}}${BASE_CSS}`;

  const bootstrap = [
    /<meta\s[^<>]*charset/i.test(scan.slice(0, 4096)) ? "" : '<meta charset="utf-8">',
    hasViewportMeta(scan)
      ? ""
      : '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<style id="inline-html-theme">${defaultCss}</style>`,
    `<script id="inline-html-bootstrap">${BOOTSTRAP_SCRIPT}</script>`,
  ].join("");

  const headOpen = /<head(?:\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?>/i.exec(scan);
  if (headOpen) {
    const at = headOpen.index + headOpen[0].length;
    return html.slice(0, at) + bootstrap + html.slice(at);
  }
  const htmlOpen = /<html(?:\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?>/i.exec(scan);
  if (htmlOpen) {
    const at = htmlOpen.index + htmlOpen[0].length;
    return `${html.slice(0, at)}<head>${bootstrap}</head>${html.slice(at)}`;
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype) {
    const at = doctype[0].length;
    return `${html.slice(0, at)}<head>${bootstrap}</head>${html.slice(at)}`;
  }
  return `<!doctype html><html><head>${bootstrap}</head><body>${html}</body></html>`;
}
