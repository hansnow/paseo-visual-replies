import {
  useRpc,
  useSettings,
  type PluginSurfaceProps,
} from "@getpaseo/plugin/client";
import {
  Icon,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
  checkEnvironmentRpc,
  DEFAULT_VISUAL_REPLIES_SETTINGS,
  visualRepliesSettings,
} from "../shared/contracts";
import { DEFAULT_ALLOWED_CDNS } from "../shared/theme";
import { setHideCompletedToolCallsFlag } from "./HtmlRenderCard";

export function VisualRepliesSettingsScreen({ theme, layout }: PluginSurfaceProps) {
  const toast = useToast();
  const settings = useSettings(visualRepliesSettings);
  const checkEnv = useRpc(checkEnvironmentRpc);

  const envQuery = useQuery({
    queryKey: ["visual-replies-env-status"],
    queryFn: () => checkEnv({}),
  });

  const values = settings.status === "ready" ? settings.values : DEFAULT_VISUAL_REPLIES_SETTINGS;
  const revision = settings.status === "ready" ? settings.revision : "";

  const [chromeDraft, setChromeDraft] = useState(values.chromeExecutablePath);
  const [domainsDraft, setDomainsDraft] = useState(values.extraResourceDomains);

  useEffect(() => {
    if (settings.status === "ready") {
      setChromeDraft(settings.values.chromeExecutablePath);
      setDomainsDraft(settings.values.extraResourceDomains);
      setHideCompletedToolCallsFlag(settings.values.hideToolCalls);
    }
  }, [settings.status, revision]);

  const updatePatch = async (patch: Partial<typeof values>) => {
    if (settings.status !== "ready") return;
    const next = { ...settings.values, ...patch };
    const saved = await settings.save(next, settings.revision);
    if (saved) {
      if (patch.hideToolCalls !== undefined) {
        setHideCompletedToolCallsFlag(patch.hideToolCalls);
      }
      void envQuery.refetch();
    } else if (settings.saveError) {
      toast.error(settings.saveError);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      contentContainerStyle={{
        padding: layout.compact ? 16 : 24,
        gap: 20,
      }}
    >
      <SettingsSection
        title="Behavior & Restraint"
        info="Designed to stay completely out of your way during normal coding, appearing only when an inline chart, diagram, or UI mockup genuinely communicates better than text."
      >
        <SettingsCard>
          <SettingsSwitch
            label="Enable Visual Replies"
            hint="Injects html_preview and html_render into interactive agent sessions."
            value={values.enabled}
            disabled={settings.status !== "ready" || settings.saving}
            onValueChange={(enabled) => void updatePatch({ enabled })}
          />
          <SettingsSwitch
            label="Proactive charts for trend & benchmark data"
            hint="When on, agents visualize multi-point trends, regressions, and comparisons automatically. Turn off to render visuals only when explicitly asked."
            value={values.proactiveCharts}
            disabled={settings.status !== "ready" || settings.saving || !values.enabled}
            onValueChange={(proactiveCharts) => void updatePatch({ proactiveCharts })}
          />
          <SettingsSwitch
            label="Hide intermediate tool call rows"
            hint="Hides completed html_preview and html_render tool call rows in the chat timeline so only the clean inline visual and insight remain."
            value={values.hideToolCalls}
            disabled={settings.status !== "ready" || settings.saving}
            onValueChange={(hideToolCalls) => void updatePatch({ hideToolCalls })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Headless Chrome & Sandbox">
        <SettingsCard>
          <SettingsRow
            label="Headless browser status"
            hint={
              envQuery.data?.chromeFound
                ? `Detected: ${envQuery.data.chromePath}`
                : "Chrome/Chromium not detected. Set a custom executable path below for visual self-checks."
            }
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon
                name={envQuery.data?.chromeFound ? "CheckCircle2" : "AlertCircle"}
                size={15}
                color={
                  envQuery.data?.chromeFound
                    ? theme.colors.statusSuccess
                    : theme.colors.statusWarning
                }
              />
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: "600",
                  color: envQuery.data?.chromeFound
                    ? theme.colors.statusSuccess
                    : theme.colors.statusWarning,
                }}
              >
                {envQuery.data?.chromeFound ? "Ready" : "Not found"}
              </Text>
            </View>
          </SettingsRow>

          <SettingsRow
            label="Multimodal MCP bridge"
            hint={`Cached inline visuals on disk: ${envQuery.data?.storedRendersCount ?? 0}`}
          >
            <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted }}>
              {envQuery.data?.mcpPort
                ? `127.0.0.1:${envQuery.data.mcpPort}`
                : "Initializing"}
            </Text>
          </SettingsRow>

          <SettingsInput
            key={`chrome-${revision}`}
            label="Custom Chrome executable"
            hint="Leave blank for automatic detection on macOS, Linux, and Windows."
            placeholder="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
            initialValue={values.chromeExecutablePath}
            onChangeText={setChromeDraft}
            disabled={settings.status !== "ready" || settings.saving}
          />

          <SettingsInput
            key={`domains-${revision}`}
            label="Extra HTTPS CDN origins"
            hint={`Built-in allowed origins: ${DEFAULT_ALLOWED_CDNS.join(", ")}`}
            placeholder="https://my-cdn.example.com/"
            initialValue={values.extraResourceDomains}
            onChangeText={setDomainsDraft}
            disabled={settings.status !== "ready" || settings.saving}
          />

          <SettingsAction
            label="Save browser & CDN settings"
            hint="Applies to the next preview or render immediately."
            actionLabel={settings.saving ? "Saving..." : "Save"}
            disabled={
              settings.status !== "ready" ||
              settings.saving ||
              (chromeDraft === values.chromeExecutablePath &&
                domainsDraft === values.extraResourceDomains)
            }
            onPress={() => {
              void updatePatch({
                chromeExecutablePath: chromeDraft.trim(),
                extraResourceDomains: domainsDraft.trim(),
              }).then(() => {
                toast.show("Saved Visual Replies settings", { variant: "success" });
              });
            }}
          />
        </SettingsCard>
      </SettingsSection>
    </ScrollView>
  );
}
