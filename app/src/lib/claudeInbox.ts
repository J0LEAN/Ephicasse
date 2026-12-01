// Range sur le PC les fichiers que Claude a déposés dans le cloud.
// Claude (dans une session cloud) envoie ses créations dans Supabase Storage ;
// l'app PC les télécharge dans Documents/Ephicasse/<Projet>/Claude/, puis les
// efface du cloud : au final, tout vit sur l'ordinateur.
import { useEffect, useRef } from 'react';
import { useBackend } from './hooks';
import { CLAUDE_SUBFOLDER, desktop, projectFolder } from './desktop';
import type { FileRow, Project } from './types';
import { useToast } from '../components/Toast';

const INTERVAL = 20_000;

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
        if (!files.length) return;
        const projects = await backend.list('projects');
        const byId = new Map(projects.map((p: Project) => [p.id, p]));
        const urls = await backend.fileUrls(files.map((f: FileRow) => f.path));
        for (const f of files) {
          const p = byId.get(f.project_id);
          const url = urls[f.path];
          if (!p || !url) continue;
          try {
            await api.download(url, `${projectFolder(p)}/${CLAUDE_SUBFOLDER}`, f.name);
          } catch {
            continue; // envoi pas encore terminé : on réessaiera
          }
          await backend.deleteFiles([f.path]).catch(() => undefined);
          await backend.remove('files', f.id).catch(() => undefined);
          toast(`${f.source === 'claude' ? 'Claude a ajouté' : 'Ajouté'} « ${f.name} » dans ${p.name}`, 'success');
        }
      } catch {
        /* hors ligne : prochain essai */
      } finally {
        busy.current = false;
      }
    };

    void tick();
    const id = setInterval(() => void tick(), INTERVAL);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [backend, toast]);
}
