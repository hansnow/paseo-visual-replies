# Visual Replies for Paseo

**English** | [简体中文](./README.zh-CN.md)

**Invisible until needed. Crafted, headless-Chrome-verified inline charts, diagrams, and interactive UI mockups inside [Paseo](https://paseo.sh) agent conversations.**

`paseo-visual-replies` brings an agentic **Visual Replies** workflow—inspired by [T3 Code](https://github.com/pingdotgg/t3code)—directly into Paseo. During ordinary coding tasks, bug fixes, and plain Q&A, it adds **zero UI clutter**: no sidebar items, no extra panels, no composer buttons, no permission prompts, and no noisy tool-call rows. When a visual genuinely communicates better than prose, the agent drafts a self-contained HTML visual, inspects its own rendered screenshot and layout diagnostics in headless Chrome, fixes any flaws silently, and embeds a crisp, theme-adaptive card right above its concise takeaway.

---

## Showcase

All showcase visuals below were generated end-to-end inside the plugin's `728px` inline canvas and captured at **`@2x` Retina resolution (`1456px` physical width)** using the exact configuration and single-turn prompts listed under each example.

### 1. Cloud FinOps & Infrastructure Diagnostics (Dark Theme · `@2x`)

- **Model**: `Gemini 4 Carbon`
- **Thinking Effort**: `High`
- **Prompt**:
  > Our AWS bill jumped from $14.2k in October to $21.8k in November (+53.5%). Visualize the cost breakdown by service and show the daily spend spike where cross-AZ NAT Gateway egress surged.

<p align="center">
  <img src="./assets/showcase/finops-cost-anomaly-dark@2x.png" width="728" alt="Cloud FinOps AWS Spend Anomaly Breakdown in Dark Mode (@2x)" />
</p>

---

### 2. Interactive Product UI Mockup: Hybrid SaaS Pricing (Light Theme · `@2x`)

- **Model**: `Gemini 4 Carbon`
- **Thinking Effort**: `High`
- **Prompt**:
  > Mock up a clean, modern three-tier SaaS pricing comparison (Starter, Pro, Enterprise) with a monthly/annual billing toggle and an interactive AI compute credit slider that updates total estimated monthly cost live.

<p align="center">
  <img src="./assets/showcase/saas-pricing-mockup-light@2x.png" width="728" alt="Interactive Three-Tier SaaS Pricing UI Mockup in Light Mode (@2x)" />
</p>

---

### 3. Everyday Life & Biometrics: 14-Day Wearable Recovery & Sleep Architecture (Dark Theme · `@2x`)

- **Model**: `Gemini 4 Carbon`
- **Thinking Effort**: `High`
- **Prompt**:
  > Visualize 14 days of wearable recovery data—overnight HRV (ms) against my 62–78ms baseline band, resting heart rate, and sleep stage breakdown (Deep, REM, Core, Awake), highlighting how a red-eye flight on Day 6 and late dinner on Day 11 dipped recovery.

<p align="center">
  <img src="./assets/showcase/wearable-sleep-hrv-dark@2x.png" width="728" alt="14-Day Wearable HRV and Sleep Stage Architecture in Dark Mode (@2x)" />
</p>

---

## Why Visual Replies?

- **Zero Chrome, High Restraint**: Adds no sidebar icons, tabs, or composer toggles. `html_preview` and `html_render` are auto-approved via Paseo's `agent.permission.before` hook, and completed intermediate tool rows are hidden from the chat timeline so only the polished visual reply and concise insight remain.
- **Closed-Loop Visual Self-Check**: Before publishing anything to chat, `html_preview` renders the HTML in local headless Chrome, checks for console/page errors, broken images, `100vh` feedback loops, and horizontal clipping, measures exact content height, and returns a PNG screenshot so multimodal agents can inspect and refine their own layout silently.
- **Native Paseo Theme Adaptation**: Automatically maps Paseo's live light/dark surface, border, typography, and semantic tokens into CSS custom properties (`--background`, `--card`, `--foreground`, `--chart-1..6`, etc.) with automatic WCAG 3:1 graphic contrast adjustment—switching themes live without flashes or reloads.
- **Broad Agent Provider Support**: Attaches a local multimodal HTTP MCP bridge (returning native `image/png` blocks) for `codex` and `claude` sessions, while seamlessly providing `defineAgentTool` equivalents for `omp`, `antigravity`, and other Paseo agent providers.
- **Responsive Multi-Device Sizing**: Pre-measures document heights across mobile and desktop breakpoints (`360px`, `520px`, `728px`, `960px`) so cards open at the right height across Paseo Desktop, Web, iOS, and Android.

---

## How It Works

```mermaid
flowchart LR
  A["User Prompt / Trend Data"] --> B["Agent Drafts Self-Contained HTML"]
  B --> C["html_preview (Headless Chrome + Theme CSS)"]
  C --> D{"Errors, Overflow, or Visual Flaw?"}
  D -- "Yes (Silent Fix)" --> B
  D -- "No (Clean)" --> E["html_render (Multi-Width Measure + Local Store)"]
  E --> F["Sandboxed Inline HtmlFrame Above Agent Reply"]
```

1. **Restraint Gate**: Lightweight system instructions tell the agent to stay invisible on ordinary coding tasks and only invoke HTML visuals when explicitly asked for a chart/diagram/mockup or when presenting multi-point trends, benchmarks, and comparisons.
2. **`html_preview` (Verify)**: Loads the self-contained HTML in headless Chrome routed through a local-network-blocking SOCKS5 proxy, injects Paseo's active theme tokens, validates layout metrics, and returns a PNG screenshot plus structured diagnostics.
3. **`html_render` (Publish)**: Measures responsive heights, persists the prepared HTML locally under `~/.paseo-visual-replies`, and appends an inline card directly above the agent's reply without repeating labels or numbers already visible in the graphic.

---

## Prerequisites

1. **[Paseo](https://paseo.sh) `>= 0.20.3`** on macOS, Linux, or Windows.
2. **A local Chromium-based browser** installed on the Paseo daemon host for headless layout verification and screenshots:
   - Google Chrome, Chromium, Microsoft Edge, or Brave (detected automatically in standard OS paths, or configurable via plugin settings).
3. **No external API keys or cloud accounts required.**

---

## Installation

### Step 1: Ensure Paseo plugins are enabled

If you haven't enabled plugins on your Paseo daemon yet, turn them on once:

```bash
paseo config set plugins.enabled true
```

*(You can also enable plugins directly in the Paseo app under **Settings → Plugins**.)*

### Step 2: Install `paseo-visual-replies`

#### Option A — Install directly from GitHub (once repository is public or accessible to your Git client)

```bash
paseo plugin install git:hansnow/paseo-visual-replies
```

Or with a full Git URL:

```bash
paseo plugin install https://github.com/hansnow/paseo-visual-replies.git
```

#### Option B — Install from a local clone (great for private repos or local hacking)

```bash
git clone https://github.com/hansnow/paseo-visual-replies.git
cd paseo-visual-replies
npm install
npm run typecheck
paseo plugin install .
```

### Step 3: Verify status

```bash
paseo plugin ls
```

You should see `visual-replies` (`Visual Replies`) with status `running`. Start a new agent conversation (or send a message in an active thread) and ask for a chart, architecture diagram, or interactive UI mockup!

---

## Configuration

Open **Paseo → Settings → Plugins → Visual Replies** to customize behavior at any time:

| Setting | Default | Description |
| --- | --- | --- |
| **Enable Visual Replies** | `On` | Injects `html_preview` and `html_render` tools and visual design guidelines into interactive agent sessions. |
| **Proactive charts for trend & benchmark data** | `On` | Allows agents to automatically visualize multi-point trends, regressions, and multi-item comparisons. Turn `Off` if you only want visuals when explicitly requested. |
| **Hide intermediate tool call rows** | `On` | Hides completed `html_preview` and `html_render` tool rows in the chat timeline so only the inline visual and written takeaway appear. |
| **Custom Chrome executable** | *(Auto-detect)* | Explicit path to Chrome/Chromium/Edge/Brave if installed in a non-standard location. |
| **Extra HTTPS CDN origins** | *(Empty)* | Comma- or newline-separated extra `https://` origins permitted inside headless previews and rendered frames (built-in allowlist: `cdn.jsdelivr.net`, `cdnjs.cloudflare.com`, `unpkg.com`, `esm.sh`, `d3js.org`). |

### Helpful CLI Commands

```bash
# View recent plugin logs
paseo plugin logs visual-replies

# Reload after pulling local edits
paseo plugin reload visual-replies

# Update an installed Git/registry plugin
paseo plugin update visual-replies

# Disable or remove the plugin
paseo plugin disable visual-replies
paseo plugin remove visual-replies
```

---

## Privacy & Security

- **100% Local Storage**: Rendered HTML documents and preview metadata stay strictly on your own daemon host under `~/.paseo-visual-replies`. Nothing is uploaded to third-party servers.
- **SSRF & Local-Network Protection**: During `html_preview` and `html_render`, headless Chrome runs behind an ephemeral loopback SOCKS5 proxy that blocks `localhost`, RFC1918 private networks, link-local/cloud metadata IPs, and non-HTTPS ports—allowing outbound requests only to `:443` on approved public CDN origins.
- **Sandboxed Rendering**: Inline cards render inside Paseo's isolated `HtmlFrame` sandbox (cross-platform iframe/WebView with no cookies, no `localStorage`, no parent DOM access, and strict Content Security Policy).
- **Safe Local Image Inlining**: Local image paths referenced by an agent are verified by binary magic bytes (`PNG`, `JPEG`, `GIF`, `WebP`, `AVIF`, `BMP`, `ICO`; SVG excluded to prevent script injection), capped at `10 MiB` per image / `25 MiB` total, and converted locally to `data:` URIs.

---

## Attribution & Disclaimer

This project is heavily inspired by the **Visual Replies** feature (`html_preview` + `html_render`) in **[T3 Code (`pingdotgg/t3code`)](https://github.com/pingdotgg/t3code)**, created by **T3 Tools Inc.** and released under the [MIT License](https://github.com/pingdotgg/t3code/blob/main/LICENSE).

Specifically, portions of the following components were adapted from T3 Code for Paseo's plugin SDK and cross-platform UI architecture:
- The two-step `html_preview` → `html_render` visual verification workflow and restraint-oriented prompt structure
- Semantic theme CSS variable injection and WCAG 3:1 graphic contrast adjustment (`shared/theme.ts`)
- Static viewport-height feedback-loop detection (`100vh` / `dvh` / `svh` / `lvh`) and contained `Element.prototype.scrollIntoView` polyfill (`shared/theme.ts`)
- Ephemeral local-network-blocking SOCKS5 proxy for headless Chrome (`server/public-proxy.ts`)

> **Trademark & Non-Affiliation Notice**: `paseo-visual-replies` is an independent, unofficial community plugin built for [Paseo](https://paseo.sh). It is **not** affiliated with, endorsed by, sponsored by, or maintained by T3 Tools, Inc. or Paseo. "T3 Code" is a trademark of T3 Tools, Inc.

---

## License

Released under the [MIT License](./LICENSE).  
Copyright © 2026 hansnow. Includes third-party MIT-licensed code Copyright © 2026 T3 Tools Inc.
