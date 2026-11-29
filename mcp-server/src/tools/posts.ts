import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { q, UserError } from "../context.js";
import { matchOne, resolveProject } from "../helpers.js";
import { defineTool, projectRef } from "../tool.js";

const NETWORKS = ["youtube", "tiktok", "instagram", "facebook", "x", "linkedin", "threads"] as const;

interface PostRow {
  id: string;
  project_id: string;
  file_id: string | null;
  title: string;
  description: string;
  hashtags: string;
  networks: string[];
  scheduled_at: string;
  status: string;
}

export function registerPostTools(server: McpServer): void {
  defineTool(
    server,
    "ephicasse_schedule_post",
    {
      title: "Schedule a social media post",
      description:
        "Schedule a social media publication (usually a video from the project's Files tab) for a date/time. Ephicasse reminds the user at that time and prepares the text for each network; the user publishes it themselves (no automatic posting). Write title/description/hashtags in French unless told otherwise.",
      inputSchema: {
        project: projectRef,
        scheduled_at: z
          .string()
          .describe("ISO 8601 date-time with timezone offset, e.g. 2026-12-05T18:00:00+01:00 (ask the user's timezone if unsure)"),
        networks: z.array(z.enum(NETWORKS)).min(1),
        title: z.string().optional().describe("Title (used for YouTube)"),
        description: z.string().optional(),
        hashtags: z.string().optional().describe("Space-separated hashtags, with or without #"),
        file: z.string().optional().describe("Video file name or id in the project's Files tab"),
      },
    },
    async ({ project, scheduled_at, networks, title, description, hashtags, file }, ctx) => {
      const p = await resolveProject(ctx, project);
      const date = new Date(scheduled_at);
      if (Number.isNaN(date.getTime())) throw new UserError("Date invalide (format ISO attendu, ex. 2026-12-05T18:00:00+01:00).");
      let fileId: string | null = null;
      if (file) {
        const files = await q<{ id: string; name: string }[]>(ctx.sb.from("files").select("id,name").eq("project_id", p.id));
        fileId = matchOne(files, file, (f) => f.name, "fichier").id;
      }
      const row = await q<PostRow>(
        ctx.sb
          .from("scheduled_posts")
          .insert({
            project_id: p.id,
            file_id: fileId,
            title: title ?? "",
            description: description ?? "",
            hashtags: hashtags ?? "",
            networks,
            scheduled_at: date.toISOString(),
            created_by: "claude",
          })
          .select()
          .single(),
      );
      return { message: `Publication programmée le ${date.toISOString()} pour « ${p.name} » (${networks.join(", ")}).`, id: row.id };
    },
  );

  defineTool(
    server,
    "ephicasse_list_scheduled_posts",
    {
      title: "List scheduled posts",
      description: "List scheduled social media posts (optionally for one project), soonest first.",
      inputSchema: {
        project: projectRef.optional(),
        include_published: z.boolean().optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ project, include_published }, ctx) => {
      let query = ctx.sb.from("scheduled_posts").select("*").order("scheduled_at");
      if (project) query = query.eq("project_id", (await resolveProject(ctx, project)).id);
      if (!include_published) query = query.eq("status", "planned");
      const rows = await q<PostRow[]>(query);
      return rows.map((r) => ({
        id: r.id,
        scheduled_at: r.scheduled_at,
        status: r.status,
        title: r.title,
        networks: r.networks,
        project_id: r.project_id,
        file_id: r.file_id,
      }));
    },
  );
}
