# Visual Replies for Paseo

**English** | [简体中文](./README.zh-CN.md) · [Official Paseo Plugin Listing](https://paseo.sh/plugins/hansnow/visual-replies)

**Invisible until needed. Interactive charts, architecture diagrams, and UI mockups rendered inline inside [Paseo](https://paseo.sh) conversations.**

`paseo-visual-replies` brings **Visual Replies**—inspired by [T3 Code](https://github.com/pingdotgg/t3code)—to Paseo. During everyday coding, debugging, and Q&A, it stays completely out of the way: no extra sidebar icons, panels, composer buttons, permission popups, or cluttered tool rows. When a chart or mockup communicates better than text, the agent builds a self-contained visual, verifies its layout and rendering in headless Chrome behind the scenes, and places a theme-adaptive card right above a concise written takeaway.

---

## Showcase

Ask in plain language—get interactive charts, diagnostics, and UI mockups directly inside your chat.

### 1. Cloud FinOps & Spend Anomaly Diagnostics

**Model:** `Gemini 4 Carbon` · **Thinking:** `High`

> Our AWS bill jumped from $14.2k in October to $21.8k in November (+53.5%). Visualize the cost breakdown by service and show the daily spend spike where cross-AZ NAT Gateway egress surged.

<p align="center">
  <img src="./assets/showcase/finops-cost-anomaly-dark@2x.png" width="728" alt="Cloud FinOps AWS Spend Anomaly Breakdown" />
</p>

---

### 2. Interactive SaaS Pricing Mockup

**Model:** `Gemini 4 Carbon` · **Thinking:** `High`

> Mock up a clean, modern three-tier SaaS pricing comparison (Starter, Pro, Enterprise) with a monthly/annual billing toggle and an interactive AI compute credit slider that updates total estimated monthly cost live.

<p align="center">
  <img src="./assets/showcase/saas-pricing-mockup-light@2x.png" width="728" alt="Interactive Three-Tier SaaS Pricing UI Mockup" />
</p>

---

### 3. 14-Day Wearable Recovery & Sleep Architecture

**Model:** `Gemini 4 Carbon` · **Thinking:** `High`

> Visualize 14 days of wearable recovery data—overnight HRV (ms) against my 62–78ms baseline band, resting heart rate, and sleep stage breakdown (Deep, REM, Core, Awake), highlighting how a red-eye flight on Day 6 and late dinner on Day 11 dipped recovery.

<p align="center">
  <img src="./assets/showcase/wearable-sleep-hrv-dark@2x.png" width="728" alt="14-Day Wearable HRV and Sleep Stage Architecture" />
</p>

---

## Why Visual Replies?

- **Zero Clutter, High Restraint**: No extra buttons, tabs, or toggles to manage. Stays silent on normal code tasks, runs without interrupting you for tool approvals, and hides intermediate tool steps once the visual is ready.
- **Self-Verified Before You See It**: Every visual is pre-rendered in local headless Chrome to catch console errors, broken assets, layout clipping, or sizing issues—allowing the agent to polish flaws silently before publishing.
- **Seamless Light & Dark Themes**: Inherits Paseo's active surface, border, typography, and accent palette automatically with built-in WCAG 3:1 contrast tuning, adapting live whenever you switch themes.
- **Works Across Agent Providers**: Supports multimodal screenshot feedback for Claude Code and Codex via a local MCP bridge, with built-in native tool support for other Paseo providers.
- **Responsive Across Devices**: Pre-measures layouts across mobile and desktop widths so inline cards fit cleanly on Paseo Desktop, Web, iOS, and Android.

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

Turn on plugin support in the Paseo app under **Settings → Plugins**, or via the CLI:

```bash
paseo daemon config set pluginsEnabled true
```

### Step 2: Install Visual Replies

#### Option A — Install from the Official Paseo Plugin Registry (Recommended)

Search for **Visual Replies** in **Paseo → Settings → Plugins** ([`paseo.sh/plugins/hansnow/visual-replies`](https://paseo.sh/plugins/hansnow/visual-replies)) and click **Install**, or run:

```bash
paseo plugin add hansnow/visual-replies
```

#### Option B — Install directly from npm or GitHub

```bash
# From npm
paseo plugin add npm:paseo-visual-replies

# From GitHub
paseo plugin add git:hansnow/paseo-visual-replies
```

#### Option C — Install from a local clone (for local development)

```bash
git clone https://github.com/hansnow/paseo-visual-replies.git
cd paseo-visual-replies
npm install
npm run typecheck
paseo plugin add .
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

# Check and update the installed plugin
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
