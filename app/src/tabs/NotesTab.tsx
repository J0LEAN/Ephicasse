import { useEffect, useRef, useState } from 'react';
import { useBackend, useDebounced } from '../lib/hooks';
import type { ProjectTab } from '../lib/types';

export function NotesTab({ tab }: { tab: ProjectTab }) {
  const backend = useBackend();
  const remote = tab.config.content ?? '';
  const [text, setText] = useState(remote);
  const [status, setStatus] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const debounced = useDebounced(text, 700);
  const lastSaved = useRef(remote);
  const focused = useRef(false);

  // Contenu modifié ailleurs (ex : par Claude) : on l'affiche si on n'est pas en train d'écrire
  useEffect(() => {
    if (!focused.current && remote !== lastSaved.current) {
      lastSaved.current = remote;
      setText(remote);
    }
  }, [remote]);

  useEffect(() => {
    if (debounced === lastSaved.current) {
      setStatus((s) => (s === 'dirty' ? 'saved' : s));
      return;
    }
    setStatus('saving');
    lastSaved.current = debounced;
    backend
      .update('project_tabs', tab.id, { config: { ...tab.config, content: debounced } })
      .then(() => setStatus('saved'))
      .catch(() => setStatus('dirty'));
  }, [debounced, backend, tab.id, tab.config]);

  return (
    <div className="notes">
      <div className="toolbar">
        <span className="muted small">
          {status === 'saving' ? 'Enregistrement…' : status === 'dirty' ? 'Non enregistré — vérifiez la connexion' : 'Enregistré automatiquement'}
        </span>
      </div>
      <textarea
        className="notes-area"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setStatus('dirty');
        }}
        onFocus={() => (focused.current = true)}
        onBlur={() => (focused.current = false)}
        placeholder="Idées, comptes-rendus, to-do… Claude peut aussi écrire ici."
        spellCheck
      />
    </div>
  );
}
