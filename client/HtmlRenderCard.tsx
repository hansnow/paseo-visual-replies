import {
  useRpc,
  type PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import {
  HtmlFrame,
  Icon,
  Modal,
  type HtmlFrameHandle,
} from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Linking, Pressable, Text, View } from "react-native";
import {
  getHtmlRenderRpc,
  syncViewerThemeRpc,
  type HtmlTimelineItemData,
  type VisualReplyStatusData,
} from "../shared/contracts";
import {
  buildHtmlRenderTheme,
  DEFAULT_ALLOWED_CDNS,
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_MAX_FIT_HEIGHT,
  HTML_RENDER_MIN_HEIGHT,
  interpolateFrameHeight,
  patchHtmlThemeStyle,
  type HtmlRenderThemePayload,
} from "../shared/theme";
import {
  canUseWebIframeFallback,
  mountWebIframeFallback,
  type WebIframeMountHandle,
} from "./web";

// React.forwardRef components (`ForwardRefExoticComponent`) have `typeof === "object"`.
const HAS_NATIVE_HTML_FRAME =
  Boolean(HtmlFrame) && (typeof HtmlFrame === "function" || typeof HtmlFrame === "object");

const MAX_REMEMBERED_HEIGHTS = 200;
const rememberedHeights = new Map<string, number>();

function rememberHeight(renderId: string, height: number): void {
  rememberedHeights.delete(renderId);
  rememberedHeights.set(renderId, height);
  if (rememberedHeights.size > MAX_REMEMBERED_HEIGHTS) {
    const oldest = rememberedHeights.keys().next().value;
    if (oldest !== undefined) {
      rememberedHeights.delete(oldest);
    }
  }
}

let hideCompletedToolCallsFlag = true;
export function shouldHideCompletedToolCalls(): boolean {
  return hideCompletedToolCallsFlag;
}
export function setHideCompletedToolCallsFlag(next: boolean): void {
  hideCompletedToolCallsFlag = next;
}

let lastSyncedThemeKey = "";

export function VisualReplyStatusRow({
  item,
  theme,
}: PluginTimelineItemProps<VisualReplyStatusData>) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingVertical: 3,
        opacity: 0.72,
      }}
    >
      <Icon
        name={item.data.stage === "preview" ? "Eye" : "Sparkles"}
        size={13}
        color={theme.colors.foregroundMuted}
      />
      <Text
        style={{
          fontSize: 12,
          color: theme.colors.foregroundMuted,
        }}
      >
        {item.data.label}
      </Text>
    </View>
  );
}

function WebFallbackFrame({
  title,
  html,
  initialHeight,
  fill,
  theme,
  onMessage,
}: {
  title: string;
  html: string;
  initialHeight: number;
  fill?: boolean;
  theme: HtmlRenderThemePayload;
  onMessage: (data: unknown) => void;
}) {
  const hostRef = useRef<View>(null);
  const handleRef = useRef<WebIframeMountHandle | null>(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    const mounted = mountWebIframeFallback(hostRef.current, {
      title,
      html,
      initialHeight,
      fill,
      onMessage: (msg) => onMessageRef.current(msg),
    });
    handleRef.current = mounted;
    return () => {
      handleRef.current = null;
      mounted?.dispose();
    };
  }, [title, html, fill]);

  useEffect(() => {
    handleRef.current?.postTheme(theme);
  }, [theme]);

  return (
    <View
      ref={hostRef}
      style={fill ? { flex: 1, width: "100%" } : { width: "100%", minHeight: initialHeight }}
    />
  );
}

export function HtmlRenderCard({
  item,
  theme,
  layout,
}: PluginTimelineItemProps<HtmlTimelineItemData>) {
  const { renderId, title, height: baseHeight, heights } = item.data;
  const fetchRender = useRpc(getHtmlRenderRpc);
  const syncViewerTheme = useRpc(syncViewerThemeRpc);

  const inlineFrameRef = useRef<HtmlFrameHandle>(null);
  const fullscreenFrameRef = useRef<HtmlFrameHandle>(null);

  const [containerWidth, setContainerWidth] = useState<number>(
    layout.compact ? 360 : HTML_RENDER_COLUMN_WIDTH,
  );
  const [hovered, setHovered] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [expandedImage, setExpandedImage] = useState<{ src: string; alt: string } | null>(null);

  const renderTheme = useMemo(() => buildHtmlRenderTheme(theme.colors), [theme.colors]);

  useEffect(() => {
    const key = JSON.stringify(theme.colors);
    if (key === lastSyncedThemeKey) return;
    lastSyncedThemeKey = key;
    void syncViewerTheme({ colors: theme.colors })
      .then((res) => {
        setHideCompletedToolCallsFlag(res.hideToolCalls);
      })
      .catch(() => undefined);
  }, [theme.colors, syncViewerTheme]);

  const renderQuery = useQuery({
    queryKey: ["visual-reply-render", renderId],
    queryFn: async () => {
      const result = await fetchRender({ renderId });
      setHideCompletedToolCallsFlag(result.hideToolCalls);
      return result;
    },
    staleTime: 30 * 60 * 1000,
  });

  const initialPatchedRef = useRef<{ renderId: string; rawHtml: string; patched: string } | null>(
    null,
  );
  const rawHtml = renderQuery.data?.html ?? "";
  if (
    rawHtml &&
    (!initialPatchedRef.current ||
      initialPatchedRef.current.renderId !== renderId ||
      initialPatchedRef.current.rawHtml !== rawHtml)
  ) {
    initialPatchedRef.current = {
      renderId,
      rawHtml,
      patched: patchHtmlThemeStyle(rawHtml, renderTheme),
    };
  }
  const initialThemedHtml = initialPatchedRef.current?.patched ?? "";

  const pushThemeToFrames = useCallback(() => {
    const payload = { type: "inline-html:theme", theme: renderTheme };
    inlineFrameRef.current?.postMessage(payload);
    fullscreenFrameRef.current?.postMessage(payload);
  }, [renderTheme]);

  useEffect(() => {
    pushThemeToFrames();
  }, [pushThemeToFrames]);

  const recordMeasuredHeight = useCallback(
    (nextHeight: number) => {
      if (!Number.isFinite(nextHeight) || nextHeight <= 0) return;
      const clamped = Math.min(
        HTML_RENDER_MAX_FIT_HEIGHT,
        Math.max(HTML_RENDER_MIN_HEIGHT, Math.ceil(nextHeight)),
      );
      rememberHeight(renderId, clamped);
    },
    [renderId],
  );

  const handleFrameMessage = useCallback(
    (raw: unknown) => {
      if (!raw || typeof raw !== "object") return;
      const msg = raw as Record<string, unknown>;
      if (msg.type === "inline-html:ready") {
        pushThemeToFrames();
        return;
      }
      if (msg.type === "inline-html:size" && typeof msg.height === "number") {
        recordMeasuredHeight(msg.height);
        return;
      }
      if (msg.type === "inline-html:open-link" && typeof msg.url === "string") {
        if (/^https?:\/\//i.test(msg.url)) {
          void Linking.openURL(msg.url).catch(() => undefined);
        }
        return;
      }
      if (msg.type === "inline-html:open-image" && typeof msg.src === "string") {
        setExpandedImage({
          src: msg.src,
          alt: typeof msg.alt === "string" && msg.alt.trim() ? msg.alt.trim() : title,
        });
      }
    },
    [pushThemeToFrames, recordMeasuredHeight, title],
  );

  const startingHeight = interpolateFrameHeight(
    baseHeight,
    renderQuery.data?.heights ?? heights,
    containerWidth,
    rememberedHeights.get(renderId),
  );

  const allowedDomains = renderQuery.data?.resourceDomains ?? [...DEFAULT_ALLOWED_CDNS];
  const canFallbackWeb = !HAS_NATIVE_HTML_FRAME && canUseWebIframeFallback();

  if (!HAS_NATIVE_HTML_FRAME && !canFallbackWeb) {
    return (
      <View
        style={{
          padding: 12,
          borderRadius: 8,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
        }}
      >
        <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted }}>
          Update the Paseo app to render inline HTML visuals ({title}).
        </Text>
      </View>
    );
  }

  if (renderQuery.isError || (renderQuery.data && !renderQuery.data.found)) {
    return (
      <View
        style={{
          height: 64,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 8,
          backgroundColor: theme.colors.surface1,
        }}
      >
        <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted }}>
          Unable to load visual: {title}
        </Text>
      </View>
    );
  }

  const showControls = layout.compact || hovered;

  return (
    <View
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && w !== containerWidth) {
          setContainerWidth(w);
        }
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        position: "relative",
        width: "100%",
        marginVertical: 2,
      }}
    >
      {initialThemedHtml ? (
        <>
          {HAS_NATIVE_HTML_FRAME ? (
            <HtmlFrame
              ref={inlineFrameRef}
              html={initialThemedHtml}
              csp={{ resourceDomains: allowedDomains }}
              height={startingHeight}
              autoHeight={{ min: HTML_RENDER_MIN_HEIGHT, max: HTML_RENDER_MAX_FIT_HEIGHT }}
              scrollEnabled={false}
              onLoad={pushThemeToFrames}
              onContentHeight={({ height }) => recordMeasuredHeight(height)}
              onMessage={handleFrameMessage}
            />
          ) : (
            <WebFallbackFrame
              title={title}
              html={initialThemedHtml}
              initialHeight={startingHeight}
              theme={renderTheme}
              onMessage={handleFrameMessage}
            />
          )}

          <View
            style={{
              position: "absolute",
              top: 6,
              right: 6,
              opacity: showControls ? 0.92 : 0,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Expand ${title} full screen`}
              onHoverIn={() => setHovered(true)}
              onPress={() => setFullscreenOpen(true)}
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon name="Maximize2" size={13} color={theme.colors.foreground} />
            </Pressable>
          </View>

          <Modal
            title={title}
            open={fullscreenOpen}
            onOpenChange={setFullscreenOpen}
          >
            <Modal.Content
              scrollable={false}
              style={{
                height: layout.compact ? 520 : 680,
                backgroundColor: theme.colors.surface0,
              }}
              contentContainerStyle={{
                padding: 8,
                gap: 0,
                flex: 1,
              }}
            >
              {HAS_NATIVE_HTML_FRAME ? (
                <HtmlFrame
                  ref={fullscreenFrameRef}
                  html={patchHtmlThemeStyle(rawHtml, renderTheme)}
                  csp={{ resourceDomains: allowedDomains }}
                  fill
                  scrollEnabled
                  onLoad={pushThemeToFrames}
                  onMessage={handleFrameMessage}
                />
              ) : (
                <WebFallbackFrame
                  title={title}
                  html={patchHtmlThemeStyle(rawHtml, renderTheme)}
                  initialHeight={640}
                  fill
                  theme={renderTheme}
                  onMessage={handleFrameMessage}
                />
              )}
            </Modal.Content>
          </Modal>

          <Modal
            title={expandedImage?.alt ?? "Image"}
            open={expandedImage !== null}
            onOpenChange={(open) => {
              if (!open) setExpandedImage(null);
            }}
          >
            <Modal.Content
              scrollable={false}
              style={{
                height: layout.compact ? 420 : 580,
                backgroundColor: theme.colors.surface0,
              }}
              contentContainerStyle={{
                padding: 12,
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {expandedImage ? (
                <Image
                  source={{ uri: expandedImage.src }}
                  resizeMode="contain"
                  accessibilityLabel={expandedImage.alt}
                  style={{ width: "100%", height: "100%" }}
                />
              ) : null}
            </Modal.Content>
          </Modal>
        </>
      ) : (
        <View
          style={{
            height: startingHeight,
            width: "100%",
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            opacity: 0.35,
          }}
        />
      )}
    </View>
  );
}
