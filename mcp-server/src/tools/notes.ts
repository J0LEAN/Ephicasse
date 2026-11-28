import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { q } from "../context.js";
import { resolveProject, resolveTab } from "../helpers.js";
import { defineTool, projectRef } from "../tool.js";
import type { TabRow } from "../types.js";

export function registerNotesTools(server: McpServer): void {
  defineTool(
    server,
    "ephicasse_write_notes",
    {
      title: "Write project notes",
      description:
        "Write into a project's Notes tab (markdown text). mode 'append' (default) adds after the existing notes, 'replace' overwrites them. A 'Notes' tab is created if none exists.",
      inputSchema: {
        project: projectRef,
        content: z.string(),
        mode: z.enum(["append", "replace"]).optional(),
        tab: z.string().optional().describe("Notes tab title or id (default: first notes tab)"),
      },
    },
    async ({ project, content, mode, tab: tabRef }, ctx) => {
      const p = await resolveProject(ctx, project);
      const { tab, created } = await resolveTab(ctx, p.id, "notes", tabRef, true);
      const current = String(tab.config?.content ?? "");
      const next =
        (mode ?? "append") === "replace" || !current.trim() ? content : `${current.replace(/\s+$/, "")}\n\n${content}`;
      const updated = await q<TabRow>(
        ctx.sb
          .from("project_tabs")
          .update({ config: { ...(tab.config ?? {}), content: next } })
          .eq("id", tab.id)
          .select()
          .single(),
      );
      return {
        message: `Notes « ${updated.title} » du projet « ${p.name} » mises à jour (${next.length} caractères).${
          created ? " Un onglet Notes a été créé." : ""
        }`,
        tab_id: updated.id,
      };
    },
  );
}
