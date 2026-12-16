import { Platform } from "react-native";
import type { HtmlRenderThemePayload } from "../shared/theme";

interface WebIframeElement {
  title: string;
  srcdoc: string;
  referrerPolicy: string;
  readonly contentWindow: {
    postMessage(message: unknown, targetOrigin: string): void;
  } | null;
  readonly style: {
    width: string;
    height: string;
    border: string;
    display: string;
    backgroundColor: string;
    overflow: string;
  };
  setAttribute(name: string, value: string): void;
  remove(): void;
}

interface WebContainerElement {
  innerHTML: string;
  appendChild(child: WebIframeElement): void;
}

interface WebMessageEvent {
  readonly source: unknown;
  readonly data: unknown;
}

interface WebGlobals {
  readonly document?: {
    createElement(tag: "iframe"): WebIframeElement;
  };
  readonly window?: {
    addEventListener(type: "message", listener: (event: WebMessageEvent) => void): void;
    removeEventListener(type: "message", listener: (event: WebMessageEvent) => void): void;
  };
}

function getWebGlobals(): WebGlobals | null {
  if (Platform.OS !== "web") return null;
  return globalThis as unknown as WebGlobals;
}

export function canUseWebIframeFallback(): boolean {
  const web = getWebGlobals();
  return Platform.OS === "web" && Boolean(web?.document && web?.window);
}

export interface WebIframeMountHandle {
  postTheme(theme: HtmlRenderThemePayload): void;
  dispose(): void;
}

export function mountWebIframeFallback(
  hostNode: unknown,
  options: {
    title: string;
    html: string;
    initialHeight: number;
    fill?: boolean;
    onMessage: (data: unknown) => void;
  },
): WebIframeMountHandle | null {
  const web = getWebGlobals();
  if (!web?.document || !web.window || !hostNode || typeof hostNode !== "object") {
    return null;
  }
  const container = hostNode as WebContainerElement;
  if (typeof container.appendChild !== "function") {
    return null;
  }

  const iframe = web.document.createElement("iframe");
  iframe.title = options.title;
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.referrerPolicy = "no-referrer";
  iframe.style.width = "100%";
  iframe.style.height = options.fill ? "100%" : `${options.initialHeight}px`;
  iframe.style.border = "0";
  iframe.style.display = "block";
  iframe.style.backgroundColor = "transparent";
  iframe.style.overflow = options.fill ? "auto" : "hidden";
  iframe.srcdoc = options.html;

  container.innerHTML = "";
  container.appendChild(iframe);

  const listener = (event: WebMessageEvent) => {
    if (!iframe.contentWindow || event.source !== iframe.contentWindow) return;
    if (
      !options.fill &&
      event.data &&
      typeof event.data === "object" &&
      (event.data as Record<string, unknown>).type === "inline-html:size"
    ) {
      const h = (event.data as Record<string, unknown>).height;
      if (typeof h === "number" && Number.isFinite(h) && h > 0) {
        iframe.style.height = `${Math.min(12000, Math.max(80, Math.ceil(h)))}px`;
      }
    }
    options.onMessage(event.data);
  };

  web.window.addEventListener("message", listener);

  return {
    postTheme(theme) {
      iframe.contentWindow?.postMessage({ type: "inline-html:theme", theme }, "*");
    },
    dispose() {
      web.window?.removeEventListener("message", listener);
      iframe.remove();
    },
  };
}
