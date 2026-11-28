import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z, type ZodRawShape } from "zod";
import { getCtx, UserError, type Ctx } from "./context.js";

export function okResult(data: unknown): CallToolResult {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return { content: [{ type: "text", text }] };
}

export function errorResult(err: unknown): CallToolResult {
  let message: string;
  if (err instanceof UserError) {
    message = err.message;
  } else if (err instanceof Error) {
    message = `Erreur inattendue : ${err.message}`;
    console.error("[ephicasse-mcp]", err);
  } else {
    message = `Erreur inattendue : ${String(err)}`;
  }
  return { content: [{ type: "text", text: message }], isError: true };
}

type CtxProvider = () => Promise<Ctx>;
const providers = new WeakMap<McpServer, CtxProvider>();

/** Ties a server instance to the way it obtains its (per-user) context. Default: env-based sign-in (stdio). */
export function bindCtx(server: McpServer, provider: CtxProvider): void {
  providers.set(server, provider);
}

/**
 * Registers an Ephicasse tool: authenticates lazily, runs the handler and turns
 * thrown errors into `isError` results instead of crashing the server.
 */
export function defineTool<S extends ZodRawShape>(
  server: McpServer,
  name: string,
  config: {
    title: string;
    description: string;
    inputSchema: S;
    annotations?: ToolAnnotations;
  },
  handler: (args: z.infer<z.ZodObject<S>>, ctx: Ctx) => Promise<unknown>,
): void {
  const callback = async (args: z.infer<z.ZodObject<S>>): Promise<CallToolResult> => {
    try {
      const ctx = await (providers.get(server) ?? getCtx)();
      return okResult(await handler(args, ctx));
    } catch (err) {
      return errorResult(err);
    }
  };
  // The SDK's generic callback type is shape-derived; our handler is typed from the same shape.
  server.registerTool(
    name,
    {
      title: config.title,
      description: config.description,
      inputSchema: config.inputSchema,
      annotations: { title: config.title, ...config.annotations },
    },
    callback as never,
  );
}

export const projectRef = z
  .string()
  .min(1)
  .describe("Project id (uuid) or project name (case-insensitive; a unique prefix also works).");

export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format attendu : YYYY-MM-DD")
  .describe("Date as YYYY-MM-DD");
