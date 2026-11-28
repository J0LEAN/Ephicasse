import { q, UserError, type Ctx } from "./context.js";
import type { ColumnRow, MetricRow, ProjectRow, TabKind, TabRow } from "./types.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID_RE.test(s.trim());

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
}

/**
 * Finds one item by id or by name: exact (case/accents-insensitive) match first,
 * then unique prefix, then unique "contains". Ambiguity or no match → UserError.
 */
export function matchOne<T extends { id: string }>(
  items: T[],
  ref: string,
  getName: (item: T) => string,
  kindLabel: string,
): T {
  const trimmed = ref.trim();
  const byId = items.find((i) => i.id === trimmed);
  if (byId) return byId;
  const r = norm(trimmed);
  const describe = (list: T[]) =>
    list.map((i) => `« ${getName(i)} » (id ${i.id})`).join(", ");
  for (const test of [
    (n: string) => n === r,
    (n: string) => n.startsWith(r),
    (n: string) => n.includes(r),
  ]) {
    const found = items.filter((i) => test(norm(getName(i))));
    if (found.length === 1) return found[0];
    if (found.length > 1) {
      throw new UserError(
        `Plusieurs ${kindLabel}s correspondent à « ${ref} » : ${describe(found)}. Précise l'id.`,
      );
    }
  }
  throw new UserError(
    items.length
      ? `Aucun ${kindLabel} ne correspond à « ${ref} ». Disponibles : ${describe(items)}.`
      : `Aucun ${kindLabel} ne correspond à « ${ref} » (il n'y en a aucun pour l'instant).`,
  );
}

export async function resolveProject(ctx: Ctx, ref: string): Promise<ProjectRow> {
  if (isUuid(ref)) {
    const rows = await q<ProjectRow[]>(ctx.sb.from("projects").select("*").eq("id", ref.trim()));
    if (rows.length) return rows[0];
  }
  const all = await q<ProjectRow[]>(
    ctx.sb.from("projects").select("*").order("position", { ascending: true }),
  );
  return matchOne(all, ref, (p) => p.name, "projet");
}

/** Next position (max + 1) for rows of `table` matching the given equality filter. */
export async function nextPosition(
  ctx: Ctx,
  table: string,
  filter: Record<string, string>,
): Promise<number> {
  let query = ctx.sb.from(table).select("position");
  for (const [k, v] of Object.entries(filter)) query = query.eq(k, v);
  const rows = await q<{ position: number }[]>(
    query.order("position", { ascending: false }).limit(1),
  );
  return rows.length ? Number(rows[0].position) + 1 : 0;
}

export const DEFAULT_TAB_TITLES: Record<TabKind, string> = {
  board: "Tableau",
  dashboard: "Dashboard",
  files: "Fichiers",
  notes: "Notes",
  vault: "Coffre-fort",
};

export const DEFAULT_BOARD_COLUMNS = ["À faire", "En cours", "Terminé"];

export async function listTabs(ctx: Ctx, projectId: string, kind?: TabKind): Promise<TabRow[]> {
  let query = ctx.sb.from("project_tabs").select("*").eq("project_id", projectId);
  if (kind) query = query.eq("kind", kind);
  return q<TabRow[]>(query.order("position", { ascending: true }));
}

/** Creates a tab (and default columns for a board). Refuses a 2nd files/vault tab. */
export async function createTab(
  ctx: Ctx,
  projectId: string,
  kind: TabKind,
  title?: string,
): Promise<{ tab: TabRow; columns: ColumnRow[] }> {
  if (kind === "files" || kind === "vault") {
    const existing = await listTabs(ctx, projectId, kind);
    if (existing.length) {
      throw new UserError(
        `Ce projet a déjà un onglet « ${existing[0].title} » de type ${kind} (un seul autorisé par projet).`,
      );
    }
  }
  const position = await nextPosition(ctx, "project_tabs", { project_id: projectId });
  const config: Record<string, unknown> = kind === "notes" ? { content: "" } : {};
  const tab = await q<TabRow>(
    ctx.sb
      .from("project_tabs")
      .insert({
        project_id: projectId,
        kind,
        title: title?.trim() || DEFAULT_TAB_TITLES[kind],
        position,
        config,
      })
      .select()
      .single(),
  );
  let columns: ColumnRow[] = [];
  if (kind === "board") {
    columns = await q<ColumnRow[]>(
      ctx.sb
        .from("board_columns")
        .insert(
          DEFAULT_BOARD_COLUMNS.map((t, i) => ({
            project_id: projectId,
            tab_id: tab.id,
            title: t,
            position: i,
          })),
        )
        .select(),
    );
    columns.sort((a, b) => a.position - b.position);
  }
  return { tab, columns };
}

/**
 * Resolves a tab of the given kind by id/title, or the first one of that kind.
 * When none exists and `createIfMissing` is set, creates one.
 */
export async function resolveTab(
  ctx: Ctx,
  projectId: string,
  kind: TabKind,
  ref: string | undefined,
  createIfMissing: boolean,
): Promise<{ tab: TabRow; created: boolean }> {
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

export async function listColumns(ctx: Ctx, tabId: string): Promise<ColumnRow[]> {
  return q<ColumnRow[]>(
    ctx.sb.from("board_columns").select("*").eq("tab_id", tabId).order("position", { ascending: true }),
  );
}

export async function resolveColumn(ctx: Ctx, tabId: string, ref?: string): Promise<ColumnRow> {
  const cols = await listColumns(ctx, tabId);
  if (ref && ref.trim()) return matchOne(cols, ref, (c) => c.title, "colonne");
  if (!cols.length) {
    // A board without columns: recreate the defaults so a card always has a home.
    const tab = await q<TabRow>(ctx.sb.from("project_tabs").select("*").eq("id", tabId).single());
    const created = await q<ColumnRow[]>(
      ctx.sb
        .from("board_columns")
        .insert(
          DEFAULT_BOARD_COLUMNS.map((t, i) => ({
            project_id: tab.project_id,
            tab_id: tabId,
            title: t,
            position: i,
          })),
        )
        .select(),
    );
    created.sort((a, b) => a.position - b.position);
    return created[0];
  }
  return cols[0];
}

export async function listMetrics(ctx: Ctx, projectId: string): Promise<MetricRow[]> {
  return q<MetricRow[]>(
    ctx.sb.from("metrics").select("*").eq("project_id", projectId).order("created_at", { ascending: true }),
  );
}

export async function resolveMetric(ctx: Ctx, projectId: string, ref: string): Promise<MetricRow> {
  const metrics = await listMetrics(ctx, projectId);
  return matchOne(metrics, ref, (m) => m.name, "métrique");
}

/** Exact (case/accents-insensitive) name lookup without fuzzy matching. */
export function findExactByName<T>(items: T[], name: string, getName: (i: T) => string): T | undefined {
  const r = norm(name);
  return items.find((i) => norm(getName(i)) === r);
}

/** Adds https:// when a URL has no scheme. */
export function normalizeUrl(url: string): string {
  const u = url.trim();
  if (!u) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return `https://${u}`;
}

export const LINK_KINDS = [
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
  "other",
] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export const DEFAULT_LINK_LABELS: Record<LinkKind, string> = {
  website: "Site web",
  email: "Boîte mail",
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
  other: "Lien",
};

const MIME_BY_EXT: Record<string, string> = {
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
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export function mimeFromName(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

export function isTextMime(mime: string, name: string): boolean {
  if (mime.startsWith("text/")) return true;
  if (
    [
      "application/json",
      "application/xml",
      "image/svg+xml",
      "application/javascript",
      "application/x-javascript",
      "application/x-yaml",
    ].includes(mime)
  ) {
    return true;
  }
  return /\.(md|markdown|txt|csv|tsv|json|xml|svg|html?|css|m?js|tsx?|jsx|ya?ml)$/i.test(name);
}

/** Safe storage key fragment from a user-visible file name. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+/, "")
    .slice(-100);
  return cleaned || "fichier";
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
}
