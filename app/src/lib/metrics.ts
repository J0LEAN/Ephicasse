import type { Metric, MetricPoint } from './types';

/** Palette catégorielle validée (daltonisme) — l'ordre est fixe, jamais cyclé. */
export const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

export type Period = '7d' | '30d' | '90d' | '12m' | 'all';

export const PERIODS: { id: Period; label: string }[] = [
  { id: '7d', label: '7 jours' },
  { id: '30d', label: '30 jours' },
  { id: '90d', label: '90 jours' },
  { id: '12m', label: '12 mois' },
  { id: 'all', label: 'Tout' },
];

export function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Bornes [début, fin] de la période, et de la période précédente de même durée. */
export function periodRange(period: Period, today = new Date()): { start: string | null; prevStart: string | null; end: string } {
  const end = isoDay(today);
  if (period === 'all') return { start: null, prevStart: null, end };
  const days = period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : 365;
  const s = new Date(today);
  s.setDate(s.getDate() - days + 1);
  const p = new Date(s);
  p.setDate(p.getDate() - days);
  return { start: isoDay(s), prevStart: isoDay(p), end };
}

export function inRange(points: MetricPoint[], start: string | null, end: string): MetricPoint[] {
  return points.filter((p) => (start === null || p.date >= start) && p.date <= end).sort((a, b) => a.date.localeCompare(b.date));
}

export function aggregate(points: MetricPoint[], how: 'last' | 'sum' | 'avg'): number | null {
  if (!points.length) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  if (how === 'last') return sorted[sorted.length - 1].value;
  const sum = sorted.reduce((s, p) => s + p.value, 0);
  return how === 'sum' ? sum : sum / sorted.length;
}

function weekStart(dateIso: string): string {
  const d = new Date(dateIso + 'T00:00:00');
  const day = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - day);
  return isoDay(d);
}

/** Regroupe par jour / semaine / mois (somme). */
export function bucketize(points: MetricPoint[], bucket: 'day' | 'week' | 'month'): { key: string; value: number }[] {
  const map = new Map<string, number>();
  for (const p of points) {
    const key = bucket === 'day' ? p.date : bucket === 'week' ? weekStart(p.date) : p.date.slice(0, 7);
    map.set(key, (map.get(key) ?? 0) + p.value);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, value }));
}

function currencyCode(metric: Pick<Metric, 'unit'>): string {
  return /^[A-Z]{3}$/.test(metric.unit) ? metric.unit : 'EUR';
}

export function formatValue(value: number | null, metric: Pick<Metric, 'format' | 'unit'> | undefined, compact = false): string {
  if (value === null || Number.isNaN(value)) return '—';
  const opts: Intl.NumberFormatOptions = compact ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 2 };
  if (metric?.format === 'currency') {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currencyCode(metric), ...opts }).format(value);
  }
  if (metric?.format === 'percent') {
    return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)} %`;
  }
  const n = new Intl.NumberFormat('fr-FR', opts).format(value);
  return metric?.unit ? `${n} ${metric.unit}` : n;
}

export function formatDayLabel(key: string, bucket: 'day' | 'week' | 'month' = 'day'): string {
  if (bucket === 'month') {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
  }
  const d = new Date(key + 'T00:00:00');
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/** Lit un CSV "date,valeur" (séparateur , ou ;) — accepte JJ/MM/AAAA ou AAAA-MM-JJ. */
export function parseCsv(text: string): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
    const cells = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cells.length < 2) continue;
    let date = cells[0];
    const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date);
    if (fr) date = `${fr[3]}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    // Accepte "1234.56", "1234,56", "1 234,56" et "1.234,56"
    let raw = cells[1].replace(/[\s €$%]/g, '');
    if (raw.includes(',')) raw = raw.replace(/\./g, '').replace(',', '.');
    const value = Number(raw);
    if (raw !== '' && Number.isFinite(value)) out.push({ date, value });
  }
  return out;
}

/** Modèles de métriques proposés à l'utilisateur. */
export const METRIC_TEMPLATES: { name: string; unit: string; format: Metric['format'] }[] = [
  { name: 'Visiteurs du site', unit: '', format: 'number' },
  { name: 'Revenus pub Play Store', unit: 'EUR', format: 'currency' },
  { name: 'Téléchargements', unit: '', format: 'number' },
  { name: 'Abonnés Facebook', unit: '', format: 'number' },
  { name: 'Ventes', unit: 'EUR', format: 'currency' },
  { name: 'Taux de conversion', unit: '', format: 'percent' },
];
