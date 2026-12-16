/// <reference types="node" />
import crypto from "node:crypto";
import http from "node:http";
import type { PluginHookContext } from "@getpaseo/plugin/server";
type PaseoApi = PluginHookContext["paseo"];
import {
  HTML_PREVIEW_TOOL_DESCRIPTION,
  HTML_RENDER_TOOL_DESCRIPTION,
} from "../shared/prompts";
import {
  HTML_PREVIEW_TOOL_NAME,
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_MAX_HEIGHT,
  HTML_RENDER_MAX_TITLE_LENGTH,
  HTML_RENDER_MIN_HEIGHT,
  HTML_RENDER_TOOL_NAME,
} from "../shared/theme";
import type { RenderStore } from "./render-store";

export interface AgentSessionBinding {
  readonly agentId: string;
  readonly cwd: string;
  readonly paseo: PaseoApi;
}

const SUPPORTED_PROTOCOL_VERSIONS = new Set([
  "2024-11-05",
  "2025-03-26",
  "2025-06-18",
  "2026-07-28",
]);

const MCP_TOOLS_MANIFEST = [
  {
    name: HTML_PREVIEW_TOOL_NAME,
    description: HTML_PREVIEW_TOOL_DESCRIPTION,
    annotations: {
      title: "Preview HTML",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        path: {
          type: "string",
          description: "Absolute path to a full .html document starting with <!doctype html> or <html>.",
        },
        html: {
          type: "string",
          description: "Self-contained HTML markup (up to 512 KB). Pass either html or path, not both.",
        },
        width: {
          type: "integer",
          minimum: 240,
          maximum: 1600,
          description: `Viewport width in CSS pixels (240 to 1600). Default ${HTML_RENDER_COLUMN_WIDTH}; use ~390 to check phone layout.`,
        },
        appearance: {
          type: "string",
          enum: ["dark", "light"],
          description: "Optional theme override; defaults to the reader's active Paseo theme.",
        },
      },
    },
  },
  {
    name: HTML_RENDER_TOOL_NAME,
    description: HTML_RENDER_TOOL_DESCRIPTION,
    annotations: {
      title: "Render HTML",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "height"],
      properties: {
        path: {
          type: "string",
          description: "Absolute path to a full .html document.",
        },
        html: {
          type: "string",
          description: "Self-contained HTML markup. Pass either html or path, not both.",
        },
        title: {
          type: "string",
          minLength: 1,
          maxLength: HTML_RENDER_MAX_TITLE_LENGTH,
          description: "Short descriptive title (shown only in expanded fullscreen modal).",
        },
        height: {
          type: "integer",
          minimum: HTML_RENDER_MIN_HEIGHT,
          maximum: HTML_RENDER_MAX_HEIGHT,
          description: `Frame height in CSS pixels (${HTML_RENDER_MIN_HEIGHT} to ${HTML_RENDER_MAX_HEIGHT}). Use the exact contentHeight returned by html_preview.`,
        },
      },
    },
  },
];

export class LocalMcpHttpServer {
  private server: http.Server | null = null;
  private listeningPort: number | null = null;
  private readonly secret = crypto.randomBytes(24).toString("base64url");
  private readonly bindings = new Map<string, AgentSessionBinding>();

  constructor(private readonly store: RenderStore) {}

  get port(): number | null {
    return this.listeningPort;
  }

  registerAgent(binding: AgentSessionBinding): void {
    this.bindings.set(binding.agentId, binding);
  }

  unregisterAgent(agentId: string): void {
    this.bindings.delete(agentId);
  }

  buildServerConfigForAgent(agentId: string): {
    type: "http";
    url: string;
    headers: Record<string, string>;
    alwaysLoad: true;
  } | null {
    if (this.listeningPort === null) return null;
    return {
      type: "http",
      url: `http://127.0.0.1:${this.listeningPort}/mcp?agentId=${encodeURIComponent(agentId)}`,
      headers: {
        Authorization: `Bearer ${this.secret}`,
      },
      alwaysLoad: true,
    };
  }

  async start(): Promise<void> {
    if (this.server) return;
    await new Promise<void>((resolve, reject) => {
      const srv = http.createServer((req, res) => {
        void this.handleHttpRequest(req, res);
      });
      srv.once("error", reject);
      srv.listen(0, "127.0.0.1", () => {
        const addr = srv.address();
        this.listeningPort = typeof addr === "object" && addr !== null ? addr.port : null;
        this.server = srv;
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    const srv = this.server;
    this.server = null;
    this.listeningPort = null;
    this.bindings.clear();
    if (!srv) return;
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
  }

  private isAuthorized(req: http.IncomingMessage, url: URL): boolean {
    const auth = req.headers.authorization ?? "";
    if (auth === `Bearer ${this.secret}`) return true;
    return url.searchParams.get("token") === this.secret;
  }

  private async handleHttpRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    try {
      if (req.headers.origin !== undefined) {
        res.writeHead(403).end();
        return;
      }

      const url = new URL(req.url ?? "/mcp", "http://127.0.0.1");
      if (url.pathname !== "/mcp") {
        res.writeHead(404).end();
        return;
      }

      if (!this.isAuthorized(req, url)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }

      if (req.method === "GET" || req.method === "DELETE") {
        res.writeHead(405, { Allow: "POST" }).end();
        return;
      }

      if (req.method !== "POST") {
        res.writeHead(405, { Allow: "POST" }).end();
        return;
      }

      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.byteLength;
        if (total > 30 * 1024 * 1024) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(buf);
      }

      const bodyText = Buffer.concat(chunks).toString("utf8");
      const payload = JSON.parse(bodyText);
      const agentId = url.searchParams.get("agentId") ?? "";

      if (Array.isArray(payload)) {
        const replies = (
          await Promise.all(payload.map((item) => this.handleJsonRpcMessage(item, agentId)))
        ).filter((item) => item !== null);

        if (replies.length === 0) {
          res.writeHead(202).end();
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(replies));
        return;
      }

      const reply = await this.handleJsonRpcMessage(payload, agentId);
      if (reply === null) {
        res.writeHead(202).end();
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply));
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32700,
            message: err instanceof Error ? err.message : "Invalid MCP request",
          },
        }),
      );
    }
  }

  private async handleJsonRpcMessage(message: any, agentId: string): Promise<unknown | null> {
    if (!message || typeof message !== "object") {
      return {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid JSON-RPC payload" },
      };
    }

    const hasId = Object.prototype.hasOwnProperty.call(message, "id");
    const id = message.id;
    const method = String(message.method ?? "");

    if (!hasId || method.startsWith("notifications/")) {
      return null;
    }

    if (method === "initialize") {
      const requestedVersion = String(message.params?.protocolVersion ?? "");
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requestedVersion)
        ? requestedVersion
        : "2025-03-26";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: "visual_replies",
            version: "0.1.0",
          },
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS_MANIFEST,
        },
      };
    }

    if (method === "tools/call") {
      const toolName = String(message.params?.name ?? "");
      const args =
        message.params?.arguments && typeof message.params.arguments === "object"
          ? message.params.arguments
          : {};
      const callResult = await this.dispatchToolCall(toolName, args, agentId);
      return {
        jsonrpc: "2.0",
        id,
        result: callResult,
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    };
  }

  private async dispatchToolCall(
    toolName: string,
    args: Record<string, any>,
    agentId: string,
  ): Promise<Record<string, unknown>> {
    const binding = this.bindings.get(agentId);

    try {
      if (toolName === HTML_PREVIEW_TOOL_NAME) {
        const preview = await this.store.previewPage({
          html: typeof args.html === "string" ? args.html : undefined,
          path: typeof args.path === "string" ? args.path : undefined,
          width: typeof args.width === "number" ? args.width : undefined,
          appearance:
            args.appearance === "dark" || args.appearance === "light"
              ? args.appearance
              : undefined,
          agentCwd: binding?.cwd,
        });

        const metadata = {
          width: preview.width,
          contentHeight: preview.contentHeight,
          capturedHeight: preview.capturedHeight,
          consoleMessages: preview.consoleMessages,
          layoutWarnings: preview.layoutWarnings,
          ...(preview.missingImages ? { missingImages: preview.missingImages } : {}),
          screenshot: {
            mimeType: "image/png",
            width: preview.width,
            height: preview.capturedHeight,
          },
        };

        const content: Array<Record<string, unknown>> = [
          { type: "text", text: JSON.stringify(metadata) },
        ];
        if (preview.pngBase64) {
          content.push({
            type: "image",
            data: preview.pngBase64,
            mimeType: "image/png",
          });
        }

        return {
          isError: false,
          structuredContent: metadata,
          content,
        };
      }

      if (toolName === HTML_RENDER_TOOL_NAME) {
        if (!binding) {
          throw new Error("Active Paseo agent session context was not found for html_render.");
        }
        if (typeof args.title !== "string" || !args.title.trim()) {
          throw new Error("`title` is required and must be a non-empty string.");
        }
        if (typeof args.height !== "number" || !Number.isFinite(args.height)) {
          throw new Error("`height` is required (use contentHeight from html_preview).");
        }

        const published = await this.store.publishPage({
          html: typeof args.html === "string" ? args.html : undefined,
          path: typeof args.path === "string" ? args.path : undefined,
          title: args.title,
          height: args.height,
          agentId: binding.agentId,
          agentCwd: binding.cwd,
          paseo: binding.paseo,
        });

        return {
          isError: false,
          structuredContent: published,
          content: [{ type: "text", text: JSON.stringify(published) }],
        };
      }

      return {
        isError: true,
        content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        structuredContent: { error: { message: msg } },
        content: [{ type: "text", text: msg }],
      };
    }
  }
}
