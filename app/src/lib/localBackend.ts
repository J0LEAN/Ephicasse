import { sortRows, type Backend, type Filter, type NewRow, type OrderBy } from './backend';
import type { TableName, Tables } from './types';

const PREFIX = 'ephicasse.local.';
const LOCAL_USER = '00000000-0000-4000-8000-000000000000';

/** Valeurs par défaut — identiques à celles du schéma SQL. */
const DEFAULTS: { [K in TableName]: Partial<Tables[K]> } = {
  projects: { description: '', color: '#257de0', icon: '📁', position: 0, archived: false },
  project_links: { kind: 'website', label: '', url: '', email: null, position: 0 },
  project_tabs: { position: 0, config: {} },
  board_columns: { position: 0 },
  board_cards: { description: '', labels: [], due_date: null, position: 0, created_by: 'user' },
  metrics: { unit: '', format: 'number', source: 'manual' },
  metric_points: {},
  dashboard_widgets: { title: '', metric_ids: [], config: {}, position: 0, width: 1 },
  vault_keys: {},
  vault_entries: {},
  files: { mime: 'application/octet-stream', size: 0, source: 'user', description: '' },
  mcp_tokens: { label: 'Claude', last_used_at: null },
  scheduled_posts: { file_id: null, title: '', description: '', hashtags: '', networks: [], overrides: {}, done: [], status: 'planned', created_by: 'user' },
};

const HAS_UPDATED_AT: TableName[] = ['projects', 'project_tabs', 'board_cards', 'vault_entries', 'scheduled_posts'];

/** Suppressions en cascade (comme les "on delete cascade" SQL). */
const CASCADE: Partial<Record<TableName, { table: TableName; fk: string }[]>> = {
  projects: [
    { table: 'project_links', fk: 'project_id' },
    { table: 'project_tabs', fk: 'project_id' },
    { table: 'board_columns', fk: 'project_id' },
    { table: 'board_cards', fk: 'project_id' },
    { table: 'metrics', fk: 'project_id' },
    { table: 'dashboard_widgets', fk: 'project_id' },
    { table: 'vault_entries', fk: 'project_id' },
    { table: 'files', fk: 'project_id' },
    { table: 'scheduled_posts', fk: 'project_id' },
  ],
  project_tabs: [
    { table: 'board_columns', fk: 'tab_id' },
    { table: 'board_cards', fk: 'tab_id' },
    { table: 'dashboard_widgets', fk: 'tab_id' },
  ],
  board_columns: [{ table: 'board_cards', fk: 'column_id' }],
  metrics: [{ table: 'metric_points', fk: 'metric_id' }],
};

// --- Petits utilitaires IndexedDB pour les fichiers (localStorage est limité à ~5 Mo) ---
const IDB_NAME = 'ephicasse-files';
function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('blobs');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbOp<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('blobs', mode);
    const req = fn(tx.objectStore('blobs'));
    tx.oncomplete = () => resolve(req ? (req.result as T) : undefined);
    tx.onerror = () => reject(tx.error);
  });
}

export class LocalBackend implements Backend {
  readonly mode = 'local' as const;
  readonly userId = LOCAL_USER;
  readonly userEmail = null;
  private events = new EventTarget();
  private blobUrls = new Map<string, string>();

  constructor() {
    // Synchronisation entre plusieurs onglets du navigateur
    window.addEventListener('storage', (e) => {
      if (e.key?.startsWith(PREFIX)) this.emit(e.key.slice(PREFIX.length) as TableName);
    });
  }

  private read<K extends TableName>(table: K): Tables[K][] {
    try {
      return JSON.parse(localStorage.getItem(PREFIX + table) ?? '[]');
    } catch {
      return [];
    }
  }

  private write<K extends TableName>(table: K, rows: Tables[K][]) {
    try {
      localStorage.setItem(PREFIX + table, JSON.stringify(rows));
    } catch {
      throw new Error("Stockage du navigateur plein : connectez le cloud Supabase pour plus d'espace.");
    }
    this.emit(table);
  }

  private emit(table: TableName) {
    this.events.dispatchEvent(new Event(table));
  }

  private matches<T>(row: T, filter?: Filter<T>) {
    if (!filter) return true;
    return Object.entries(filter).every(([k, v]) => (row as Record<string, unknown>)[k] === v);
  }

  async list<K extends TableName>(table: K, filter?: Filter<Tables[K]>, order?: OrderBy<Tables[K]>) {
    return sortRows(this.read(table).filter((r) => this.matches(r, filter)), order);
  }

  async listIn<K extends TableName>(table: K, column: keyof Tables[K] & string, values: string[], order?: OrderBy<Tables[K]>) {
    const set = new Set(values);
    return sortRows(
      this.read(table).filter((r) => set.has((r as unknown as Record<string, string>)[column])),
      order,
    );
  }

  async get<K extends TableName>(table: K, id: string) {
    return this.read(table).find((r) => (r as { id: string }).id === id) ?? null;
  }

  private build<K extends TableName>(table: K, row: NewRow<Tables[K]>): Tables[K] {
    const now = new Date().toISOString();
    const full = {
      ...structuredClone(DEFAULTS[table]),
      id: crypto.randomUUID(),
      user_id: LOCAL_USER,
      created_at: now,
      ...(HAS_UPDATED_AT.includes(table) ? { updated_at: now } : {}),
      ...row,
    };
    return full as unknown as Tables[K];
  }

  async insert<K extends TableName>(table: K, row: NewRow<Tables[K]>) {
    const full = this.build(table, row);
    this.write(table, [...this.read(table), full]);
    return full;
  }

  async update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>) {
    const rows = this.read(table);
    const idx = rows.findIndex((r) => (r as { id: string }).id === id);
    if (idx < 0) throw new Error('Élément introuvable');
    const next = { ...rows[idx], ...patch } as Tables[K];
    if (HAS_UPDATED_AT.includes(table)) (next as { updated_at?: string }).updated_at = new Date().toISOString();
    rows[idx] = next;
    this.write(table, rows);
    return next;
  }

  private cascadeDelete(table: TableName, ids: Set<string>) {
    for (const child of CASCADE[table] ?? []) {
      const rows = this.read(child.table) as unknown as Record<string, string>[];
      const doomed = new Set(rows.filter((r) => ids.has(r[child.fk])).map((r) => r.id));
      if (!doomed.size) continue;
      this.cascadeDelete(child.table, doomed);
      if (child.table === 'files') {
        void this.deleteFiles(rows.filter((r) => doomed.has(r.id)).map((r) => r.path));
      }
      this.write(
        child.table,
        rows.filter((r) => !doomed.has(r.id)) as unknown as Tables[typeof child.table][],
      );
    }
  }

  async remove<K extends TableName>(table: K, id: string) {
    this.cascadeDelete(table, new Set([id]));
    this.write(
      table,
      this.read(table).filter((r) => (r as { id: string }).id !== id),
    );
  }

  async upsert<K extends TableName>(table: K, rows: NewRow<Tables[K]>[], onConflict: string) {
    const keys = onConflict.split(',').map((k) => k.trim());
    const existing = this.read(table) as unknown as Record<string, unknown>[];
    const out: Tables[K][] = [];
    for (const row of rows) {
      const r = row as unknown as Record<string, unknown>;
      const idx = existing.findIndex((e) => keys.every((k) => e[k] === r[k]));
      if (idx >= 0) {
        existing[idx] = { ...existing[idx], ...r, id: existing[idx].id };
        out.push(existing[idx] as unknown as Tables[K]);
      } else {
        const full = this.build(table, row);
        existing.push(full as unknown as Record<string, unknown>);
        out.push(full);
      }
    }
    this.write(table, existing as unknown as Tables[K][]);
    return out;
  }

  async uploadFile(path: string, file: Blob) {
    await idbOp('readwrite', (s) => s.put(file, path));
  }

  async fileUrls(paths: string[]) {
    const out: Record<string, string> = {};
    for (const p of paths) {
      let url = this.blobUrls.get(p);
      if (!url) {
        const blob = await idbOp<Blob>('readonly', (s) => s.get(p));
        if (!blob) continue;
        url = URL.createObjectURL(blob);
        this.blobUrls.set(p, url);
      }
      out[p] = url;
    }
    return out;
  }

  async downloadFile(path: string) {
    const blob = await idbOp<Blob>('readonly', (s) => s.get(path));
    if (!blob) throw new Error('Fichier introuvable');
    return blob;
  }

  async deleteFiles(paths: string[]) {
    for (const p of paths) {
      await idbOp('readwrite', (s) => s.delete(p));
      const url = this.blobUrls.get(p);
      if (url) URL.revokeObjectURL(url);
      this.blobUrls.delete(p);
    }
  }

  subscribe(tables: TableName[], cb: () => void) {
    const handler = () => cb();
    tables.forEach((t) => this.events.addEventListener(t, handler));
    return () => tables.forEach((t) => this.events.removeEventListener(t, handler));
  }

  async signOut() {
    /* rien à faire en local */
  }

  /** True si aucune donnée locale n'existe encore (pour charger l'exemple). */
  isEmpty() {
    return localStorage.getItem(PREFIX + 'projects') === null;
  }
}
