import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { Backend, Filter, NewRow, OrderBy } from './backend';
import type { TableName, Tables } from './types';

export const BUCKET = 'project-files';
const PAGE = 1000;

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

export class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  private channels = new Map<TableName, { channel: RealtimeChannel; listeners: Set<() => void> }>();

  constructor(
    private client: SupabaseClient,
    readonly userId: string,
    readonly userEmail: string | null,
  ) {}

  /**
   * Lit toutes les pages : l'API Supabase renvoie au plus 1000 lignes par requête,
   * on enchaîne donc les pages (triées par id pour un découpage stable).
   */
  private async paged<K extends TableName>(
    table: K,
    apply: (q: any) => any, // eslint-disable-line @typescript-eslint/no-explicit-any
    order?: OrderBy<Tables[K]>,
  ): Promise<Tables[K][]> {
    const all: Tables[K][] = [];
    for (let from = 0; ; from += PAGE) {
      let q = apply(this.client.from(table).select('*'));
      if (order) q = q.order(order.column, { ascending: order.ascending !== false });
      q = q.order('id', { ascending: true }).range(from, from + PAGE - 1);
      const { data, error } = await q;
      fail(error);
      all.push(...((data ?? []) as Tables[K][]));
      if (!data || data.length < PAGE) break;
    }
    return all;
  }

  async list<K extends TableName>(table: K, filter?: Filter<Tables[K]>, order?: OrderBy<Tables[K]>) {
    return this.paged(
      table,
      (q) => {
        for (const [k, v] of Object.entries(filter ?? {})) q = v === null ? q.is(k, null) : q.eq(k, v);
        return q;
      },
      order,
    );
  }

  async listIn<K extends TableName>(table: K, column: keyof Tables[K] & string, values: string[], order?: OrderBy<Tables[K]>) {
    if (!values.length) return [];
    return this.paged(table, (q) => q.in(column, values), order);
  }

  async get<K extends TableName>(table: K, id: string) {
    const { data, error } = await this.client.from(table).select('*').eq('id', id).maybeSingle();
    fail(error);
    return (data ?? null) as Tables[K] | null;
  }

  async insert<K extends TableName>(table: K, row: NewRow<Tables[K]>) {
    const { data, error } = await this.client.from(table).insert(row as never).select().single();
    fail(error);
    return data as Tables[K];
  }

  async update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>) {
    const { data, error } = await this.client.from(table).update(patch as never).eq('id', id).select().single();
    fail(error);
    return data as Tables[K];
  }

  async remove<K extends TableName>(table: K, id: string) {
    const { error } = await this.client.from(table).delete().eq('id', id);
    fail(error);
  }

  async upsert<K extends TableName>(table: K, rows: NewRow<Tables[K]>[], onConflict: string) {
    const { data, error } = await this.client.from(table).upsert(rows as never, { onConflict }).select();
    fail(error);
    return (data ?? []) as Tables[K][];
  }

  async uploadFile(path: string, file: Blob, contentType: string) {
    const { error } = await this.client.storage.from(BUCKET).upload(path, file, { contentType, upsert: true });
    fail(error);
  }

  async fileUrls(paths: string[]) {
    if (!paths.length) return {};
    const { data, error } = await this.client.storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
    fail(error);
    const out: Record<string, string> = {};
    for (const item of data ?? []) if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
    return out;
  }

  async downloadFile(path: string) {
    const { data, error } = await this.client.storage.from(BUCKET).download(path);
    fail(error);
    return data as Blob;
  }

  async deleteFiles(paths: string[]) {
    if (!paths.length) return;
    const { error } = await this.client.storage.from(BUCKET).remove(paths);
    fail(error);
  }

  /** Un seul canal temps réel par table, partagé par tous les écrans abonnés. */
  subscribe(tables: TableName[], cb: () => void) {
    for (const table of tables) {
      let entry = this.channels.get(table);
      if (!entry) {
        const listeners = new Set<() => void>();
        const channel = this.client
          .channel(`ephicasse:${table}`)
          .on('postgres_changes', { event: '*', schema: 'public', table }, () => listeners.forEach((l) => l()))
          .subscribe();
        entry = { channel, listeners };
        this.channels.set(table, entry);
      }
      entry.listeners.add(cb);
    }
    return () => {
      for (const table of tables) this.channels.get(table)?.listeners.delete(cb);
    };
  }

  async signOut() {
    for (const { channel } of this.channels.values()) void this.client.removeChannel(channel);
    this.channels.clear();
    await this.client.auth.signOut();
  }
}
