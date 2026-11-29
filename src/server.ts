import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { PactmereGatewayBridge, type PactmereGatewayBridgeOptions } from "./gateway.js";
import { scrubSensitiveText, toolResultLeaksSecrets } from "./session.js";
import {
  PACTMERE_MCP_SERVER_NAME,
  PACTMERE_MCP_SERVER_VERSION,
  PACTMERE_MCP_TOOLS,
  type PactmereMcpToolName,
} from "./tools.js";

const TOOL_NAMES = new Set<string>(PACTMERE_MCP_TOOLS.map((t) => t.name));

/**
 * Tool list served over ListTools (descriptions + annotations + schemas).
 * Pure mapping so documentation quality is unit-testable without transports.
 */
export const buildPactmereMcpToolList = (): ReadonlyArray<{
  readonly name: string;
  readonly description: string;
  readonly annotations?: Record<string, boolean>;
  readonly inputSchema: unknown;
}> =>
  PACTMERE_MCP_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    ...(t.annotations ? { annotations: { ...t.annotations } } : {}),
    inputSchema: t.inputSchema,
  }));

export type CreatePactmereMcpServerOptions = PactmereGatewayBridgeOptions & {
  /** Reuse an existing bridge (HTTP session slots / Durable Objects). */
  bridge?: PactmereGatewayBridge;
};

/**
 * Build an MCP Server that adapts tools onto Pactmere Gateway.
 * Wire a transport (stdio or Streamable HTTP) separately.
 */
export const createPactmereMcpServer = (
  opts: CreatePactmereMcpServerOptions = {},
): { server: Server; bridge: PactmereGatewayBridge } => {
  const bridge = opts.bridge ?? new PactmereGatewayBridge(opts);
  const server = new Server(
    { name: PACTMERE_MCP_SERVER_NAME, version: PACTMERE_MCP_SERVER_VERSION },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: buildPactmereMcpToolList(),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    if (!TOOL_NAMES.has(name)) {
      return {
        isError: true,
        content: [{ type: "text" as const, text: `Unknown tool: ${name}` }],
      };
    }
    const args =
      request.params.arguments && typeof request.params.arguments === "object"
        ? (request.params.arguments as Record<string, unknown>)
        : {};
    const result = await bridge.call(name as PactmereMcpToolName, args);
    const payload = result.ok
      ? result.content
      : {
          ...(result.content && typeof result.content === "object" ? result.content : {}),
          error: result.error,
          ...result.errorDetails,
        };
    // Defense in depth: scrub again at the MCP content boundary.
    let text = scrubSensitiveText(JSON.stringify(payload, null, 2));
    if (toolResultLeaksSecrets(text)) {
      text = JSON.stringify(
        {
          error:
            "Tool result blocked: sensitive session or attestation material was detected and withheld.",
        },
        null,
        2,
      );
    }
    return {
      isError: !result.ok,
      content: [{ type: "text" as const, text }],
    };
  });

  return { server, bridge };
};
