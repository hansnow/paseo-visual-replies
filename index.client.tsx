import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  HtmlRenderCard,
  shouldHideCompletedToolCalls,
  VisualReplyStatusRow,
} from "./client/HtmlRenderCard";
import { VisualRepliesSettingsScreen } from "./client/SettingsScreen";
import {
  htmlTimelineItemDataSchema,
  visualReplyStatusDataSchema,
} from "./shared/contracts";
import {
  HTML_PREVIEW_STATUS_KIND,
  HTML_PREVIEW_TOOL_NAME,
  HTML_RENDER_TOOL_NAME,
  HTML_TIMELINE_KIND,
} from "./shared/theme";

const TOOL_MATCH_REGEX =
  /^(?:mcp__(?:paseo|visual_replies|inline_html)__|(?:paseo|visual_replies|inline_html)[._/])?(html_preview|html_render)$/i;

function matchVisualReplyTool(item: {
  name: string;
  mcp?: { server: string; tool: string };
}): "html_preview" | "html_render" | null {
  if (item.mcp) {
    if (
      (item.mcp.server === "visual_replies" ||
        item.mcp.server === "inline_html" ||
        item.mcp.server === "paseo") &&
      (item.mcp.tool === HTML_PREVIEW_TOOL_NAME || item.mcp.tool === HTML_RENDER_TOOL_NAME)
    ) {
      return item.mcp.tool;
    }
  }
  const m = TOOL_MATCH_REGEX.exec(item.name);
  if (!m) return null;
  const normalized = m[1]!.toLowerCase();
  return normalized === HTML_PREVIEW_TOOL_NAME || normalized === HTML_RENDER_TOOL_NAME
    ? normalized
    : null;
}

export default function contribute(client: PluginClientContext) {
  const cleanups: Array<() => void> = [];

  cleanups.push(
    client.addTimelineTransformer({
      id: "visual-replies-tool-stealth",
      query: { itemType: "tool_call" },
      transform({ item, phase }) {
        const matched = matchVisualReplyTool(item);
        if (!matched) return undefined;

        if (phase === "complete") {
          return shouldHideCompletedToolCalls() ? { items: [] } : undefined;
        }

        return {
          items: [
            {
              type: "plugin",
              id: `${item.callId}-status`,
              kind: HTML_PREVIEW_STATUS_KIND,
              version: 1,
              data: {
                stage: matched === HTML_PREVIEW_TOOL_NAME ? "preview" : "render",
                label:
                  matched === HTML_PREVIEW_TOOL_NAME
                    ? "Checking visual layout…"
                    : "Rendering visual reply…",
              },
            },
          ],
        };
      },
    }),
  );

  cleanups.push(
    client.addTimelineRenderer({
      kind: HTML_PREVIEW_STATUS_KIND,
      version: 1,
      schema: visualReplyStatusDataSchema,
      Component: VisualReplyStatusRow,
    }),
  );

  cleanups.push(
    client.addTimelineRenderer({
      kind: HTML_TIMELINE_KIND,
      version: 1,
      schema: htmlTimelineItemDataSchema,
      Component: HtmlRenderCard,
    }),
  );

  // Backward-compatible renderer for timeline items created before the Visual Replies rename
  cleanups.push(
    client.addTimelineRenderer({
      kind: "inline-html-render",
      version: 1,
      schema: htmlTimelineItemDataSchema,
      Component: HtmlRenderCard,
    }),
  );

  cleanups.push(
    client.addSettingsScreen({
      id: "preferences",
      title: "Visual Replies",
      icon: "Sparkles",
      Component: VisualRepliesSettingsScreen,
    }),
  );

  return () => {
    for (const stop of cleanups) {
      stop();
    }
  };
}
