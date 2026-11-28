import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { q, UserError, type Ctx } from "../context.js";
import {
  findExactByName,
  isValidDate,
  listMetrics,
  matchOne,
  nextPosition,
  resolveProject,
  resolveTab,
} from "../helpers.js";
import { dateString, defineTool, projectRef } from "../tool.js";
import type { MetricRow, WidgetRow } from "../types.js";

const metricFormat = z
  .enum(["number", "currency", "percent"])
  .describe("number (counts like visitors), currency (revenue, uses `unit` e.g. €), percent");

function metricOut(m: MetricRow) {
  return { id: m.id, name: m.name, unit: m.unit, format: m.format, source: m.source };
}

async function createMetric(
  ctx: Ctx,
  projectId: string,
  input: { name: string; unit?: string; format?: MetricRow["format"]; source?: string },
): Promise<{ metric: MetricRow; created: boolean }> {
  const existing = findExactByName(await listMetrics(ctx, projectId), input.name, (m) => m.name);
  if (existing) return { metric: existing, created: false };
  const metric = await q<MetricRow>(
    ctx.sb
      .from("metrics")
      .insert({
        project_id: projectId,
        name: input.name.trim(),
        unit: input.unit ?? "",
        format: input.format ?? "number",
        source: input.source?.trim() || "claude",
      })
      .select()
      .single(),
  );
  return { metric, created: true };
}

export function registerDashboardTools(server: McpServer): void {
  defineTool(
    server,
    "ephicasse_create_metric",
    {
      title: "Create metric",
      description:
        "Create a named data series in a project (e.g. 'Visiteurs du site', 'Revenus pub Play Store'). Dashboard widgets display metrics. Returns the existing metric if one with the same name already exists.",
      inputSchema: {
        project: projectRef,
        name: z.string().min(1),
        unit: z.string().optional().describe("Unit shown next to values, e.g. €, visites, %"),
        format: metricFormat.optional(),
        source: z.string().optional().describe("Where the data comes from, e.g. 'Google Analytics', 'AdMob', 'manual'"),
      },
    },
    async ({ project, name, unit, format, source }, ctx) => {
      const p = await resolveProject(ctx, project);
      const { metric, created } = await createMetric(ctx, p.id, { name, unit, format, source });
      return {
        message: created
          ? `Métrique « ${metric.name} » créée dans « ${p.name} ».`
          : `La métrique « ${metric.name} » existe déjà dans « ${p.name} ».`,
        metric: metricOut(metric),
      };
    },
  );

  defineTool(
    server,
    "ephicasse_add_metric_points",
    {
      title: "Add metric data points",
      description:
        "Add or overwrite dated values of a metric (one value per day; an existing date is replaced). The metric is created if it does not exist yet (using unit/format if given). Use this to feed dashboards, e.g. daily site visitors or ad revenue.",
      inputSchema: {
        project: projectRef,
        metric: z.string().min(1).describe("Metric name or id"),
        points: z
          .array(z.object({ date: dateString, value: z.number().finite() }))
          .min(1)
          .max(5000),
        unit: z.string().optional().describe("Only used if the metric must be created"),
        format: metricFormat.optional().describe("Only used if the metric must be created"),
        source: z.string().optional().describe("Only used if the metric must be created"),
      },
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
      // One row per date (last value wins) — Postgres refuses duplicate keys in a single upsert.
      const byDate = new Map<string, number>();
      for (const pt of points) byDate.set(pt.date, pt.value);
      const metricId = m.id;
      const rows = [...byDate].map(([date, value]) => ({ metric_id: metricId, date, value }));
      await q(ctx.sb.from("metric_points").upsert(rows, { onConflict: "metric_id,date" }).select("id"));
      const dates = [...byDate.keys()].sort();
      return {
        message: `${rows.length} valeur(s) enregistrée(s) pour « ${m.name} » (${dates[0]} → ${dates[dates.length - 1]}).${
          created ? " La métrique a été créée." : ""
        }`,
        metric: metricOut(m),
      };
    },
  );

  defineTool(
    server,
    "ephicasse_add_dashboard_widget",
    {
      title: "Add dashboard widget",
      description:
        "Add a widget to a project's dashboard tab (a 'Dashboard' tab is created if none exists). Kinds: kpi (big number of one metric; config.aggregation 'last'|'sum'|'avg'), line (one or more metrics over time), bar (one metric grouped by config.bucket 'day'|'week'|'month'), table (raw values of metrics), note (free text in `text`). Width is in grid columns, 1-4.",
      inputSchema: {
        project: projectRef,
        kind: z.enum(["kpi", "line", "bar", "table", "note"]),
        title: z.string().min(1),
        metrics: z.array(z.string().min(1)).optional().describe("Metric names or ids (required except for note)"),
        text: z.string().optional().describe("Text for a note widget (stored as config.text)"),
        width: z.number().int().min(1).max(4).optional(),
        config: z.record(z.string(), z.unknown()).optional().describe("Extra widget settings, see description"),
        dashboard: z.string().optional().describe("Dashboard tab title or id (default: first dashboard)"),
      },
    },
    async ({ project, kind, title, metrics, text, width, config, dashboard }, ctx) => {
      const p = await resolveProject(ctx, project);
      const all = await listMetrics(ctx, p.id);
      const metricRows = (metrics ?? []).map((ref) => matchOne(all, ref, (m) => m.name, "métrique"));
      if (kind !== "note" && !metricRows.length) {
        throw new UserError(
          "Ce type de widget a besoin d'au moins une métrique (paramètre « metrics »). Crée-la d'abord avec ephicasse_create_metric ou ephicasse_add_metric_points.",
        );
      }
      if ((kind === "kpi" || kind === "bar") && metricRows.length > 1) {
        throw new UserError(`Un widget ${kind} affiche une seule métrique.`);
      }
      const finalConfig: Record<string, unknown> = { ...(config ?? {}) };
      if (kind === "kpi" && finalConfig.aggregation === undefined) finalConfig.aggregation = "last";
      if (kind === "bar" && finalConfig.bucket === undefined) finalConfig.bucket = "day";
      if (kind === "note") {
        if (text !== undefined) finalConfig.text = text;
        if (typeof finalConfig.text !== "string") finalConfig.text = "";
      }
      const { tab, created } = await resolveTab(ctx, p.id, "dashboard", dashboard, true);
      const position = await nextPosition(ctx, "dashboard_widgets", { tab_id: tab.id });
      const widget = await q<WidgetRow>(
        ctx.sb
          .from("dashboard_widgets")
          .insert({
            project_id: p.id,
            tab_id: tab.id,
            kind,
            title: title.trim(),
            metric_ids: metricRows.map((m) => m.id),
            config: finalConfig,
            position,
            width: width ?? (kind === "line" || kind === "bar" || kind === "table" ? 2 : 1),
          })
          .select()
          .single(),
      );
      return {
        message: `Widget « ${widget.title} » ajouté au dashboard « ${tab.title} » de « ${p.name} ».${
          created ? " Un onglet Dashboard a été créé." : ""
        }`,
        widget: {
          id: widget.id,
          kind: widget.kind,
          title: widget.title,
          width: widget.width,
          metrics: metricRows.map((m) => m.name),
          config: widget.config,
          tab_id: tab.id,
        },
      };
    },
  );
}
