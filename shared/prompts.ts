// Portions adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
import {
  DEFAULT_ALLOWED_CDNS,
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_MAX_FIT_HEIGHT,
  HTML_RENDER_MAX_HEIGHT,
  HTML_RENDER_MIN_HEIGHT,
} from "./theme";

export const HTML_RENDER_LAYOUT_GUIDE = [
  `Frame width is reply width (${HTML_RENDER_COLUMN_WIDTH}px desktop, ~360px phones), seamlessly sitting on the chat background.`,
  "SEAMLESS CHROME-FREE RULE: Leave html, body, and the outermost wrapper with NO background color, NO outer card, NO outer border, NO top banner title, and NO left/right outer padding. This overrides any general style rule (such as a dark/black page background).",
  "Host adds an 8px html gutter so shadows and focus rings never clip. Use fluid CSS Grid/Flexbox; wrap wide tables in overflow-x:auto containers.",
  "Aesthetic craft: organize distinct inner sections as clean bento cards (`background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px`) with 12px-16px gaps. Format numbers/KPIs with `font-variant-numeric: tabular-nums`, crisp hierarchy (22px-26px semibold values, 12px `--muted-foreground` labels), subtle semantic pills (`--success-surface`, `--warning-surface`, `--accent-surface`), and interactive hover states or view toggles where helpful. Avoid neon gradients, heavy drop shadows, or emoji clutter.",
  "Give chart canvases/SVGs explicit fixed pixel heights (e.g. 220px-300px, `maintainAspectRatio: false`). Let content drive document height; `vh`, `dvh`, `vmax`, or `height: 100%` on html/body is rejected.",
].join(" ");

export const HTML_RENDER_THEME_GUIDE = [
  "Use host theme CSS variables on :root, NEVER hardcoded light/dark backgrounds or raw black/white text:",
  "--background, --foreground, --muted, --muted-foreground, --card, --card-foreground, --popover, --secondary, --border, --ring, --primary, --primary-foreground, --accent, --accent-foreground, --accent-surface, --destructive (-foreground, -surface), --warning (-foreground, -surface), --success (-foreground, -surface), --info (-foreground, -surface), --code-background,",
  "--chart-1 to --chart-6 (harmonious contrast-checked data palette), --radius, --font-sans, --font-mono.",
  "The base sheet already applies background, text color, and font.",
].join(" ");

export const PAGE_SELF_CONTAINED_RULES = [
  "Self-contained HTML document: inline <style> and <script>.",
  "Prefer crisp inline SVG/Canvas/HTML or ESM/UMD scripts from allowed HTTPS CDNs:",
  DEFAULT_ALLOWED_CDNS.join(", ") + ".",
  "Local images referenced by absolute filesystem paths are automatically inlined as data URIs.",
].join(" ");

export function buildOrchestrationVisualInstructions(proactiveCharts: boolean): string {
  const triggerRule = proactiveCharts
    ? "Show an inline visual ONLY when the user asks for a chart/diagram/mockup/dashboard OR when your answer presents multi-point trends, regressions, benchmarks, or multi-item comparisons where a chart communicates clearly better than prose."
    : "Show an inline visual ONLY when the user explicitly asks for a chart, diagram, UI mockup, dashboard, or visual preview.";

  return `### Inline visuals (HTML Preview)

- Ordinary coding tasks, bug fixes, refactors (even of chart/UI files), code explanations, and plain Q&A need NO HTML visual tools. Stay completely invisible unless a visual genuinely adds value.
- ${triggerRule}
- Workflow when showing a visual: build a self-contained HTML page, check it first with \`html_preview\` (fix any console error, overflow, collapsed chart, or visual flaw silently without mentioning retries), then publish it inline with \`html_render\` using \`html_preview\`'s \`contentHeight\`.
- Never start a local HTTP server (\`http.server\`, \`vite\`, \`serve\`) just to show a visual in chat. If the user asks for a standalone \`.png\` file to post elsewhere, generate a PNG file instead of \`html_render\`.
- \`html_render\` places the interactive visual directly above your reply. Do NOT announce it ("Here is a chart above..."), do NOT restate numbers/labels already visible in it; write only concise insight or takeaways it doesn't already say.`;
}

export const HTML_PREVIEW_TOOL_DESCRIPTION = [
  `Check an HTML visual in headless Chrome before calling html_render (use ONLY when a chart, diagram, or UI mockup is warranted; skip for ordinary coding/Q&A).`,
  `Returns a rendered PNG screenshot, exact contentHeight, console errors, and layout diagnostics.`,
  PAGE_SELF_CONTAINED_RULES,
  `Theme and layout rules are in html_render.`,
].join(" ");

export const HTML_RENDER_TOOL_DESCRIPTION = [
  `Publish a verified, self-contained HTML visual (chart, architecture diagram, comparison view, UI mockup) inline in this chat thread, directly above your final reply.`,
  `Always check with html_preview first and pass its contentHeight as height (${HTML_RENDER_MIN_HEIGHT} to ${HTML_RENDER_MAX_HEIGHT}px; live frame auto-fits up to ${HTML_RENDER_MAX_FIT_HEIGHT}px).`,
  `Do NOT announce or describe the page in your text reply.`,
  HTML_RENDER_LAYOUT_GUIDE,
  HTML_RENDER_THEME_GUIDE,
].join(" ");

export const HTML_RENDER_POST_MESSAGE =
  "Shown inline to the reader directly above your reply. Do NOT mention, announce, or describe the visual; reply concisely with only the insight or answer it doesn't already say.";
