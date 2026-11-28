import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { q, UserError } from "../context.js";
import { nextPosition, resolveProject } from "../helpers.js";
import { defineTool, projectRef } from "../tool.js";
import type { LinkRow } from "../types.js";

/** Les sessions Claude sont stockées dans project_links avec ce type (affichées dans l'onglet « Claude »). */
export const SESSION_KIND = "claude_session";

export function registerSessionTools(server: McpServer): void {
  defineTool(
    server,
    "ephicasse_save_session",
    {
      title: "Save Claude session link",
      description:
        "Save the link of the current Claude conversation/session (https://claude.ai/...) in the project's 'Claude' tab so the user can reopen it later. Call this when you start meaningful work on a project and you know your session URL. If the same URL is already saved, its title is updated instead.",
      inputSchema: {
        project: projectRef,
        url: z.string().describe("Session URL, e.g. https://claude.ai/chat/... or https://claude.ai/code/session_..."),
        title: z.string().optional().describe("Short title of what the session is about"),
      },
    },
    async ({ project, url, title }, ctx) => {
      const p = await resolveProject(ctx, project);
      let parsed: URL;
      try {
        parsed = new URL(url.trim());
      } catch {
        throw new UserError("URL invalide.");
      }
      if (parsed.protocol !== "https:") throw new UserError("L'URL doit commencer par https://");
      const label = title?.trim() || "Session Claude";
      const existing = await q<LinkRow[]>(
        ctx.sb.from("project_links").select("*").eq("project_id", p.id).eq("kind", SESSION_KIND).eq("url", parsed.href),
      );
      if (existing.length) {
        await q(ctx.sb.from("project_links").update({ label }).eq("id", existing[0].id).select());
        return { message: `Session déjà enregistrée dans « ${p.name} », titre mis à jour.`, id: existing[0].id };
      }
      const position = await nextPosition(ctx, "project_links", { project_id: p.id });
      const row = await q<LinkRow>(
        ctx.sb
          .from("project_links")
          .insert({ project_id: p.id, kind: SESSION_KIND, label, url: parsed.href, email: "claude", position })
          .select()
          .single(),
      );
      return { message: `Session enregistrée dans l'onglet Claude du projet « ${p.name} ».`, id: row.id };
    },
  );

  defineTool(
    server,
    "ephicasse_list_sessions",
    {
      title: "List Claude sessions",
      description: "List the Claude conversation/session links saved in a project's 'Claude' tab.",
      inputSchema: { project: projectRef },
      annotations: { readOnlyHint: true },
    },
    async ({ project }, ctx) => {
      const p = await resolveProject(ctx, project);
      const rows = await q<LinkRow[]>(
        ctx.sb.from("project_links").select("*").eq("project_id", p.id).eq("kind", SESSION_KIND).order("created_at", { ascending: false }),
      );
      return rows.map((r) => ({ id: r.id, title: r.label, url: r.url, created_at: r.created_at }));
    },
  );
}
