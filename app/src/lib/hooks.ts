import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Backend, Filter, OrderBy } from './backend';
import type { TableName, Tables } from './types';

export const BackendContext = createContext<Backend | null>(null);

export function useBackend(): Backend {
  const b = useContext(BackendContext);
  if (!b) throw new Error('Backend non initialisé');
  return b;
}

/**
 * Charge les lignes d'une table et se met à jour automatiquement
 * à chaque modification (dans l'app, dans un autre onglet ou par Claude).
 * Passer `filter = null` pour ne rien charger (ex : id pas encore connu).
 */
export function useRows<K extends TableName>(
  table: K,
  filter: Filter<Tables[K]> | null = {},
  order?: OrderBy<Tables[K]>,
) {
  const backend = useBackend();
  const filterKey = filter === null ? null : JSON.stringify(filter);
  const orderKey = order ? `${order.column}:${order.ascending !== false}` : '';
  const [rows, setRows] = useState<Tables[K][]>([]);
  const [loading, setLoading] = useState(filter !== null);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const reload = useCallback(async () => {
    if (filterKey === null) {
      setRows([]);
      setLoading(false);
      return;
    }
    const id = ++reqId.current;
    try {
      const f = JSON.parse(filterKey) as Filter<Tables[K]>;
      const o = orderKey
        ? ({ column: orderKey.split(':')[0], ascending: orderKey.split(':')[1] === 'true' } as OrderBy<Tables[K]>)
        : undefined;
      const data = await backend.list(table, f, o);
      if (id === reqId.current) {
        setRows(data);
        setError(null);
      }
    } catch (e) {
      if (id === reqId.current) setError((e as Error).message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [backend, table, filterKey, orderKey]);

  useEffect(() => {
    void reload();
    // Petit délai pour regrouper les rafales d'événements temps réel
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = backend.subscribe([table], () => {
      clearTimeout(t);
      t = setTimeout(() => void reload(), 120);
    });
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, [backend, table, reload]);

  return { rows, setRows, loading, error, reload };
}

/** Sauvegarde différée (ex : notes) pour ne pas écrire à chaque frappe. */
export function useDebounced<T>(value: T, delay = 600): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/** Points de données des métriques données (se met à jour en temps réel). */
export function usePoints(metricIds: string[]) {
  const backend = useBackend();
  const key = [...metricIds].sort().join(',');
  const [points, setPoints] = useState<Tables['metric_points'][]>([]);
  const reqId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++reqId.current;
    const ids = key ? key.split(',') : [];
    const data = ids.length ? await backend.listIn('metric_points', 'metric_id', ids, { column: 'date' }) : [];
    if (id === reqId.current) setPoints(data);
  }, [backend, key]);

  useEffect(() => {
    void reload().catch(() => undefined);
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = backend.subscribe(['metric_points'], () => {
      clearTimeout(t);
      t = setTimeout(() => void reload().catch(() => undefined), 150);
    });
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, [backend, reload]);

  return { points, reload };
}
