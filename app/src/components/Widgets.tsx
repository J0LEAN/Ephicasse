import { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import {
  aggregate,
  bucketize,
  formatDayLabel,
  formatValue,
  inRange,
  isoDay,
  periodRange,
  SERIES_DARK,
  SERIES_LIGHT,
  type Period,
} from '../lib/metrics';
import { useIsDark } from '../lib/theme';
import type { DashboardWidget, Metric, MetricPoint } from '../lib/types';

interface WidgetProps {
  widget: DashboardWidget;
  metrics: Metric[]; // toutes les métriques du projet (ordre de création = couleur stable)
  points: MetricPoint[];
  period: Period;
}

/** La couleur suit la métrique (son rang de création dans le projet), jamais son rang dans le graphique. */
function useSeriesColor(metrics: Metric[]) {
  const dark = useIsDark();
  const palette = dark ? SERIES_DARK : SERIES_LIGHT;
  return (metricId: string) => {
    const i = metrics.findIndex((m) => m.id === metricId);
    return palette[(i < 0 ? 0 : i) % palette.length];
  };
}

function useChrome() {
  const dark = useIsDark();
  return dark
    ? { grid: '#303030', axis: '#474747', tick: '#9c9c9c', cursor: '#5a5a5a' }
    : { grid: '#e7e7e7', axis: '#c2c2c2', tick: '#666666', cursor: '#b0b0b0' };
}

export function WidgetBody(props: WidgetProps) {
  switch (props.widget.kind) {
    case 'kpi':
      return <KpiWidget {...props} />;
    case 'line':
      return <LineWidget {...props} />;
    case 'bar':
      return <BarWidget {...props} />;
    case 'table':
      return <TableWidget {...props} />;
    case 'note':
      return <p className="widget-note">{props.widget.config.text || 'Note vide.'}</p>;
  }
}

function Empty({ text = 'Pas encore de données sur cette période.' }: { text?: string }) {
  return <div className="widget-empty muted small">{text}</div>;
}

// --- KPI : un grand chiffre + évolution vs période précédente ---------------
function KpiWidget({ widget, metrics, points, period }: WidgetProps) {
  const metric = metrics.find((m) => m.id === widget.metric_ids[0]);
  const how = widget.config.aggregation ?? 'last';
  const { start, prevStart, end } = periodRange(period);
  const mp = points.filter((p) => p.metric_id === metric?.id);
  const current = aggregate(inRange(mp, start, end), how);
  let previous: number | null = null;
  if (start && prevStart) {
    const dayBefore = new Date(start + 'T00:00:00');
    dayBefore.setDate(dayBefore.getDate() - 1);
    previous = aggregate(inRange(mp, prevStart, isoDay(dayBefore)), how);
  }
  if (!metric) return <Empty text="Choisissez une métrique (bouton ⋯ → Modifier)." />;
  const delta = current !== null && previous ? ((current - previous) / Math.abs(previous)) * 100 : null;
  const howLabel = how === 'sum' ? 'Total' : how === 'avg' ? 'Moyenne' : 'Dernière valeur';

  return (
    <div className="kpi">
      <div className="kpi-value">{formatValue(current, metric)}</div>
      <div className="kpi-sub">
        <span className="muted small">
          {howLabel} · {metric.name}
        </span>
        {delta !== null && (
          <span className={`delta ${delta > 0.05 ? 'up' : delta < -0.05 ? 'down' : 'flat'}`}>
            {delta > 0.05 ? <ArrowUpRight size={14} /> : delta < -0.05 ? <ArrowDownRight size={14} /> : <Minus size={14} />}
            {delta > 0 ? '+' : ''}
            {delta.toFixed(1).replace('.', ',')} % vs période précédente
          </span>
        )}
      </div>
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  metrics,
  bucket,
}: TooltipContentProps<number, string> & { metrics: Metric[]; bucket?: 'day' | 'week' | 'month' }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">
        {bucket === 'week' ? 'Semaine du ' : ''}
        {formatDayLabel(String(label), bucket)}
      </div>
      {payload.map((p) => {
        const m = metrics.find((x) => x.id === p.dataKey);
        return (
          <div key={String(p.dataKey)} className="chart-tooltip-row">
            <span className="dot" style={{ background: p.color }} />
            <span className="muted">{m?.name}</span>
            <strong>{formatValue(p.value as number, m)}</strong>
          </div>
        );
      })}
    </div>
  );
}

// --- Courbes : plusieurs métriques sur le même axe ---------------------------
function LineWidget({ widget, metrics, points, period }: WidgetProps) {
  const color = useSeriesColor(metrics);
  const chrome = useChrome();
  const { start, end } = periodRange(period);
  const series = widget.metric_ids.map((id) => metrics.find((m) => m.id === id)).filter((m): m is Metric => Boolean(m));

  const data = useMemo(() => {
    const byDate = new Map<string, Record<string, number | string>>();
    for (const m of series) {
      for (const p of inRange(points.filter((x) => x.metric_id === m.id), start, end)) {
        const row = byDate.get(p.date) ?? { date: p.date };
        row[m.id] = p.value;
        byDate.set(p.date, row);
      }
    }
    return [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [series, points, start, end]);

  if (!series.length) return <Empty text="Choisissez au moins une métrique." />;
  if (!data.length) return <Empty />;

  return (
    <div className="chart">
      {series.length >= 2 && (
        <div className="legend">
          {series.map((m) => (
            <span key={m.id} className="legend-item">
              <span className="legend-swatch" style={{ background: color(m.id) }} />
              {m.name}
            </span>
          ))}
        </div>
      )}
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={chrome.grid} />
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => formatDayLabel(d)}
            tick={{ fill: chrome.tick, fontSize: 11 }}
            axisLine={{ stroke: chrome.axis }}
            tickLine={false}
            minTickGap={28}
          />
          <YAxis
            tick={{ fill: chrome.tick, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={56}
            tickFormatter={(v: number) => formatValue(v, series[0], true)}
          />
          <Tooltip
            cursor={{ stroke: chrome.cursor, strokeWidth: 1 }}
            content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} metrics={metrics} />}
          />
          {series.map((m) => (
            <Line
              key={m.id}
              type="monotone"
              dataKey={m.id}
              name={m.name}
              stroke={color(m.id)}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// --- Barres : une métrique regroupée par jour / semaine / mois --------------
function BarWidget({ widget, metrics, points, period }: WidgetProps) {
  const color = useSeriesColor(metrics);
  const chrome = useChrome();
  const metric = metrics.find((m) => m.id === widget.metric_ids[0]);
  const bucket = widget.config.bucket ?? 'day';
  const { start, end } = periodRange(period);
  const data = useMemo(
    () => (metric ? bucketize(inRange(points.filter((p) => p.metric_id === metric.id), start, end), bucket) : []).map((b) => ({ key: b.key, [metric!.id]: b.value })),
    [metric, points, start, end, bucket],
  );
  if (!metric) return <Empty text="Choisissez une métrique." />;
  if (!data.length) return <Empty />;
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={chrome.grid} />
          <XAxis
            dataKey="key"
            tickFormatter={(k: string) => formatDayLabel(k, bucket)}
            tick={{ fill: chrome.tick, fontSize: 11 }}
            axisLine={{ stroke: chrome.axis }}
            tickLine={false}
            minTickGap={20}
          />
          <YAxis
            tick={{ fill: chrome.tick, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={56}
            tickFormatter={(v: number) => formatValue(v, metric, true)}
          />
          <Tooltip
            cursor={{ fill: chrome.grid, opacity: 0.5 }}
            content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} metrics={metrics} bucket={bucket} />}
          />
          <Bar dataKey={metric.id} name={metric.name} fill={color(metric.id)} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// --- Tableau : les valeurs brutes -------------------------------------------
function TableWidget({ widget, metrics, points, period }: WidgetProps) {
  const { start, end } = periodRange(period);
  const series = widget.metric_ids.map((id) => metrics.find((m) => m.id === id)).filter((m): m is Metric => Boolean(m));
  const rows = useMemo(() => {
    const byDate = new Map<string, Record<string, number>>();
    for (const m of series) {
      for (const p of inRange(points.filter((x) => x.metric_id === m.id), start, end)) {
        const r = byDate.get(p.date) ?? {};
        r[m.id] = p.value;
        byDate.set(p.date, r);
      }
    }
    return [...byDate.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [series, points, start, end]);
  if (!series.length) return <Empty text="Choisissez au moins une métrique." />;
  if (!rows.length) return <Empty />;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Date</th>
            {series.map((m) => (
              <th key={m.id} className="num">
                {m.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([date, vals]) => (
            <tr key={date}>
              <td>{new Date(date + 'T00:00:00').toLocaleDateString('fr-FR')}</td>
              {series.map((m) => (
                <td key={m.id} className="num">
                  {vals[m.id] !== undefined ? formatValue(vals[m.id], m) : '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
