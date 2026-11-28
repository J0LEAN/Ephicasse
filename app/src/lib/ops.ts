import type { Backend } from './backend';
import type { Project, ProjectTab, TabKind } from './types';

export const TAB_DEFAULT_TITLES: Record<TabKind, string> = {
  board: 'Tableau',
  dashboard: 'Dashboard',
  vault: 'Coffre-fort',
  files: 'Fichiers',
  notes: 'Notes',
};

export const TAB_DESCRIPTIONS: Record<TabKind, string> = {
  board: 'Cartes à déplacer entre colonnes, comme Trello',
  dashboard: 'Vos chiffres : visites, revenus, téléchargements…',
  vault: 'Mots de passe et clés, chiffrés sur votre appareil',
  files: 'Images, vidéos et créations de Claude',
  notes: 'Un bloc-notes libre pour le projet',
};

/** Onglets qui n'existent qu'une fois par projet (leurs données sont liées au projet). */
export const SINGLE_TABS: TabKind[] = ['vault', 'files'];

export const DEFAULT_COLUMNS = ['À faire', 'En cours', 'Terminé'];

export const PROJECT_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

export const PROJECT_ICONS = ['📁', '🚀', '📱', '🌐', '🛒', '🎮', '🎨', '🎬', '📸', '🎵', '💼', '🏠', '🍔', '⚽', '📚', '💡', '🔧', '❤️'];

export function nextPosition(rows: { position: number }[]): number {
  return rows.reduce((m, r) => Math.max(m, r.position), 0) + 1;
}

export async function addTab(backend: Backend, projectId: string, kind: TabKind, title?: string, position?: number) {
  const existing = await backend.list('project_tabs', { project_id: projectId });
  if (SINGLE_TABS.includes(kind) && existing.some((t) => t.kind === kind)) {
    throw new Error(`Ce projet a déjà un onglet « ${TAB_DEFAULT_TITLES[kind]} ».`);
  }
  const tab = await backend.insert('project_tabs', {
    project_id: projectId,
    kind,
    title: title?.trim() || TAB_DEFAULT_TITLES[kind],
    position: position ?? nextPosition(existing),
    config: kind === 'notes' ? { content: '' } : {},
  });
  if (kind === 'board') {
    for (const [i, col] of DEFAULT_COLUMNS.entries()) {
      await backend.insert('board_columns', { project_id: projectId, tab_id: tab.id, title: col, position: i + 1 });
    }
  }
  return tab;
}

export async function createProject(
  backend: Backend,
  input: { name: string; description: string; icon: string; color: string; tabs: TabKind[] },
) {
  const projects = await backend.list('projects');
  const project = await backend.insert('projects', {
    name: input.name.trim(),
    description: input.description.trim(),
    icon: input.icon,
    color: input.color,
    position: nextPosition(projects),
    archived: false,
  });
  for (const [i, kind] of input.tabs.entries()) await addTab(backend, project.id, kind, undefined, i + 1);
  return project;
}

/** Supprime le projet ET ses fichiers dans le stockage (la base supprime le reste en cascade). */
export async function deleteProject(backend: Backend, project: Project) {
  const files = await backend.list('files', { project_id: project.id });
  await backend.deleteFiles(files.map((f) => f.path));
  await backend.remove('projects', project.id);
}

export async function deleteTab(backend: Backend, tab: ProjectTab) {
  await backend.remove('project_tabs', tab.id);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} Ko`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} Mo`;
  return `${(n / 1024 ** 3).toFixed(2)} Go`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function safeFileName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120) || 'fichier'
  );
}
