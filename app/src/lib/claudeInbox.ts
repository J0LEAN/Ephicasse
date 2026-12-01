// Range sur le PC les fichiers que Claude a déposés dans le cloud.
// Claude (dans une session cloud) envoie ses créations dans Supabase Storage ;
// l'app PC les télécharge dans Documents/Ephicasse/<Projet>/Claude/, puis les
// efface du cloud : au final, tout vit sur l'ordinateur.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useBackend } from './hooks';
import { CLAUDE_SUBFOLDER, desktop, projectFolder } from './desktop';
import type { FileRow, Project } from './types';
import { useToast } from '../components/Toast';

const INTERVAL = 20_000;

/** État visible dans l'onglet Fichiers : fichiers en route et dernière erreur par fichier. */
export interface InboxState {
  pending: { id: string; project_id: string; name: string; size: number; error?: string; progress?: boolean }[];
  checkedAt: number;
  error?: string;
}
let state: InboxState = { pending: [], checkedAt: 0 };
const listeners = new Set<() => void>();
function setState(next: Partial<InboxState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
export function useInboxState(): InboxState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}
let kick: (() => void) | null = null;
/** Relance tout de suite la récupération. */
export function checkInboxNow() {
  kick?.();
}

export function useClaudeInbox() {
  const backend = useBackend();
  const toast = useToast();
  const busy = useRef(false);

  useEffect(() => {
    if (!desktop || backend.mode !== 'supabase') return;
    const api = desktop;
    let stopped = false;

    const tick = async () => {
      if (busy.current || stopped) return;
      busy.current = true;
      try {
        const files = await backend.list('files');
        const pending: InboxState['pending'] = files.map((f: FileRow) => ({ id: f.id, project_id: f.project_id, name: f.name, size: f.size }));
        setState({ pending, checkedAt: Date.now(), error: undefined });
        if (!files.length) return;
        const projects = await backend.list('projects');
        const byId = new Map(projects.map((p: Project) => [p.id, p]));
        const urls: Record<string, string> = {};
        for (const f of files) {
          // un par un : un fichier encore absent ne doit pas bloquer les autres
          const one = await backend.fileUrls([f.path]).catch(() => ({}) as Record<string, string>);
          if (one[f.path]) urls[f.path] = one[f.path];
        }
        const mark = (id: string, patch: Partial<InboxState['pending'][number]>) =>
          setState({ pending: state.pending.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
        for (const f of files) {
          const p = byId.get(f.project_id);
          const url = urls[f.path];
          if (!p) continue;
          if (!url) {
            mark(f.id, { error: 'Le fichier n’est pas (encore) dans le cloud : l’envoi par Claude n’est peut-être pas terminé.' });
            continue;
          }
          mark(f.id, { progress: true, error: undefined });
          try {
            await api.download(url, `${projectFolder(p)}/${CLAUDE_SUBFOLDER}`, f.name);
          } catch (e) {
            mark(f.id, { progress: false, error: `Téléchargement impossible : ${(e as Error).message}` });
            continue; // on réessaiera
          }
          await backend.deleteFiles([f.path]).catch(() => undefined);
          await backend.remove('files', f.id).catch(() => undefined);
          setState({ pending: state.pending.filter((x) => x.id !== f.id) });
          toast(`${f.source === 'claude' ? 'Claude a ajouté' : 'Ajouté'} « ${f.name} » dans ${p.name}`, 'success');
        }
      } catch (e) {
        setState({ checkedAt: Date.now(), error: (e as Error).message || 'Connexion impossible' });
      } finally {
        busy.current = false;
      }
    };

    kick = () => void tick();
    void tick();
    const id = setInterval(() => void tick(), INTERVAL);
    return () => {
      stopped = true;
      kick = null;
      clearInterval(id);
    };
  }, [backend, toast]);
}
