# Inline HTML preview

Renders self-contained, theme-adaptive HTML charts, diagrams, and interactive UI mockups inline inside Paseo agent conversations without adding sidebar items, workspace tabs, or composer clutter.

## How it works

The plugin stays silent during ordinary coding tasks. When an agent is asked for a visual or answers with multi-point trend and comparison data, it runs a two-step verification loop:

1. `html_preview` loads the HTML document in a local headless Chrome instance routed through a local-network-blocking SOCKS5 proxy, injects the active Paseo theme CSS variables, checks for console errors, broken images, viewport height loops, and horizontal overflow, measures exact content height, and returns a PNG screenshot for visual inspection.
2. `html_render` measures responsive heights across breakpoints, stores the prepared document locally on the daemon host, and appends an inline frame directly above the agent's reply while hiding intermediate tool call rows.

## Setup

- Requires Paseo 0.20.3 or later on macOS, Linux, or Windows.
- Requires a local Google Chrome, Chromium, Microsoft Edge, or Brave executable on the daemon host for headless layout verification and screenshots. A custom executable path can be configured under Settings > Plugins > Inline HTML Preview.
- Requires no external accounts or API tokens.

## Capabilities and limits

- Settings control whether the plugin is enabled, whether agents proactively visualize trend and benchmark data, whether intermediate tool call rows are hidden, the headless browser executable path, and extra HTTPS CDN origins.
- Local image files referenced by absolute paths in rendered HTML are verified by binary magic bytes (up to 10 MiB per image, 25 MiB per page) and inlined locally as data URIs.
- Rendered HTML runs inside Paseo's isolated `HtmlFrame` sandbox on desktop, web, iOS, and Android with no storage, cookies, or direct navigation, and network access limited to approved HTTPS CDN origins. All rendered files remain stored locally under `~/.paseo-html-preview` on the daemon host.
