#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createEphicasseServer } from "./server.js";

const server = createEphicasseServer();

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("[ephicasse-mcp] serveur MCP Ephicasse prêt (stdio)");

// supabase-js keeps a token-refresh timer alive; exit when the client goes away.
const shutdown = () => {
  void server.close().finally(() => process.exit(0));
};
process.stdin.on("end", shutdown);
process.stdin.on("close", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
