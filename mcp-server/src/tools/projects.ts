import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { q, UserError, type Ctx } from "../context.js";
import {
  createTab,
  DEFAULT_LINK_LABELS,
  LINK_KINDS,
  listMetrics,
  listTabs,
  nextPosition,
  normalizeUrl,
  resolveProject,
  type LinkKind,
} from "../helpers.js";
import { defineTool, projectRef } from "../tool.js";
import { SESSION_KIND } from "./sessions.js";
import type { CardRow, ColumnRow, FileRow, LinkRow, ProjectRow, TabKind, WidgetRow } from "../types.js";

const linkInput = z.object({
  kind: z.enum(LINK_KINDS).describe("Link type: website, email (mailbox), facebook, playstore, ..."),
  label: z.string().optional().describe("Display label (defaults to the type's name)"),
  url: z
    .string()
    .optional()
    .describe("URL. For kind=email this is the optional webmail URL (e.g. https://mail.google.com/...)"),
  email: z.string().optional().describe("Email address (required for kind=email)"),
});

type LinkInput = z.infer<typeof linkInput>;

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Couleur hexadécimale attendue, ex. #257de0")
  .describe("Hex color like #257de0");

const TAB_KINDS_NO_VAULT = ["board", "dashboard", "files", "notes"] as const;

function projectSummary(p: ProjectRow) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    icon: p.icon,
    color: p.color,
    archived: p.archived,
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

async function insertLink(ctx: Ctx, projectId: string, input: LinkInput): Promise<LinkRow> {
  const kind = input.kind as LinkKind;
  const email = input.email?.trim() || null;
  const url = input.url ? normalizeUrl(input.url) : "";
  if (kind === "email") {
    if (!email) throw new UserError("Pour un lien de type email, le champ « email » est obligatoire.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError(`Adresse email invalide : ${email}`);
  } else if (!url) {
    throw new UserError(`Le champ « url » est obligatoire pour un lien de type ${kind}.`);
  }
  const position = await nextPosition(ctx, "project_links", { project_id: projectId });
  return q<LinkRow>(
    ctx.sb
      .from("project_links")
      .insert({
        project_id: projectId,
        kind,
        label: input.label?.trim() || DEFAULT_LINK_LABELS[kind],
        url,
        email,
        position,
      })
      .select()
      .single(),
  );
}

export function registerProjectTools(server: McpServer): void {
  defineTool(
    server,
    "ephicasse_list_projects",
    {
      title: "List projects",
      description:
        "List the user's Ephicasse projects (id, name, description, icon, color). Archived projects are hidden unless include_archived is true.",
      inputSchema: {
        include_archived: z.boolean().optional().describe("Also list archived projects"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ include_archived }, ctx) => {
      let query = ctx.sb.from("projects").select("*");
      if (!include_archived) query = query.eq("archived", false);
      const rows = await q<ProjectRow[]>(query.order("position", { ascending: true }));
      return { count: rows.length, projects: rows.map(projectSummary) };
    },
  );

  defineTool(
    server,
    "ephicasse_get_project",
    {
      title: "Get project overview",
      description:
        "Full overview of one project: quick links, tabs, every board with its columns and cards, dashboards with widgets, metrics (latest value and point count), files and notes. Password-vault contents are never returned.",
      inputSchema: { project: projectRef },
      annotations: { readOnlyHint: true },
    },
    async ({ project }, ctx) => {
      const p = await resolveProject(ctx, project);
      const [links, tabs, columns, cards, widgets, metrics, files] = await Promise.all([
        q<LinkRow[]>(ctx.sb.from("project_links").select("*").eq("project_id", p.id).order("position")),
        listTabs(ctx, p.id),
        q<ColumnRow[]>(ctx.sb.from("board_columns").select("*").eq("project_id", p.id).order("position")),
        q<CardRow[]>(ctx.sb.from("board_cards").select("*").eq("project_id", p.id).order("position")),
        q<WidgetRow[]>(ctx.sb.from("dashboard_widgets").select("*").eq("project_id", p.id).order("position")),
        listMetrics(ctx, p.id),
        q<Omit<FileRow, "path" | "project_id">[]>(
          ctx.sb
            .from("files")
            .select("id,name,mime,size,source,description,created_at")
            .eq("project_id", p.id)
            .order("created_at", { ascending: false }),
        ),
      ]);

      const metricStats = await Promise.all(
        metrics.map(async (m) => {
          const [latest, countRes] = await Promise.all([
            q<{ date: string; value: number }[]>(
              ctx.sb
                .from("metric_points")
                .select("date,value")
                .eq("metric_id", m.id)
                .order("date", { ascending: false })
                .limit(1),
            ),
            ctx.sb.from("metric_points").select("id", { count: "exact", head: true }).eq("metric_id", m.id),
          ]);
          return {
            id: m.id,
            name: m.name,
            unit: m.unit,
            format: m.format,
            source: m.source,
            points: countRes.count ?? 0,
            latest: latest[0] ?? null,
          };
        }),
      );
      const metricName = new Map(metrics.map((m) => [m.id, m.name]));

      return {
        project: projectSummary(p),
        links: links
          .filter((l) => l.kind !== SESSION_KIND)
          .map((l) => ({ id: l.id, kind: l.kind, label: l.label, url: l.url, email: l.email })),
        claude_sessions: links
          .filter((l) => l.kind === SESSION_KIND)
          .map((l) => ({ id: l.id, title: l.label, url: l.url, created_at: l.created_at })),
        tabs: tabs.map((t) => ({ id: t.id, kind: t.kind, title: t.title })),
        boards: tabs
          .filter((t) => t.kind === "board")
          .map((t) => ({
            tab_id: t.id,
            title: t.title,
            columns: columns
              .filter((c) => c.tab_id === t.id)
              .map((c) => ({
                id: c.id,
                title: c.title,
                cards: cards
                  .filter((card) => card.column_id === c.id)
                  .map((card) => ({
                    id: card.id,
                    title: card.title,
                    description: card.description,
                    labels: card.labels,
                    due_date: card.due_date,
                    created_by: card.created_by,
                  })),
              })),
          })),
        dashboards: tabs
          .filter((t) => t.kind === "dashboard")
          .map((t) => ({
            tab_id: t.id,
            title: t.title,
            widgets: widgets
              .filter((w) => w.tab_id === t.id)
              .map((w) => ({
                id: w.id,
                kind: w.kind,
                title: w.title,
                width: w.width,
                metrics: w.metric_ids.map((id) => metricName.get(id) ?? id),
                config: w.config,
              })),
          })),
        metrics: metricStats,
        files,
        notes: tabs
          .filter((t) => t.kind === "notes")
          .map((t) => ({ tab_id: t.id, title: t.title, content: String(t.config?.content ?? "") })),
        vault: tabs.some((t) => t.kind === "vault")
          ? "Ce projet a un coffre-fort chiffré côté navigateur : son contenu n'est pas accessible à Claude."
          : undefined,
      };
    },
  );

  defineTool(
    server,
    "ephicasse_create_project",
    {
      title: "Create project",
      description:
        "Create a new project tile. Optionally add quick links (website, mailbox, social pages, store pages) and tabs. By default it gets a board ('Tableau', columns À faire / En cours / Terminé), a 'Dashboard' and a 'Fichiers' tab.",
      inputSchema: {
        name: z.string().min(1).describe("Project name"),
        description: z.string().optional(),
        icon: z.string().max(16).optional().describe("A single emoji, e.g. 🚀"),
        color: hexColor.optional(),
        links: z.array(linkInput).optional().describe("Quick links to add"),
        tabs: z
          .array(z.enum(TAB_KINDS_NO_VAULT))
          .optional()
          .describe("Tabs to create, in order (default: ['board', 'dashboard', 'files'], like the app). The vault tab can only be created by the user in the app."),
      },
    },
    async ({ name, description, icon, color, links, tabs }, ctx) => {
      const position = await nextPosition(ctx, "projects", {});
      const row: Record<string, unknown> = { name: name.trim(), position };
      if (description !== undefined) row.description = description;
      if (icon) row.icon = icon;
      if (color) row.color = color;
      const p = await q<ProjectRow>(ctx.sb.from("projects").insert(row).select().single());

      const createdLinks: LinkRow[] = [];
      for (const l of links ?? []) createdLinks.push(await insertLink(ctx, p.id, l));

      const tabKinds: TabKind[] = tabs ?? ["board", "dashboard", "files"];
      const createdTabs = [];
      const seen = new Set<string>();
      for (const kind of tabKinds) {
        if (kind === "files" && seen.has(kind)) continue; // un seul onglet Fichiers par projet
        seen.add(kind);
        const { tab } = await createTab(ctx, p.id, kind);
        createdTabs.push({ id: tab.id, kind: tab.kind, title: tab.title });
      }
      return {
        message: `Projet « ${p.name} » créé.`,
        project: projectSummary(p),
        links: createdLinks.map((l) => ({ id: l.id, kind: l.kind, label: l.label, url: l.url, email: l.email })),
        tabs: createdTabs,
      };
    },
  );

  defineTool(
    server,
    "ephicasse_update_project",
    {
      title: "Update project",
      description: "Rename a project or change its description, emoji icon, color, or archived state.",
      inputSchema: {
        project: projectRef,
        name: z.string().min(1).optional(),
        description: z.string().optional(),
        icon: z.string().max(16).optional(),
        color: hexColor.optional(),
        archived: z.boolean().optional(),
      },
    },
    async ({ project, ...patch }, ctx) => {
      const p = await resolveProject(ctx, project);
      const update = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      if (!Object.keys(update).length) throw new UserError("Aucune modification fournie.");
      const updated = await q<ProjectRow>(
        ctx.sb.from("projects").update(update).eq("id", p.id).select().single(),
      );
      return { message: `Projet « ${updated.name} » mis à jour.`, project: projectSummary(updated) };
    },
  );

  defineTool(
    server,
    "ephicasse_add_link",
    {
      title: "Add quick link",
      description:
        "Add a quick-access link tile to a project's overview: website, email (opens the project's mailbox; set `email`, and optionally `url` to a webmail URL), facebook, instagram, x, linkedin, youtube, tiktok, playstore, appstore, github, discord, drive or other.",
      inputSchema: { project: projectRef, ...linkInput.shape },
    },
    async ({ project, ...link }, ctx) => {
      const p = await resolveProject(ctx, project);
      const l = await insertLink(ctx, p.id, link);
      return {
        message: `Lien « ${l.label} » ajouté au projet « ${p.name} ».`,
        link: { id: l.id, kind: l.kind, label: l.label, url: l.url, email: l.email },
      };
    },
  );

  defineTool(
    server,
    "ephicasse_remove_link",
    {
      title: "Remove quick link",
      description: "Delete a quick link by its id (ids are listed by ephicasse_get_project).",
      inputSchema: { link_id: z.string().uuid() },
      annotations: { destructiveHint: true },
    },
    async ({ link_id }, ctx) => {
      const rows = await q<LinkRow[]>(ctx.sb.from("project_links").delete().eq("id", link_id).select());
      if (!rows.length) throw new UserError(`Aucun lien avec l'id ${link_id}.`);
      return { message: `Lien « ${rows[0].label} » supprimé.` };
    },
  );

  defineTool(
    server,
    "ephicasse_add_tab",
    {
      title: "Add tab",
      description:
        "Open a new tab in a project: board (Trello-like cards, created with columns À faire / En cours / Terminé), dashboard (charts and KPIs), files (images, videos, artifacts — one per project), notes (free text) or vault (password manager — one per project; Claude can create the tab but can never read or write its encrypted contents).",
      inputSchema: {
        project: projectRef,
        kind: z.enum(["board", "dashboard", "files", "notes", "vault"]),
        title: z.string().optional().describe("Tab title (defaults: Tableau, Dashboard, Fichiers, Notes, Coffre-fort)"),
      },
    },
    async ({ project, kind, title }, ctx) => {
      const p = await resolveProject(ctx, project);
      const { tab, columns } = await createTab(ctx, p.id, kind, title);
      return {
        message: `Onglet « ${tab.title} » ajouté au projet « ${p.name} ».`,
        tab: { id: tab.id, kind: tab.kind, title: tab.title },
        columns: columns.length ? columns.map((c) => ({ id: c.id, title: c.title })) : undefined,
      };
    },
  );
}
