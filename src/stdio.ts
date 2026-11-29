import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPactmereMcpServer } from "./server.js";

/**
 * Stdio MCP entry for local hosts (Cursor, Claude Desktop, Codex, etc.).
 *
 * Env:
 * - PACTMERE_BASE_URL — Gateway origin (default https://pactmere.chitmark.com)
 *
 * Session tokens stay in-process. Never put PACTMERE attestation secrets here.
 */
async function main(): Promise<void> {
  const baseUrl = process.env.PACTMERE_BASE_URL?.trim() || undefined;
  const { server } = createPactmereMcpServer({ baseUrl });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`pactmere-mcp failed: ${message}`);
  process.exit(1);
});
