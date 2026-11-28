import type { TableName, Tables } from './types';

export type Filter<T> = Partial<{ [K in keyof T]: T[K] }>;

export interface OrderBy<T> {
  column: keyof T & string;
  ascending?: boolean;
}

/** Ce qu'on insère : les colonnes gérées par la base (id, user_id, dates) sont optionnelles. */
export type NewRow<T> = Omit<T, 'id' | 'user_id' | 'created_at' | 'updated_at'> &
  Partial<Pick<T, Extract<keyof T, 'id' | 'user_id' | 'created_at' | 'updated_at'>>>;

/**
 * Couche de données de l'app. Deux implémentations :
 *  - LocalBackend    : tout reste dans ce navigateur (mode démo / hors-ligne)
 *  - SupabaseBackend : cloud gratuit Supabase (base PostgreSQL + stockage)
 * Les écrans ne connaissent que cette interface.
 */
export interface Backend {
  readonly mode: 'local' | 'supabase';
  readonly userId: string;
  readonly userEmail: string | null;

  list<K extends TableName>(
    table: K,
    filter?: Filter<Tables[K]>,
    order?: OrderBy<Tables[K]>,
  ): Promise<Tables[K][]>;
  /** Lignes dont `column` vaut l'une des `values` (SQL: column IN (...)). */
  listIn<K extends TableName>(
    table: K,
    column: keyof Tables[K] & string,
    values: string[],
    order?: OrderBy<Tables[K]>,
  ): Promise<Tables[K][]>;
  get<K extends TableName>(table: K, id: string): Promise<Tables[K] | null>;
  insert<K extends TableName>(table: K, row: NewRow<Tables[K]>): Promise<Tables[K]>;
  update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>): Promise<Tables[K]>;
  remove<K extends TableName>(table: K, id: string): Promise<void>;
  /** Insère ou met à jour selon les colonnes `onConflict` (ex: "metric_id,date"). */
  upsert<K extends TableName>(table: K, rows: NewRow<Tables[K]>[], onConflict: string): Promise<Tables[K][]>;

  uploadFile(path: string, file: Blob, contentType: string): Promise<void>;
  /** URL lisible par le navigateur pour chaque chemin (URL signée ou blob:). */
  fileUrls(paths: string[]): Promise<Record<string, string>>;
  downloadFile(path: string): Promise<Blob>;
  deleteFiles(paths: string[]): Promise<void>;

  /** Appelle `cb` à chaque changement dans l'une des tables (y compris venant de Claude). */
  subscribe(tables: TableName[], cb: () => void): () => void;

  signOut(): Promise<void>;
}

export function sortRows<T>(rows: T[], order?: OrderBy<T>): T[] {
  if (!order) return rows;
  const dir = order.ascending === false ? -1 : 1;
  return [...rows].sort((a, b) => {
    const va = a[order.column] as unknown as string | number;
    const vb = b[order.column] as unknown as string | number;
    if (va === vb) return 0;
    return va > vb ? dir : -dir;
  });
}
