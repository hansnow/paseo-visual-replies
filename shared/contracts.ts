import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { DEFAULT_ALLOWED_CDNS } from "./theme";

export const visualRepliesSettings = defineSettings({
  id: "preferences",
  scope: "host",
  version: 1,
  schema: z.object({
    enabled: z.boolean().default(true),
    proactiveCharts: z.boolean().default(true),
    hideToolCalls: z.boolean().default(true),
    chromeExecutablePath: z.string().default(""),
    extraResourceDomains: z.string().default(""),
  }),
});

export type VisualRepliesSettingsValues = z.output<typeof visualRepliesSettings.schema>;

export const DEFAULT_VISUAL_REPLIES_SETTINGS: VisualRepliesSettingsValues = {
  enabled: true,
  proactiveCharts: true,
  hideToolCalls: true,
  chromeExecutablePath: "",
  extraResourceDomains: "",
};

export function parseAllowedResourceDomains(extra: string): string[] {
  const custom = extra
    .split(/[\n,\s]+/u)
    .map((entry) => entry.trim())
    .filter((entry) => /^https:\/\/[^\s"'<>]+$/iu.test(entry));
  return [...new Set([...DEFAULT_ALLOWED_CDNS, ...custom])];
}

export const htmlTimelineItemDataSchema = z.object({
  renderId: z.string().min(1),
  title: z.string().min(1),
  height: z.number(),
  heights: z.array(z.tuple([z.number(), z.number()])).optional(),
});

export type HtmlTimelineItemData = z.output<typeof htmlTimelineItemDataSchema>;

export const visualReplyStatusDataSchema = z.object({
  stage: z.enum(["preview", "render"]),
  label: z.string(),
});

export type VisualReplyStatusData = z.output<typeof visualReplyStatusDataSchema>;

export const paseoColorsSchema = z.object({
  surface0: z.string(),
  surface1: z.string(),
  surface2: z.string(),
  border: z.string(),
  foreground: z.string(),
  foregroundMuted: z.string(),
  accent: z.string(),
  accentForeground: z.string(),
  statusSuccess: z.string(),
  statusWarning: z.string(),
  statusDanger: z.string(),
});

export const getHtmlRenderRpc = defineRpc({
  name: "visual_replies.get_render",
  input: z.object({
    renderId: z.string().min(1),
  }),
  output: z.object({
    found: z.boolean(),
    html: z.string(),
    title: z.string(),
    height: z.number(),
    heights: z.array(z.tuple([z.number(), z.number()])).optional(),
    resourceDomains: z.array(z.string()),
    hideToolCalls: z.boolean(),
  }),
});

export const syncViewerThemeRpc = defineRpc({
  name: "visual_replies.sync_viewer_theme",
  input: z.object({
    colors: paseoColorsSchema,
  }),
  output: z.object({
    ok: z.boolean(),
    hideToolCalls: z.boolean(),
  }),
});

export const checkEnvironmentRpc = defineRpc({
  name: "visual_replies.check_environment",
  input: z.object({}),
  output: z.object({
    chromeFound: z.boolean(),
    chromePath: z.string().nullable(),
    mcpPort: z.number().nullable(),
    storedRendersCount: z.number(),
  }),
});
