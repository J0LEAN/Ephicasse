// Ephicasse — connecteur Claude (Supabase Edge Function « ephicasse-mcp »).
// FICHIER GÉNÉRÉ par mcp-server/scripts/build-remote.mjs — ne pas modifier à la main.
// À coller tel quel dans Supabase → Edge Functions → Deploy a new function → Via Editor.
// src/remote.ts
import { createClient as createClient2 } from "npm:@supabase/supabase-js@2.119.2";
import { WebStandardStreamableHTTPServerTransport } from "npm:@modelcontextprotocol/sdk@1.32.2/server/webStandardStreamableHttp.js";

// src/context.ts
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
var UserError = class extends Error {
};
var BUCKET = "project-files";
var MAX_FILE_BYTES = 50 * 1024 * 1024;
var ctxPromise = null;
function readEnv() {
  const url = process.env.EPHICASSE_SUPABASE_URL?.trim();
  const anonKey = process.env.EPHICASSE_SUPABASE_ANON_KEY?.trim();
  const email = process.env.EPHICASSE_EMAIL?.trim();
  const password = process.env.EPHICASSE_PASSWORD;
  const missing = [
    !url && "EPHICASSE_SUPABASE_URL",
    !anonKey && "EPHICASSE_SUPABASE_ANON_KEY",
    !email && "EPHICASSE_EMAIL",
    !password && "EPHICASSE_PASSWORD"
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new UserError(
      `Configuration manquante : ${missing.join(", ")}. Ajoute ces variables d'environnement dans la configuration MCP de Claude (voir mcp-server/README.md, section \xAB Connecter Claude \xBB).`
    );
  }
  return { url, anonKey, email, password };
}
async function connect() {
  const env = readEnv();
  const sb = createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
  });
  const { data, error } = await sb.auth.signInWithPassword({
    email: env.email,
    password: env.password
  });
  if (error || !data.user) {
    throw new UserError(
      `Connexion \xE0 Ephicasse (Supabase) impossible : ${error?.message ?? "utilisateur introuvable"}. V\xE9rifie EPHICASSE_SUPABASE_URL, EPHICASSE_SUPABASE_ANON_KEY, EPHICASSE_EMAIL et EPHICASSE_PASSWORD.`
    );
  }
  console.error(`[ephicasse-mcp] connect\xE9 en tant que l'utilisateur ${data.user.id}`);
  return { sb, userId: data.user.id };
}
function startConnect() {
  ctxPromise = connect().catch((err) => {
    ctxPromise = null;
    throw err;
  });
  return ctxPromise;
}
async function getCtx() {
  if (!ctxPromise) return startConnect();
  const ctx = await ctxPromise;
  const { data, error } = await ctx.sb.auth.getSession();
  if (error || !data.session) return startConnect();
  return ctx;
}
async function q(query) {
  const { data, error } = await query;
  if (error) {
    const extra = [error.details, error.hint].filter(Boolean).join(" \u2014 ");
    throw new UserError(`Erreur Supabase : ${error.message}${extra ? ` (${extra})` : ""}`);
  }
  return data;
}

// src/server.ts
import { McpServer } from "npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js";

// src/tools/board.ts
import { z as z2 } from "npm:zod@4.6.7";

// src/helpers.ts
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var isUuid = (s) => UUID_RE.test(s.trim());
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isValidDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = /* @__PURE__ */ new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function norm(s) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}
function matchOne(items, ref, getName, kindLabel) {
  const trimmed = ref.trim();
  const byId = items.find((i) => i.id === trimmed);
  if (byId) return byId;
  const r = norm(trimmed);
  const describe = (list) => list.map((i) => `\xAB ${getName(i)} \xBB (id ${i.id})`).join(", ");
  for (const test of [
    (n) => n === r,
    (n) => n.startsWith(r),
    (n) => n.includes(r)
  ]) {
    const found = items.filter((i) => test(norm(getName(i))));
    if (found.length === 1) return found[0];
    if (found.length > 1) {
      throw new UserError(
        `Plusieurs ${kindLabel}s correspondent \xE0 \xAB ${ref} \xBB : ${describe(found)}. Pr\xE9cise l'id.`
      );
    }
  }
  throw new UserError(
    items.length ? `Aucun ${kindLabel} ne correspond \xE0 \xAB ${ref} \xBB. Disponibles : ${describe(items)}.` : `Aucun ${kindLabel} ne correspond \xE0 \xAB ${ref} \xBB (il n'y en a aucun pour l'instant).`
  );
}
async function resolveProject(ctx, ref) {
  if (isUuid(ref)) {
    const rows = await q(ctx.sb.from("projects").select("*").eq("id", ref.trim()));
    if (rows.length) return rows[0];
  }
  const all = await q(
    ctx.sb.from("projects").select("*").order("position", { ascending: true })
  );
  return matchOne(all, ref, (p) => p.name, "projet");
}
async function nextPosition(ctx, table, filter) {
  let query = ctx.sb.from(table).select("position");
  for (const [k, v] of Object.entries(filter)) query = query.eq(k, v);
  const rows = await q(
    query.order("position", { ascending: false }).limit(1)
  );
  return rows.length ? Number(rows[0].position) + 1 : 0;
}
var DEFAULT_TAB_TITLES = {
  board: "Tableau",
  dashboard: "Dashboard",
  files: "Fichiers",
  notes: "Notes"
};
var DEFAULT_BOARD_COLUMNS = ["\xC0 faire", "En cours", "Termin\xE9"];
async function listTabs(ctx, projectId, kind) {
  let query = ctx.sb.from("project_tabs").select("*").eq("project_id", projectId);
  if (kind) query = query.eq("kind", kind);
  return q(query.order("position", { ascending: true }));
}
async function createTab(ctx, projectId, kind, title) {
  if (kind === "files") {
    const existing = await listTabs(ctx, projectId, kind);
    if (existing.length) {
      throw new UserError(
        `Ce projet a d\xE9j\xE0 un onglet \xAB ${existing[0].title} \xBB de type ${kind} (un seul autoris\xE9 par projet).`
      );
    }
  }
  const position = await nextPosition(ctx, "project_tabs", { project_id: projectId });
  const config = kind === "notes" ? { content: "" } : {};
  const tab = await q(
    ctx.sb.from("project_tabs").insert({
      project_id: projectId,
      kind,
      title: title?.trim() || DEFAULT_TAB_TITLES[kind],
      position,
      config
    }).select().single()
  );
  let columns = [];
  if (kind === "board") {
    columns = await q(
      ctx.sb.from("board_columns").insert(
        DEFAULT_BOARD_COLUMNS.map((t, i) => ({
          project_id: projectId,
          tab_id: tab.id,
          title: t,
          position: i
        }))
      ).select()
    );
    columns.sort((a, b) => a.position - b.position);
  }
  return { tab, columns };
}
async function resolveTab(ctx, projectId, kind, ref, createIfMissing) {
  const tabs = await listTabs(ctx, projectId, kind);
  if (ref && ref.trim()) {
    return { tab: matchOne(tabs, ref, (t) => t.title, `onglet ${kind}`), created: false };
  }
  if (tabs.length) return { tab: tabs[0], created: false };
  if (!createIfMissing) {
    throw new UserError(`Ce projet n'a aucun onglet de type ${kind}.`);
  }
  const { tab } = await createTab(ctx, projectId, kind);
  return { tab, created: true };
}
async function listColumns(ctx, tabId) {
  return q(
    ctx.sb.from("board_columns").select("*").eq("tab_id", tabId).order("position", { ascending: true })
  );
}
async function resolveColumn(ctx, tabId, ref) {
  const cols = await listColumns(ctx, tabId);
  if (ref && ref.trim()) return matchOne(cols, ref, (c) => c.title, "colonne");
  if (!cols.length) {
    const tab = await q(ctx.sb.from("project_tabs").select("*").eq("id", tabId).single());
    const created = await q(
      ctx.sb.from("board_columns").insert(
        DEFAULT_BOARD_COLUMNS.map((t, i) => ({
          project_id: tab.project_id,
          tab_id: tabId,
          title: t,
          position: i
        }))
      ).select()
    );
    created.sort((a, b) => a.position - b.position);
    return created[0];
  }
  return cols[0];
}
async function listMetrics(ctx, projectId) {
  return q(
    ctx.sb.from("metrics").select("*").eq("project_id", projectId).order("created_at", { ascending: true })
  );
}
function findExactByName(items, name, getName) {
  const r = norm(name);
  return items.find((i) => norm(getName(i)) === r);
}
function normalizeUrl(url) {
  const u = url.trim();
  if (!u) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return `https://${u}`;
}
var LINK_KINDS = [
  "website",
  "email",
  "facebook",
  "instagram",
  "x",
  "linkedin",
  "youtube",
  "tiktok",
  "playstore",
  "appstore",
  "github",
  "discord",
  "drive",
  "other"
];
var DEFAULT_LINK_LABELS = {
  website: "Site web",
  email: "Bo\xEEte mail",
  facebook: "Facebook",
  instagram: "Instagram",
  x: "X (Twitter)",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  tiktok: "TikTok",
  playstore: "Play Store",
  appstore: "App Store",
  github: "GitHub",
  discord: "Discord",
  drive: "Drive",
  other: "Lien"
};
var MIME_BY_EXT = {
  html: "text/html",
  htm: "text/html",
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  ts: "text/plain",
  tsx: "text/plain",
  jsx: "text/plain",
  json: "application/json",
  md: "text/markdown",
  markdown: "text/markdown",
  txt: "text/plain",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  xml: "application/xml",
  yaml: "text/yaml",
  yml: "text/yaml",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  bmp: "image/bmp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  pdf: "application/pdf",
  zip: "application/zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
};
function mimeFromName(name) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}
function isTextMime(mime, name) {
  if (mime.startsWith("text/")) return true;
  if ([
    "application/json",
    "application/xml",
    "image/svg+xml",
    "application/javascript",
    "application/x-javascript",
    "application/x-yaml"
  ].includes(mime)) {
    return true;
  }
  return /\.(md|markdown|txt|csv|tsv|json|xml|svg|html?|css|m?js|tsx?|jsx|ya?ml)$/i.test(name);
}
function sanitizeFileName(name) {
  const cleaned = name.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/_+/g, "_").replace(/^[._]+/, "").slice(-100);
  return cleaned || "fichier";
}
function formatBytes(n) {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
}

// src/tool.ts
import { z } from "npm:zod@4.6.7";
function okResult(data) {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return { content: [{ type: "text", text }] };
}
function errorResult(err) {
  let message;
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
var providers = /* @__PURE__ */ new WeakMap();
function bindCtx(server, provider) {
  providers.set(server, provider);
}
function defineTool(server, name, config, handler) {
  const callback = async (args) => {
    try {
      const ctx = await (providers.get(server) ?? getCtx)();
      return okResult(await handler(args, ctx));
    } catch (err) {
      return errorResult(err);
    }
  };
  server.registerTool(
    name,
    {
      title: config.title,
      description: config.description,
      inputSchema: config.inputSchema,
      annotations: { title: config.title, ...config.annotations }
    },
    callback
  );
}
var projectRef = z.string().min(1).describe("Project id (uuid) or project name (case-insensitive; a unique prefix also works).");
var dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format attendu : YYYY-MM-DD").describe("Date as YYYY-MM-DD");

// src/tools/board.ts
function cardOut(c, columnTitle) {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    labels: c.labels,
    due_date: c.due_date,
    column_id: c.column_id,
    column: columnTitle,
    tab_id: c.tab_id,
    created_by: c.created_by
  };
}
function checkDate(d) {
  if (d && !isValidDate(d)) throw new UserError(`Date invalide : ${d} (format attendu YYYY-MM-DD).`);
}
async function getCard(sb, id) {
  const rows = await q(sb.from("board_cards").select("*").eq("id", id));
  if (!rows.length) throw new UserError(`Aucune carte avec l'id ${id}.`);
  return rows[0];
}
function registerBoardTools(server) {
  defineTool(
    server,
    "ephicasse_create_card",
    {
      title: "Create board card",
      description: "Create a Trello-like card on a project's board. Defaults to the first board tab and its first column ('\xC0 faire'). If the project has no board yet, one is created with columns \xC0 faire / En cours / Termin\xE9. The card is marked as created by Claude.",
      inputSchema: {
        project: projectRef,
        title: z2.string().min(1),
        description: z2.string().optional().describe("Card details (plain text / markdown)"),
        labels: z2.array(z2.string().min(1)).optional().describe("Short tags, e.g. ['urgent', 'design']"),
        due_date: dateString.optional(),
        column: z2.string().optional().describe("Column title or id (default: first column)"),
        board: z2.string().optional().describe("Board tab title or id (default: first board)")
      }
    },
    async ({ project, title, description, labels, due_date, column, board }, ctx) => {
      checkDate(due_date);
      const p = await resolveProject(ctx, project);
      const { tab, created } = await resolveTab(ctx, p.id, "board", board, true);
      const col = await resolveColumn(ctx, tab.id, column);
      const position = await nextPosition(ctx, "board_cards", { column_id: col.id });
      const card = await q(
        ctx.sb.from("board_cards").insert({
          project_id: p.id,
          tab_id: tab.id,
          column_id: col.id,
          title: title.trim(),
          description: description ?? "",
          labels: labels ?? [],
          due_date: due_date ?? null,
          position,
          created_by: "claude"
        }).select().single()
      );
      return {
        message: `Carte \xAB ${card.title} \xBB ajout\xE9e dans \xAB ${col.title} \xBB (${tab.title}) du projet \xAB ${p.name} \xBB.${created ? " Un onglet Tableau a \xE9t\xE9 cr\xE9\xE9." : ""}`,
        card: cardOut(card, col.title)
      };
    }
  );
  defineTool(
    server,
    "ephicasse_update_card",
    {
      title: "Update board card",
      description: "Edit a card's title, description, labels or due date (pass due_date: null to clear it).",
      inputSchema: {
        card_id: z2.string().uuid(),
        title: z2.string().min(1).optional(),
        description: z2.string().optional(),
        labels: z2.array(z2.string().min(1)).optional(),
        due_date: dateString.nullable().optional()
      }
    },
    async ({ card_id, ...patch }, ctx) => {
      checkDate(patch.due_date);
      const update = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== void 0));
      if (!Object.keys(update).length) throw new UserError("Aucune modification fournie.");
      await getCard(ctx.sb, card_id);
      const card = await q(
        ctx.sb.from("board_cards").update(update).eq("id", card_id).select().single()
      );
      return { message: `Carte \xAB ${card.title} \xBB mise \xE0 jour.`, card: cardOut(card) };
    }
  );
  defineTool(
    server,
    "ephicasse_move_card",
    {
      title: "Move board card",
      description: "Move a card to another column of the same board (e.g. to 'En cours' or 'Termin\xE9'), optionally at a 0-based index within that column (default: bottom).",
      inputSchema: {
        card_id: z2.string().uuid(),
        column: z2.string().min(1).describe("Target column title or id"),
        position: z2.number().int().min(0).optional().describe("0-based index in the target column")
      }
    },
    async ({ card_id, column, position }, ctx) => {
      const card = await getCard(ctx.sb, card_id);
      const cols = await listColumns(ctx, card.tab_id);
      const target = matchOne(cols, column, (c) => c.title, "colonne");
      const siblings = (await q(
        ctx.sb.from("board_cards").select("*").eq("column_id", target.id).order("position", { ascending: true })
      )).filter((c) => c.id !== card.id);
      let newPos;
      const idx = position === void 0 ? siblings.length : Math.min(position, siblings.length);
      if (!siblings.length) newPos = 0;
      else if (idx === 0) newPos = Number(siblings[0].position) - 1;
      else if (idx >= siblings.length) newPos = Number(siblings[siblings.length - 1].position) + 1;
      else newPos = (Number(siblings[idx - 1].position) + Number(siblings[idx].position)) / 2;
      const moved = await q(
        ctx.sb.from("board_cards").update({ column_id: target.id, position: newPos }).eq("id", card.id).select().single()
      );
      return { message: `Carte \xAB ${moved.title} \xBB d\xE9plac\xE9e dans \xAB ${target.title} \xBB.`, card: cardOut(moved, target.title) };
    }
  );
  defineTool(
    server,
    "ephicasse_delete_card",
    {
      title: "Delete board card",
      description: "Permanently delete a card by id.",
      inputSchema: { card_id: z2.string().uuid() },
      annotations: { destructiveHint: true }
    },
    async ({ card_id }, ctx) => {
      const rows = await q(ctx.sb.from("board_cards").delete().eq("id", card_id).select());
      if (!rows.length) throw new UserError(`Aucune carte avec l'id ${card_id}.`);
      return { message: `Carte \xAB ${rows[0].title} \xBB supprim\xE9e.` };
    }
  );
}

// src/tools/dashboard.ts
import { z as z3 } from "npm:zod@4.6.7";
var metricFormat = z3.enum(["number", "currency", "percent"]).describe("number (counts like visitors), currency (revenue, uses `unit` e.g. \u20AC), percent");
function metricOut(m) {
  return { id: m.id, name: m.name, unit: m.unit, format: m.format, source: m.source };
}
async function createMetric(ctx, projectId, input) {
  const existing = findExactByName(await listMetrics(ctx, projectId), input.name, (m) => m.name);
  if (existing) return { metric: existing, created: false };
  const metric = await q(
    ctx.sb.from("metrics").insert({
      project_id: projectId,
      name: input.name.trim(),
      unit: input.unit ?? "",
      format: input.format ?? "number",
      source: input.source?.trim() || "claude"
    }).select().single()
  );
  return { metric, created: true };
}
function registerDashboardTools(server) {
  defineTool(
    server,
    "ephicasse_create_metric",
    {
      title: "Create metric",
      description: "Create a named data series in a project (e.g. 'Visiteurs du site', 'Revenus pub Play Store'). Dashboard widgets display metrics. Returns the existing metric if one with the same name already exists.",
      inputSchema: {
        project: projectRef,
        name: z3.string().min(1),
        unit: z3.string().optional().describe("Unit shown next to values, e.g. \u20AC, visites, %"),
        format: metricFormat.optional(),
        source: z3.string().optional().describe("Where the data comes from, e.g. 'Google Analytics', 'AdMob', 'manual'")
      }
    },
    async ({ project, name, unit, format, source }, ctx) => {
      const p = await resolveProject(ctx, project);
      const { metric, created } = await createMetric(ctx, p.id, { name, unit, format, source });
      return {
        message: created ? `M\xE9trique \xAB ${metric.name} \xBB cr\xE9\xE9e dans \xAB ${p.name} \xBB.` : `La m\xE9trique \xAB ${metric.name} \xBB existe d\xE9j\xE0 dans \xAB ${p.name} \xBB.`,
        metric: metricOut(metric)
      };
    }
  );
  defineTool(
    server,
    "ephicasse_add_metric_points",
    {
      title: "Add metric data points",
      description: "Add or overwrite dated values of a metric (one value per day; an existing date is replaced). The metric is created if it does not exist yet (using unit/format if given). Use this to feed dashboards, e.g. daily site visitors or ad revenue.",
      inputSchema: {
        project: projectRef,
        metric: z3.string().min(1).describe("Metric name or id"),
        points: z3.array(z3.object({ date: dateString, value: z3.number().finite() })).min(1).max(5e3),
        unit: z3.string().optional().describe("Only used if the metric must be created"),
        format: metricFormat.optional().describe("Only used if the metric must be created"),
        source: z3.string().optional().describe("Only used if the metric must be created")
      }
    },
    async ({ project, metric, points, unit, format, source }, ctx) => {
      const p = await resolveProject(ctx, project);
      const metrics = await listMetrics(ctx, p.id);
      let m = metrics.find((x) => x.id === metric.trim()) ?? findExactByName(metrics, metric, (x) => x.name);
      let created = false;
      if (!m) {
        ({ metric: m, created } = await createMetric(ctx, p.id, { name: metric, unit, format, source }));
      }
      const bad = points.find((pt) => !isValidDate(pt.date));
      if (bad) throw new UserError(`Date invalide : ${bad.date}`);
      const byDate = /* @__PURE__ */ new Map();
      for (const pt of points) byDate.set(pt.date, pt.value);
      const metricId = m.id;
      const rows = [...byDate].map(([date, value]) => ({ metric_id: metricId, date, value }));
      await q(ctx.sb.from("metric_points").upsert(rows, { onConflict: "metric_id,date" }).select("id"));
      const dates = [...byDate.keys()].sort();
      return {
        message: `${rows.length} valeur(s) enregistr\xE9e(s) pour \xAB ${m.name} \xBB (${dates[0]} \u2192 ${dates[dates.length - 1]}).${created ? " La m\xE9trique a \xE9t\xE9 cr\xE9\xE9e." : ""}`,
        metric: metricOut(m)
      };
    }
  );
  defineTool(
    server,
    "ephicasse_add_dashboard_widget",
    {
      title: "Add dashboard widget",
      description: "Add a widget to a project's dashboard tab (a 'Dashboard' tab is created if none exists). Kinds: kpi (big number of one metric; config.aggregation 'last'|'sum'|'avg'), line (one or more metrics over time), bar (one metric grouped by config.bucket 'day'|'week'|'month'), table (raw values of metrics), note (free text in `text`). Width is in grid columns, 1-4.",
      inputSchema: {
        project: projectRef,
        kind: z3.enum(["kpi", "line", "bar", "table", "note"]),
        title: z3.string().min(1),
        metrics: z3.array(z3.string().min(1)).optional().describe("Metric names or ids (required except for note)"),
        text: z3.string().optional().describe("Text for a note widget (stored as config.text)"),
        width: z3.number().int().min(1).max(4).optional(),
        config: z3.record(z3.string(), z3.unknown()).optional().describe("Extra widget settings, see description"),
        dashboard: z3.string().optional().describe("Dashboard tab title or id (default: first dashboard)")
      }
    },
    async ({ project, kind, title, metrics, text, width, config, dashboard }, ctx) => {
      const p = await resolveProject(ctx, project);
      const all = await listMetrics(ctx, p.id);
      const metricRows = (metrics ?? []).map((ref) => matchOne(all, ref, (m) => m.name, "m\xE9trique"));
      if (kind !== "note" && !metricRows.length) {
        throw new UserError(
          "Ce type de widget a besoin d'au moins une m\xE9trique (param\xE8tre \xAB metrics \xBB). Cr\xE9e-la d'abord avec ephicasse_create_metric ou ephicasse_add_metric_points."
        );
      }
      if ((kind === "kpi" || kind === "bar") && metricRows.length > 1) {
        throw new UserError(`Un widget ${kind} affiche une seule m\xE9trique.`);
      }
      const finalConfig = { ...config ?? {} };
      if (kind === "kpi" && finalConfig.aggregation === void 0) finalConfig.aggregation = "last";
      if (kind === "bar" && finalConfig.bucket === void 0) finalConfig.bucket = "day";
      if (kind === "note") {
        if (text !== void 0) finalConfig.text = text;
        if (typeof finalConfig.text !== "string") finalConfig.text = "";
      }
      const { tab, created } = await resolveTab(ctx, p.id, "dashboard", dashboard, true);
      const position = await nextPosition(ctx, "dashboard_widgets", { tab_id: tab.id });
      const widget = await q(
        ctx.sb.from("dashboard_widgets").insert({
          project_id: p.id,
          tab_id: tab.id,
          kind,
          title: title.trim(),
          metric_ids: metricRows.map((m) => m.id),
          config: finalConfig,
          position,
          width: width ?? (kind === "line" || kind === "bar" || kind === "table" ? 2 : 1)
        }).select().single()
      );
      return {
        message: `Widget \xAB ${widget.title} \xBB ajout\xE9 au dashboard \xAB ${tab.title} \xBB de \xAB ${p.name} \xBB.${created ? " Un onglet Dashboard a \xE9t\xE9 cr\xE9\xE9." : ""}`,
        widget: {
          id: widget.id,
          kind: widget.kind,
          title: widget.title,
          width: widget.width,
          metrics: metricRows.map((m) => m.name),
          config: widget.config,
          tab_id: tab.id
        }
      };
    }
  );
}

// src/tools/files.ts
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { z as z4 } from "npm:zod@4.6.7";
var MAX_TEXT_CHARS = 1e5;
function fileOut(f) {
  return {
    id: f.id,
    name: f.name,
    mime: f.mime,
    size: f.size,
    size_human: formatBytes(Number(f.size)),
    source: f.source,
    description: f.description,
    created_at: f.created_at
  };
}
async function storeFile(ctx, project, name, data, mime, description) {
  const cleanName = name.trim();
  if (!cleanName) throw new UserError("Le nom du fichier est vide.");
  if (data.byteLength > MAX_FILE_BYTES) {
    throw new UserError(
      `Fichier trop volumineux (${formatBytes(data.byteLength)}). Limite : ${formatBytes(MAX_FILE_BYTES)} par fichier.`
    );
  }
  const id = randomUUID();
  const contentType = mime?.trim() || mimeFromName(cleanName);
  const path = `${ctx.userId}/${project.id}/${id}-${sanitizeFileName(cleanName)}`;
  const { error: upErr } = await ctx.sb.storage.from(BUCKET).upload(path, data, { contentType, upsert: false, cacheControl: "3600" });
  if (upErr) throw new UserError(`Envoi du fichier impossible : ${upErr.message}`);
  try {
    return await q(
      ctx.sb.from("files").insert({
        id,
        project_id: project.id,
        name: cleanName,
        path,
        mime: contentType,
        size: data.byteLength,
        source: "claude",
        description: description ?? ""
      }).select().single()
    );
  } catch (err) {
    await ctx.sb.storage.from(BUCKET).remove([path]);
    throw err;
  }
}
function registerFileTools(server, opts = {}) {
  defineTool(
    server,
    "ephicasse_save_file",
    {
      title: "Save file / artifact",
      description: "Save content as a file in a project's Files tab (shown with a 'Claude' badge). Use it for artifacts you create: HTML pages, SVG, markdown, CSV, JSON, or binary files (images, video) sent as base64. Mime type is inferred from the extension when omitted. Max 50 MB.",
      inputSchema: {
        project: projectRef,
        filename: z4.string().min(1).describe("File name with extension, e.g. landing-page.html, logo.svg"),
        content: z4.string().describe("File content: plain text (encoding utf8) or base64 data (encoding base64)"),
        encoding: z4.enum(["utf8", "base64"]).optional().describe("Default utf8"),
        mime: z4.string().optional(),
        description: z4.string().optional().describe("Short description shown in the app")
      }
    },
    async ({ project, filename, content, encoding, mime, description }, ctx) => {
      const p = await resolveProject(ctx, project);
      let data;
      if ((encoding ?? "utf8") === "base64") {
        const b64 = content.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
        if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(b64)) throw new UserError("Contenu base64 invalide.");
        data = Buffer.from(b64, "base64");
      } else {
        data = Buffer.from(content, "utf8");
      }
      const f = await storeFile(ctx, p, filename, data, mime, description);
      return { message: `Fichier \xAB ${f.name} \xBB enregistr\xE9 dans \xAB ${p.name} \xBB (${formatBytes(data.byteLength)}).`, file: fileOut(f) };
    }
  );
  defineTool(
    server,
    "ephicasse_prepare_upload",
    {
      title: "Send a big file (video, image\u2026) to a project",
      description: "Use this to send any binary or large file you created (video, image, PDF, zip\u2026) to a project, instead of ephicasse_save_file. Returns a one-time upload URL and a ready-to-run curl command: run it from your shell, in the directory holding the file. The user's Ephicasse desktop app then downloads it into Documents/Ephicasse/<project>/Claude/ on their PC. Max 50 MB per file (re-encode bigger videos, e.g. ffmpeg -crf 28). The URL expires after 2 hours.",
      inputSchema: {
        project: projectRef,
        filename: z4.string().min(1).describe("File name with extension, e.g. episode-3.mp4"),
        description: z4.string().optional(),
        mime: z4.string().optional(),
        size: z4.number().int().nonnegative().optional().describe("File size in bytes, if known")
      }
    },
    async ({ project, filename, description, mime, size }, ctx) => {
      if (size !== void 0 && size > MAX_FILE_BYTES) {
        throw new UserError(`Fichier trop volumineux (${formatBytes(size)}). Limite : ${formatBytes(MAX_FILE_BYTES)} \u2014 r\xE9-encode-le plus l\xE9ger.`);
      }
      const p = await resolveProject(ctx, project);
      const name = basename(filename.trim());
      const id = randomUUID();
      const contentType = mime?.trim() || mimeFromName(name);
      const path = `${ctx.userId}/${p.id}/${id}-${sanitizeFileName(name)}`;
      const { data, error } = await ctx.sb.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error || !data) throw new UserError(`Pr\xE9paration de l'envoi impossible : ${error?.message ?? "inconnue"}`);
      await q(
        ctx.sb.from("files").insert({ id, project_id: p.id, name, path, mime: contentType, size: size ?? 0, source: "claude", description: description ?? "" }).select().single()
      );
      const curl = `curl -sS --fail -X PUT -H 'Content-Type: ${contentType}' --data-binary @'${name.replace(/'/g, "'\\''")}' '${data.signedUrl}'`;
      return {
        message: `Envoi pr\xEAt pour \xAB ${name} \xBB dans \xAB ${p.name} \xBB. Lance la commande curl (depuis le dossier du fichier, ou remplace le chemin apr\xE8s @). Le fichier appara\xEEtra ensuite dans le dossier Claude du projet sur le PC d\xE8s que l'app Ephicasse est ouverte.`,
        upload_url: data.signedUrl,
        method: "PUT",
        headers: { "Content-Type": contentType },
        curl
      };
    }
  );
  if (opts.localFiles !== false) {
    defineTool(
      server,
      "ephicasse_upload_local_file",
      {
        title: "Upload local file",
        description: "Upload a file from this computer's disk (absolute path, or starting with ~) into a project's Files tab. Useful for images, videos or documents generated locally. Max 50 MB.",
        inputSchema: {
          project: projectRef,
          path: z4.string().min(1).describe("Local file path"),
          name: z4.string().optional().describe("Name to show in Ephicasse (default: the file's name)"),
          description: z4.string().optional(),
          mime: z4.string().optional()
        }
      },
      async ({ project, path, name, description, mime }, ctx) => {
        const full = resolve(path.startsWith("~") ? path.replace(/^~/, homedir()) : path);
        let info;
        try {
          info = await stat(full);
        } catch {
          throw new UserError(`Fichier introuvable : ${full}`);
        }
        if (!info.isFile()) throw new UserError(`Ce n'est pas un fichier : ${full}`);
        if (info.size > MAX_FILE_BYTES) {
          throw new UserError(`Fichier trop volumineux (${formatBytes(info.size)}). Limite : ${formatBytes(MAX_FILE_BYTES)}.`);
        }
        const p = await resolveProject(ctx, project);
        const data = await readFile(full);
        const f = await storeFile(ctx, p, name?.trim() || basename(full), data, mime, description);
        return { message: `Fichier \xAB ${f.name} \xBB envoy\xE9 dans \xAB ${p.name} \xBB (${formatBytes(data.byteLength)}).`, file: fileOut(f) };
      }
    );
  }
  defineTool(
    server,
    "ephicasse_list_files",
    {
      title: "List project files",
      description: "List the files of a project (images, videos, documents, artifacts), newest first.",
      inputSchema: { project: projectRef },
      annotations: { readOnlyHint: true }
    },
    async ({ project }, ctx) => {
      const p = await resolveProject(ctx, project);
      const rows = await q(
        ctx.sb.from("files").select("*").eq("project_id", p.id).order("created_at", { ascending: false })
      );
      const total = rows.reduce((s, f) => s + Number(f.size), 0);
      return { project: p.name, count: rows.length, total_size: formatBytes(total), files: rows.map(fileOut) };
    }
  );
  defineTool(
    server,
    "ephicasse_read_text_file",
    {
      title: "Read text file",
      description: "Read the content of a text-like file (HTML, markdown, SVG, CSV, JSON, code...) stored in Ephicasse, by file id. Long files are truncated.",
      inputSchema: { file_id: z4.string().uuid() },
      annotations: { readOnlyHint: true }
    },
    async ({ file_id }, ctx) => {
      const rows = await q(ctx.sb.from("files").select("*").eq("id", file_id));
      if (!rows.length) throw new UserError(`Aucun fichier avec l'id ${file_id}.`);
      const f = rows[0];
      if (!isTextMime(f.mime, f.name)) {
        throw new UserError(`\xAB ${f.name} \xBB (${f.mime}) n'est pas un fichier texte lisible.`);
      }
      const { data, error } = await ctx.sb.storage.from(BUCKET).download(f.path);
      if (error || !data) throw new UserError(`Lecture impossible : ${error?.message ?? "fichier vide"}`);
      const text = await data.text();
      const truncated = text.length > MAX_TEXT_CHARS;
      return {
        file: fileOut(f),
        truncated,
        content: truncated ? `${text.slice(0, MAX_TEXT_CHARS)}
\u2026[tronqu\xE9, ${text.length} caract\xE8res au total]` : text
      };
    }
  );
}

// src/tools/notes.ts
import { z as z5 } from "npm:zod@4.6.7";
function registerNotesTools(server) {
  defineTool(
    server,
    "ephicasse_write_notes",
    {
      title: "Write project notes",
      description: "Write into a project's Notes tab (markdown text). mode 'append' (default) adds after the existing notes, 'replace' overwrites them. A 'Notes' tab is created if none exists.",
      inputSchema: {
        project: projectRef,
        content: z5.string(),
        mode: z5.enum(["append", "replace"]).optional(),
        tab: z5.string().optional().describe("Notes tab title or id (default: first notes tab)")
      }
    },
    async ({ project, content, mode, tab: tabRef }, ctx) => {
      const p = await resolveProject(ctx, project);
      const { tab, created } = await resolveTab(ctx, p.id, "notes", tabRef, true);
      const current = String(tab.config?.content ?? "");
      const next = (mode ?? "append") === "replace" || !current.trim() ? content : `${current.replace(/\s+$/, "")}

${content}`;
      const updated = await q(
        ctx.sb.from("project_tabs").update({ config: { ...tab.config ?? {}, content: next } }).eq("id", tab.id).select().single()
      );
      return {
        message: `Notes \xAB ${updated.title} \xBB du projet \xAB ${p.name} \xBB mises \xE0 jour (${next.length} caract\xE8res).${created ? " Un onglet Notes a \xE9t\xE9 cr\xE9\xE9." : ""}`,
        tab_id: updated.id
      };
    }
  );
}

// src/tools/projects.ts
import { z as z7 } from "npm:zod@4.6.7";

// src/tools/sessions.ts
import { z as z6 } from "npm:zod@4.6.7";
var SESSION_KIND = "claude_session";
function registerSessionTools(server) {
  defineTool(
    server,
    "ephicasse_save_session",
    {
      title: "Save Claude session link",
      description: "Save the link of the current Claude conversation/session (https://claude.ai/...) in the project's 'Claude' tab so the user can reopen it later. Call this when you start meaningful work on a project and you know your session URL. If the same URL is already saved, its title is updated instead.",
      inputSchema: {
        project: projectRef,
        url: z6.string().describe("Session URL, e.g. https://claude.ai/chat/... or https://claude.ai/code/session_..."),
        title: z6.string().optional().describe("Short title of what the session is about")
      }
    },
    async ({ project, url, title }, ctx) => {
      const p = await resolveProject(ctx, project);
      let parsed;
      try {
        parsed = new URL(url.trim());
      } catch {
        throw new UserError("URL invalide.");
      }
      if (parsed.protocol !== "https:") throw new UserError("L'URL doit commencer par https://");
      const label = title?.trim() || "Session Claude";
      const existing = await q(
        ctx.sb.from("project_links").select("*").eq("project_id", p.id).eq("kind", SESSION_KIND).eq("url", parsed.href)
      );
      if (existing.length) {
        await q(ctx.sb.from("project_links").update({ label }).eq("id", existing[0].id).select());
        return { message: `Session d\xE9j\xE0 enregistr\xE9e dans \xAB ${p.name} \xBB, titre mis \xE0 jour.`, id: existing[0].id };
      }
      const position = await nextPosition(ctx, "project_links", { project_id: p.id });
      const row = await q(
        ctx.sb.from("project_links").insert({ project_id: p.id, kind: SESSION_KIND, label, url: parsed.href, email: "claude", position }).select().single()
      );
      return { message: `Session enregistr\xE9e dans l'onglet Claude du projet \xAB ${p.name} \xBB.`, id: row.id };
    }
  );
  defineTool(
    server,
    "ephicasse_list_sessions",
    {
      title: "List Claude sessions",
      description: "List the Claude conversation/session links saved in a project's 'Claude' tab.",
      inputSchema: { project: projectRef },
      annotations: { readOnlyHint: true }
    },
    async ({ project }, ctx) => {
      const p = await resolveProject(ctx, project);
      const rows = await q(
        ctx.sb.from("project_links").select("*").eq("project_id", p.id).eq("kind", SESSION_KIND).order("created_at", { ascending: false })
      );
      return rows.map((r) => ({ id: r.id, title: r.label, url: r.url, created_at: r.created_at }));
    }
  );
}

// src/tools/projects.ts
var linkInput = z7.object({
  kind: z7.enum(LINK_KINDS).describe("Link type: website, email (mailbox), facebook, playstore, ..."),
  label: z7.string().optional().describe("Display label (defaults to the type's name)"),
  url: z7.string().optional().describe("URL. For kind=email this is the optional webmail URL (e.g. https://mail.google.com/...)"),
  email: z7.string().optional().describe("Email address (required for kind=email)")
});
var hexColor = z7.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur hexad\xE9cimale attendue, ex. #257de0").describe("Hex color like #257de0");
var TAB_KINDS = ["board", "dashboard", "files", "notes"];
function projectSummary(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    icon: p.icon,
    color: p.color,
    archived: p.archived,
    created_at: p.created_at,
    updated_at: p.updated_at
  };
}
async function insertLink(ctx, projectId, input) {
  const kind = input.kind;
  const email = input.email?.trim() || null;
  const url = input.url ? normalizeUrl(input.url) : "";
  if (kind === "email") {
    if (!email) throw new UserError("Pour un lien de type email, le champ \xAB email \xBB est obligatoire.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError(`Adresse email invalide : ${email}`);
  } else if (!url) {
    throw new UserError(`Le champ \xAB url \xBB est obligatoire pour un lien de type ${kind}.`);
  }
  const position = await nextPosition(ctx, "project_links", { project_id: projectId });
  return q(
    ctx.sb.from("project_links").insert({
      project_id: projectId,
      kind,
      label: input.label?.trim() || DEFAULT_LINK_LABELS[kind],
      url,
      email,
      position
    }).select().single()
  );
}
function registerProjectTools(server) {
  defineTool(
    server,
    "ephicasse_list_projects",
    {
      title: "List projects",
      description: "List the user's Ephicasse projects (id, name, description, icon, color). Archived projects are hidden unless include_archived is true.",
      inputSchema: {
        include_archived: z7.boolean().optional().describe("Also list archived projects")
      },
      annotations: { readOnlyHint: true }
    },
    async ({ include_archived }, ctx) => {
      let query = ctx.sb.from("projects").select("*");
      if (!include_archived) query = query.eq("archived", false);
      const rows = await q(query.order("position", { ascending: true }));
      return { count: rows.length, projects: rows.map(projectSummary) };
    }
  );
  defineTool(
    server,
    "ephicasse_get_project",
    {
      title: "Get project overview",
      description: "Full overview of one project: quick links, tabs, every board with its columns and cards, dashboards with widgets, metrics (latest value and point count), files and notes.",
      inputSchema: { project: projectRef },
      annotations: { readOnlyHint: true }
    },
    async ({ project }, ctx) => {
      const p = await resolveProject(ctx, project);
      const [links, tabs, columns, cards, widgets, metrics, files] = await Promise.all([
        q(ctx.sb.from("project_links").select("*").eq("project_id", p.id).order("position")),
        listTabs(ctx, p.id),
        q(ctx.sb.from("board_columns").select("*").eq("project_id", p.id).order("position")),
        q(ctx.sb.from("board_cards").select("*").eq("project_id", p.id).order("position")),
        q(ctx.sb.from("dashboard_widgets").select("*").eq("project_id", p.id).order("position")),
        listMetrics(ctx, p.id),
        q(
          ctx.sb.from("files").select("id,name,mime,size,source,description,created_at").eq("project_id", p.id).order("created_at", { ascending: false })
        )
      ]);
      const metricStats = await Promise.all(
        metrics.map(async (m) => {
          const [latest, countRes] = await Promise.all([
            q(
              ctx.sb.from("metric_points").select("date,value").eq("metric_id", m.id).order("date", { ascending: false }).limit(1)
            ),
            ctx.sb.from("metric_points").select("id", { count: "exact", head: true }).eq("metric_id", m.id)
          ]);
          return {
            id: m.id,
            name: m.name,
            unit: m.unit,
            format: m.format,
            source: m.source,
            points: countRes.count ?? 0,
            latest: latest[0] ?? null
          };
        })
      );
      const metricName = new Map(metrics.map((m) => [m.id, m.name]));
      return {
        project: projectSummary(p),
        links: links.filter((l) => l.kind !== SESSION_KIND).map((l) => ({ id: l.id, kind: l.kind, label: l.label, url: l.url, email: l.email })),
        claude_sessions: links.filter((l) => l.kind === SESSION_KIND).map((l) => ({ id: l.id, title: l.label, url: l.url, created_at: l.created_at })),
        tabs: tabs.map((t) => ({ id: t.id, kind: t.kind, title: t.title })),
        boards: tabs.filter((t) => t.kind === "board").map((t) => ({
          tab_id: t.id,
          title: t.title,
          columns: columns.filter((c) => c.tab_id === t.id).map((c) => ({
            id: c.id,
            title: c.title,
            cards: cards.filter((card) => card.column_id === c.id).map((card) => ({
              id: card.id,
              title: card.title,
              description: card.description,
              labels: card.labels,
              due_date: card.due_date,
              created_by: card.created_by
            }))
          }))
        })),
        dashboards: tabs.filter((t) => t.kind === "dashboard").map((t) => ({
          tab_id: t.id,
          title: t.title,
          widgets: widgets.filter((w) => w.tab_id === t.id).map((w) => ({
            id: w.id,
            kind: w.kind,
            title: w.title,
            width: w.width,
            metrics: w.metric_ids.map((id) => metricName.get(id) ?? id),
            config: w.config
          }))
        })),
        metrics: metricStats,
        files,
        notes: tabs.filter((t) => t.kind === "notes").map((t) => ({ tab_id: t.id, title: t.title, content: String(t.config?.content ?? "") }))
      };
    }
  );
  defineTool(
    server,
    "ephicasse_create_project",
    {
      title: "Create project",
      description: "Create a new project tile. Optionally add quick links (website, mailbox, social pages, store pages) and tabs. By default it gets a board ('Tableau', columns \xC0 faire / En cours / Termin\xE9), a 'Dashboard' and a 'Fichiers' tab.",
      inputSchema: {
        name: z7.string().min(1).describe("Project name"),
        description: z7.string().optional(),
        icon: z7.string().max(16).optional().describe("A single emoji, e.g. \u{1F680}"),
        color: hexColor.optional(),
        links: z7.array(linkInput).optional().describe("Quick links to add"),
        tabs: z7.array(z7.enum(TAB_KINDS)).optional().describe("Tabs to create, in order (default: ['board', 'dashboard', 'files'], like the app).")
      }
    },
    async ({ name, description, icon, color, links, tabs }, ctx) => {
      const position = await nextPosition(ctx, "projects", {});
      const row = { name: name.trim(), position };
      if (description !== void 0) row.description = description;
      if (icon) row.icon = icon;
      if (color) row.color = color;
      const p = await q(ctx.sb.from("projects").insert(row).select().single());
      const createdLinks = [];
      for (const l of links ?? []) createdLinks.push(await insertLink(ctx, p.id, l));
      const tabKinds = tabs ?? ["board", "dashboard", "files"];
      const createdTabs = [];
      const seen = /* @__PURE__ */ new Set();
      for (const kind of tabKinds) {
        if (kind === "files" && seen.has(kind)) continue;
        seen.add(kind);
        const { tab } = await createTab(ctx, p.id, kind);
        createdTabs.push({ id: tab.id, kind: tab.kind, title: tab.title });
      }
      return {
        message: `Projet \xAB ${p.name} \xBB cr\xE9\xE9.`,
        project: projectSummary(p),
        links: createdLinks.map((l) => ({ id: l.id, kind: l.kind, label: l.label, url: l.url, email: l.email })),
        tabs: createdTabs
      };
    }
  );
  defineTool(
    server,
    "ephicasse_update_project",
    {
      title: "Update project",
      description: "Rename a project or change its description, emoji icon, color, or archived state.",
      inputSchema: {
        project: projectRef,
        name: z7.string().min(1).optional(),
        description: z7.string().optional(),
        icon: z7.string().max(16).optional(),
        color: hexColor.optional(),
        archived: z7.boolean().optional()
      }
    },
    async ({ project, ...patch }, ctx) => {
      const p = await resolveProject(ctx, project);
      const update = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== void 0));
      if (!Object.keys(update).length) throw new UserError("Aucune modification fournie.");
      const updated = await q(
        ctx.sb.from("projects").update(update).eq("id", p.id).select().single()
      );
      return { message: `Projet \xAB ${updated.name} \xBB mis \xE0 jour.`, project: projectSummary(updated) };
    }
  );
  defineTool(
    server,
    "ephicasse_add_link",
    {
      title: "Add quick link",
      description: "Add a quick-access link tile to a project's overview: website, email (opens the project's mailbox; set `email`, and optionally `url` to a webmail URL), facebook, instagram, x, linkedin, youtube, tiktok, playstore, appstore, github, discord, drive or other.",
      inputSchema: { project: projectRef, ...linkInput.shape }
    },
    async ({ project, ...link }, ctx) => {
      const p = await resolveProject(ctx, project);
      const l = await insertLink(ctx, p.id, link);
      return {
        message: `Lien \xAB ${l.label} \xBB ajout\xE9 au projet \xAB ${p.name} \xBB.`,
        link: { id: l.id, kind: l.kind, label: l.label, url: l.url, email: l.email }
      };
    }
  );
  defineTool(
    server,
    "ephicasse_remove_link",
    {
      title: "Remove quick link",
      description: "Delete a quick link by its id (ids are listed by ephicasse_get_project).",
      inputSchema: { link_id: z7.string().uuid() },
      annotations: { destructiveHint: true }
    },
    async ({ link_id }, ctx) => {
      const rows = await q(ctx.sb.from("project_links").delete().eq("id", link_id).select());
      if (!rows.length) throw new UserError(`Aucun lien avec l'id ${link_id}.`);
      return { message: `Lien \xAB ${rows[0].label} \xBB supprim\xE9.` };
    }
  );
  defineTool(
    server,
    "ephicasse_add_tab",
    {
      title: "Add tab",
      description: "Open a new tab in a project: board (Trello-like cards, created with columns \xC0 faire / En cours / Termin\xE9), dashboard (charts and KPIs), files (the project's folder on the user's PC \u2014 one per project) or notes (free text).",
      inputSchema: {
        project: projectRef,
        kind: z7.enum(["board", "dashboard", "files", "notes"]),
        title: z7.string().optional().describe("Tab title (defaults: Tableau, Dashboard, Fichiers, Notes, Coffre-fort)")
      }
    },
    async ({ project, kind, title }, ctx) => {
      const p = await resolveProject(ctx, project);
      const { tab, columns } = await createTab(ctx, p.id, kind, title);
      return {
        message: `Onglet \xAB ${tab.title} \xBB ajout\xE9 au projet \xAB ${p.name} \xBB.`,
        tab: { id: tab.id, kind: tab.kind, title: tab.title },
        columns: columns.length ? columns.map((c) => ({ id: c.id, title: c.title })) : void 0
      };
    }
  );
}

// src/tools/posts.ts
import { z as z8 } from "npm:zod@4.6.7";
var NETWORKS = ["youtube", "tiktok", "instagram", "facebook", "x", "linkedin", "threads"];
function registerPostTools(server) {
  defineTool(
    server,
    "ephicasse_schedule_post",
    {
      title: "Schedule a social media post",
      description: "Schedule a social media publication (usually a video from the project's Files tab) for a date/time. Ephicasse reminds the user at that time and prepares the text for each network; the user publishes it themselves (no automatic posting). Write title/description/hashtags in French unless told otherwise.",
      inputSchema: {
        project: projectRef,
        scheduled_at: z8.string().describe("ISO 8601 date-time with timezone offset, e.g. 2026-12-05T18:00:00+01:00 (ask the user's timezone if unsure)"),
        networks: z8.array(z8.enum(NETWORKS)).min(1),
        title: z8.string().optional().describe("Title (used for YouTube)"),
        description: z8.string().optional(),
        hashtags: z8.string().optional().describe("Space-separated hashtags, with or without #"),
        file: z8.string().optional().describe("Video file name or id in the project's Files tab")
      }
    },
    async ({ project, scheduled_at, networks, title, description, hashtags, file }, ctx) => {
      const p = await resolveProject(ctx, project);
      const date = new Date(scheduled_at);
      if (Number.isNaN(date.getTime())) throw new UserError("Date invalide (format ISO attendu, ex. 2026-12-05T18:00:00+01:00).");
      let fileId = null;
      if (file) {
        const files = await q(ctx.sb.from("files").select("id,name").eq("project_id", p.id));
        fileId = matchOne(files, file, (f) => f.name, "fichier").id;
      }
      const row = await q(
        ctx.sb.from("scheduled_posts").insert({
          project_id: p.id,
          file_id: fileId,
          title: title ?? "",
          description: description ?? "",
          hashtags: hashtags ?? "",
          networks,
          scheduled_at: date.toISOString(),
          created_by: "claude"
        }).select().single()
      );
      return { message: `Publication programm\xE9e le ${date.toISOString()} pour \xAB ${p.name} \xBB (${networks.join(", ")}).`, id: row.id };
    }
  );
  defineTool(
    server,
    "ephicasse_list_scheduled_posts",
    {
      title: "List scheduled posts",
      description: "List scheduled social media posts (optionally for one project), soonest first.",
      inputSchema: {
        project: projectRef.optional(),
        include_published: z8.boolean().optional()
      },
      annotations: { readOnlyHint: true }
    },
    async ({ project, include_published }, ctx) => {
      let query = ctx.sb.from("scheduled_posts").select("*").order("scheduled_at");
      if (project) query = query.eq("project_id", (await resolveProject(ctx, project)).id);
      if (!include_published) query = query.eq("status", "planned");
      const rows = await q(query);
      return rows.map((r) => ({
        id: r.id,
        scheduled_at: r.scheduled_at,
        status: r.status,
        title: r.title,
        networks: r.networks,
        project_id: r.project_id,
        file_id: r.file_id
      }));
    }
  );
}

// src/server.ts
var INSTRUCTIONS = `Ephicasse is the user's project manager. Each project is a tile with quick links (website, project mailbox, Facebook, Play Store...) and tabs: boards of Trello-like cards (columns \xC0 faire / En cours / Termin\xE9), dashboards (widgets that chart named metrics such as site visitors or ad revenue), a Files tab (a real folder on the user's Windows PC: Documents/Ephicasse/<project>; files you send land in its 'Claude' subfolder), notes and a 'Claude' tab listing the conversations about the project.
- Start with ephicasse_list_projects or ephicasse_get_project to see what exists; refer to projects by name or id.
- When you create something for a project (video, image, HTML page, document), send it to the project: small text files with ephicasse_save_file; videos, images and any binary or large file with ephicasse_prepare_upload, then run the curl command it returns (never paste base64 of big files). The user's Ephicasse desktop app then moves it into the project folder on their PC.
- To build a dashboard: push data with ephicasse_add_metric_points, then add widgets with ephicasse_add_dashboard_widget.
- To plan social media posts, use ephicasse_schedule_post (the user publishes them; Ephicasse reminds them).
- If you know the URL of the current conversation, save it with ephicasse_save_session when you work on a project.
- Never ask the user to paste passwords or secrets into the chat.
- The user's interface is in French: write card titles, notes and labels in French unless told otherwise.`;
function createEphicasseServer(opts = {}) {
  const server = new McpServer({ name: "ephicasse", version: "0.2.0" }, { instructions: INSTRUCTIONS });
  registerProjectTools(server);
  registerBoardTools(server);
  registerDashboardTools(server);
  registerNotesTools(server);
  registerFileTools(server, { localFiles: !opts.remote });
  registerSessionTools(server);
  registerPostTools(server);
  return server;
}

// src/remote.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "Mcp-Session-Id"
};
function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
function extractToken(req) {
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("token");
  if (fromQuery?.startsWith("eph_")) return fromQuery;
  const seg = url.pathname.split("/").find((s) => s.startsWith("eph_"));
  return seg ?? null;
}
function readEnv2() {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) throw new Error("Variables SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY absentes.");
  return { url, anonKey, serviceKey };
}
var NO_SESSION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
var cache = /* @__PURE__ */ new Map();
async function userCtx(env, admin, hash, userId) {
  const hit = cache.get(hash);
  if (hit && hit.ctx.userId === userId && hit.expiresAt - Date.now() > 12e4) return hit.ctx;
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(userId);
  if (uErr || !u.user?.email) throw new UserError("Compte Ephicasse introuvable pour ce connecteur.");
  const { data: link, error: lErr } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  if (lErr || !link.properties?.hashed_token) throw new UserError(`Connexion impossible : ${lErr?.message ?? "lien non g\xE9n\xE9r\xE9"}`);
  const sb = createClient2(env.url, env.anonKey, { auth: NO_SESSION });
  const { data: s, error: sErr } = await sb.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (sErr || !s.session || !s.user) throw new UserError(`Connexion impossible : ${sErr?.message ?? "pas de session"}`);
  const ctx = { sb, userId: s.user.id };
  cache.set(hash, { ctx, expiresAt: (s.session.expires_at ?? 0) * 1e3 || Date.now() + 3e6 });
  return ctx;
}
async function handle(req) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  if (url.pathname.includes("/.well-known/")) return json(404, { error: "not_found" });
  const token = extractToken(req);
  if (!token) {
    return json(403, {
      error: "Adresse incompl\xE8te : copie l'adresse compl\xE8te depuis Ephicasse \u2192 Param\xE8tres \u2192 Connecter Claude."
    });
  }
  const env = readEnv2();
  const admin = createClient2(env.url, env.serviceKey, { auth: NO_SESSION });
  const hash = await sha256Hex(token);
  const { data: rows, error } = await admin.from("mcp_tokens").select("id,user_id,last_used_at").eq("token_hash", hash).limit(1);
  if (error) return json(500, { error: `Table mcp_tokens inaccessible : ${error.message}` });
  const row = rows?.[0];
  if (!row) return json(403, { error: "Adresse invalide ou r\xE9voqu\xE9e. G\xE9n\xE8re une nouvelle adresse dans Ephicasse." });
  if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > 36e5) {
    await admin.from("mcp_tokens").update({ last_used_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", row.id);
  }
  const server = createEphicasseServer({ remote: true });
  bindCtx(server, () => userCtx(env, admin, hash, row.user_id));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: void 0, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}
if (typeof Deno !== "undefined" && typeof Deno.serve === "function") {
  Deno.serve(handle);
}
export {
  extractToken,
  handle,
  sha256Hex
};
