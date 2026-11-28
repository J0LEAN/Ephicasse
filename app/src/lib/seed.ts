import type { Backend } from './backend';
import { isoDay } from './metrics';
import { createProject } from './ops';

/** Projet d'exemple chargé au premier lancement du mode local. */
export async function seedDemo(backend: Backend) {
  const p = await createProject(backend, {
    name: 'Mon app mobile',
    description: 'Exemple : une application Android avec son site vitrine.',
    icon: '📱',
    color: '#257de0',
    tabs: ['board', 'dashboard', 'vault', 'files'],
  });

  const links = [
    { kind: 'website' as const, label: 'Site vitrine', url: 'https://example.com', email: null },
    { kind: 'email' as const, label: 'Boîte mail', url: '', email: 'contact@example.com' },
    { kind: 'facebook' as const, label: 'Page Facebook', url: 'https://facebook.com', email: null },
    { kind: 'playstore' as const, label: 'Fiche Play Store', url: 'https://play.google.com/store', email: null },
  ];
  for (const [i, l] of links.entries()) await backend.insert('project_links', { project_id: p.id, position: i + 1, ...l });

  const tabs = await backend.list('project_tabs', { project_id: p.id });
  const board = tabs.find((t) => t.kind === 'board')!;
  const dash = tabs.find((t) => t.kind === 'dashboard')!;
  const cols = await backend.list('board_columns', { tab_id: board.id }, { column: 'position' });
  const cards: [number, string, string[], 'user' | 'claude'][] = [
    [0, "Préparer les captures d'écran du Play Store", ['Marketing'], 'user'],
    [0, 'Écrire la politique de confidentialité', ['Légal'], 'user'],
    [1, "Refonte de la page d'accueil du site", ['Site web'], 'claude'],
    [2, 'Publier la version 1.0', ['App'], 'user'],
  ];
  for (const [i, [col, title, labels, by]] of cards.entries()) {
    await backend.insert('board_cards', {
      project_id: p.id,
      tab_id: board.id,
      column_id: cols[col].id,
      title,
      description: '',
      labels,
      due_date: null,
      position: i + 1,
      created_by: by,
    });
  }

  // 90 jours de données fictives
  const visitors = await backend.insert('metrics', { project_id: p.id, name: 'Visiteurs du site', unit: '', format: 'number', source: 'manual' });
  const revenue = await backend.insert('metrics', { project_id: p.id, name: 'Revenus pub Play Store', unit: 'EUR', format: 'currency', source: 'manual' });
  const downloads = await backend.insert('metrics', { project_id: p.id, name: 'Téléchargements', unit: '', format: 'number', source: 'manual' });
  const today = new Date();
  const vp = [];
  const rp = [];
  const dp = [];
  for (let i = 89; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const date = isoDay(d);
    const t = 89 - i;
    const weekly = Math.sin((t / 7) * Math.PI * 2) * 0.12;
    const v = Math.round((120 + t * 2.1) * (1 + weekly) + ((t * 37) % 23));
    vp.push({ metric_id: visitors.id, date, value: v });
    rp.push({ metric_id: revenue.id, date, value: Math.round(v * 0.031 * 100) / 100 });
    dp.push({ metric_id: downloads.id, date, value: Math.round(v * 0.18 + ((t * 13) % 7)) });
  }
  await backend.upsert('metric_points', vp, 'metric_id,date');
  await backend.upsert('metric_points', rp, 'metric_id,date');
  await backend.upsert('metric_points', dp, 'metric_id,date');

  const widgets = [
    { kind: 'kpi' as const, title: 'Visiteurs', metric_ids: [visitors.id], config: { aggregation: 'sum' as const }, width: 1 },
    { kind: 'kpi' as const, title: 'Revenus pub', metric_ids: [revenue.id], config: { aggregation: 'sum' as const }, width: 1 },
    { kind: 'kpi' as const, title: 'Téléchargements', metric_ids: [downloads.id], config: { aggregation: 'sum' as const }, width: 1 },
    { kind: 'note' as const, title: 'À savoir', metric_ids: [], config: { text: 'Données fictives. Ajoutez les vôtres dans « Données », importez un CSV, ou demandez à Claude de les remplir.' }, width: 1 },
    { kind: 'line' as const, title: 'Visiteurs et téléchargements', metric_ids: [visitors.id, downloads.id], config: {}, width: 2 },
    { kind: 'bar' as const, title: 'Revenus pub par semaine', metric_ids: [revenue.id], config: { bucket: 'week' as const }, width: 2 },
  ];
  for (const [i, w] of widgets.entries()) await backend.insert('dashboard_widgets', { project_id: p.id, tab_id: dash.id, position: i + 1, ...w });

  await createProject(backend, {
    name: 'Site e-commerce',
    description: 'Boutique en ligne — exemple vide à personnaliser.',
    icon: '🛒',
    color: '#00b894',
    tabs: ['board', 'files'],
  });
}
