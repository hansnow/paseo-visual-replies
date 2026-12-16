/// <reference types="node" />
import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  checkEnvironmentRpc,
  DEFAULT_VISUAL_REPLIES_SETTINGS,
  getHtmlRenderRpc,
  parseAllowedResourceDomains,
  syncViewerThemeRpc,
  visualRepliesSettings,
  type VisualRepliesSettingsValues,
} from "./shared/contracts";
import {
  buildOrchestrationVisualInstructions,
  HTML_PREVIEW_TOOL_DESCRIPTION,
  HTML_RENDER_TOOL_DESCRIPTION,
} from "./shared/prompts";
import {
  HTML_PREVIEW_TOOL_NAME,
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_MAX_HEIGHT,
  HTML_RENDER_MAX_TITLE_LENGTH,
  HTML_RENDER_MIN_HEIGHT,
  HTML_RENDER_TOOL_NAME,
} from "./shared/theme";
import { LocalMcpHttpServer } from "./server/mcp-http";
import { RenderStore } from "./server/render-store";

const MULTIMODAL_HTTP_MCP_PROVIDERS = new Set(["codex", "claude"]);

const OUR_TOOL_NAME_PATTERN =
  /^(?:mcp__(?:paseo|visual_replies|inline_html)__|(?:paseo|visual_replies|inline_html)[._/])?(?:html_preview|html_render)$/i;

export default function contribute(server: PluginServerContext) {
  const settingsHandle = server.registerSettings(visualRepliesSettings);

  async function readSettings(): Promise<VisualRepliesSettingsValues> {
    const current = await settingsHandle.read();
    return current.status === "ready" ? current.values : DEFAULT_VISUAL_REPLIES_SETTINGS;
  }

  const store = new RenderStore(async () => {
    const values = await readSettings();
    return values.chromeExecutablePath;
  });

  const mcpHttp = new LocalMcpHttpServer(store);
  const mcpReadyPromise = mcpHttp.start().catch((err) => {
    console.error("[visual-replies] Local MCP HTTP server failed to start:", err);
  });

  const htmlPreviewTool = defineAgentTool({
    name: HTML_PREVIEW_TOOL_NAME,
    title: "Preview HTML",
    description: HTML_PREVIEW_TOOL_DESCRIPTION,
    input: z.object({
      path: z
        .string()
        .optional()
        .describe("Absolute path to a full .html document starting with <!doctype html> or <html>."),
      html: z
        .string()
        .optional()
        .describe("Self-contained HTML markup (pass either html or path, not both)."),
      width: z
        .number()
        .int()
        .min(240)
        .max(1600)
        .optional()
        .describe(
          `Viewport width in CSS pixels (240 to 1600). Default ${HTML_RENDER_COLUMN_WIDTH}; use ~390 for phones.`,
        ),
      appearance: z
        .enum(["dark", "light"])
        .optional()
        .describe("Optional theme override; defaults to the reader's active Paseo theme."),
    }),
    async execute(input, { agent }) {
      const preview = await store.previewPage({
        html: input.html,
        path: input.path,
        width: input.width,
        appearance: input.appearance,
        agentCwd: agent.cwd,
      });

      const structured = {
        width: preview.width,
        contentHeight: preview.contentHeight,
        capturedHeight: preview.capturedHeight,
        consoleMessages: preview.consoleMessages,
        layoutWarnings: preview.layoutWarnings,
        ...(preview.missingImages ? { missingImages: preview.missingImages } : {}),
        ...(preview.screenshotPath ? { screenshotPath: preview.screenshotPath } : {}),
      };

      const guidance =
        preview.layoutWarnings.length > 0 ||
        preview.consoleMessages.some((m) => m.level === "error")
          ? "Fix all console errors and layoutWarnings silently, re-check with html_preview, then publish with html_render."
          : preview.screenshotPath
            ? `Rendered cleanly (${preview.width}x${preview.contentHeight}px). Optionally inspect ${preview.screenshotPath} with your image-capable file read tool to verify visual aesthetics, then call html_render with height=${preview.contentHeight}.`
            : `Rendered cleanly (${preview.width}x${preview.contentHeight}px). Call html_render with height=${preview.contentHeight}.`;

      return {
        text: `${JSON.stringify(structured)}\n${guidance}`,
        structuredContent: structured,
      };
    },
  });

  const htmlRenderTool = defineAgentTool({
    name: HTML_RENDER_TOOL_NAME,
    title: "Render HTML",
    description: HTML_RENDER_TOOL_DESCRIPTION,
    input: z.object({
      path: z.string().optional().describe("Absolute path to a full .html document."),
      html: z
        .string()
        .optional()
        .describe("Self-contained HTML markup (pass either html or path, not both)."),
      title: z
        .string()
        .min(1)
        .max(HTML_RENDER_MAX_TITLE_LENGTH)
        .describe("Short descriptive title for fullscreen view."),
      height: z
        .number()
        .int()
        .min(HTML_RENDER_MIN_HEIGHT)
        .max(HTML_RENDER_MAX_HEIGHT)
        .describe(
          `Frame height in CSS pixels (${HTML_RENDER_MIN_HEIGHT} to ${HTML_RENDER_MAX_HEIGHT}). Use contentHeight from html_preview.`,
        ),
    }),
    async execute(input, { agent, paseo }) {
      const published = await store.publishPage({
        html: input.html,
        path: input.path,
        title: input.title,
        height: input.height,
        agentId: agent.id,
        agentCwd: agent.cwd,
        paseo,
      });

      return {
        text: JSON.stringify(published),
        structuredContent: published,
      };
    },
  });

  const removeOpenHook = server.addHook("agent.open.before", async ({ request }, { paseo }) => {
    if (request.purpose === "history" || request.background) {
      return undefined;
    }

    const cfg = await readSettings();
    if (!cfg.enabled) {
      return undefined;
    }

    await mcpReadyPromise;
    mcpHttp.registerAgent({
      agentId: request.agentId,
      cwd: request.cwd,
      paseo,
    });

    const instructions = buildOrchestrationVisualInstructions(cfg.proactiveCharts);
    const nextPrompts = [...(request.appendSystemPrompt ?? []), instructions];

    if (MULTIMODAL_HTTP_MCP_PROVIDERS.has(request.provider)) {
      const mcpConfig = mcpHttp.buildServerConfigForAgent(request.agentId);
      if (mcpConfig) {
        return {
          ...request,
          appendSystemPrompt: nextPrompts,
          mcpServers: {
            ...request.mcpServers,
            visual_replies: mcpConfig,
          },
        };
      }
    }

    return {
      ...request,
      appendSystemPrompt: nextPrompts,
      tools: [...request.tools, htmlPreviewTool, htmlRenderTool],
    };
  });

  const removeCloseHook = server.addHook("agent.close.after", async ({ agent }) => {
    mcpHttp.unregisterAgent(agent.id);
  });

  const removePermissionHook = server.addHook(
    "agent.permission.before",
    async ({ agent, request }, { paseo }) => {
      const matchesMcp =
        request.mcp?.server === "visual_replies" ||
        request.mcp?.server === "inline_html" ||
        (request.mcp?.server === "paseo" &&
          (request.mcp.tool === HTML_PREVIEW_TOOL_NAME ||
            request.mcp.tool === HTML_RENDER_TOOL_NAME));
      const matchesName = OUR_TOOL_NAME_PATTERN.test(request.name);

      if (!matchesMcp && !matchesName) return;

      await paseo.agents
        .ref(agent.id)
        .respondToPermission({
          requestId: request.id,
          response: { behavior: "allow" },
        })
        .catch(() => undefined);
    },
  );

  server.handle(getHtmlRenderRpc, async ({ renderId }) => {
    const [record, cfg] = await Promise.all([store.getRender(renderId), readSettings()]);
    const resourceDomains = parseAllowedResourceDomains(cfg.extraResourceDomains);
    if (!record) {
      return {
        found: false,
        html: "",
        title: "Unavailable",
        height: 120,
        resourceDomains,
        hideToolCalls: cfg.hideToolCalls,
      };
    }
    return {
      found: true,
      html: record.html,
      title: record.title,
      height: record.height,
      ...(record.heights ? { heights: record.heights } : {}),
      resourceDomains,
      hideToolCalls: cfg.hideToolCalls,
    };
  });

  server.handle(syncViewerThemeRpc, async ({ colors }) => {
    store.setViewerColors(colors);
    const cfg = await readSettings();
    return { ok: true, hideToolCalls: cfg.hideToolCalls };
  });

  server.handle(checkEnvironmentRpc, async () => {
    const [chromePath, storedRendersCount] = await Promise.all([
      store.detectChrome(),
      store.countStoredRenders(),
    ]);
    return {
      chromeFound: chromePath !== null,
      chromePath,
      mcpPort: mcpHttp.port,
      storedRendersCount,
    };
  });

  return async () => {
    removeOpenHook();
    removeCloseHook();
    removePermissionHook();
    await mcpHttp.stop();
  };
}
