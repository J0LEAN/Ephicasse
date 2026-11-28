import { useState } from 'react';
import { ExternalLink, MessageSquarePlus, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { linkHref, linkSubtitle } from '../lib/linkTypes';
import { formatDate, nextPosition } from '../lib/ops';
import type { Project, ProjectLink } from '../lib/types';
import { useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';

const KIND = 'claude_session' as const;

/** Onglet « Claude » : les conversations Claude liées au projet, rouvrables en un clic. */
export function ClaudeTab({ project }: { project: Project }) {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const { rows: links } = useRows('project_links', { project_id: project.id }, { column: 'position' });
  const sessions = links.filter((l) => l.kind === KIND).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const [url, setUrl] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);

  const add = async () => {
    const v = url.trim();
    if (!v) return;
    let parsed: URL;
    try {
      parsed = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      if (parsed.protocol !== 'https:') throw new Error();
    } catch {
      toast('Ce lien ne semble pas valide.', 'error');
      return;
    }
    if (sessions.some((s) => s.url === parsed.href)) {
      toast('Cette conversation est déjà enregistrée.');
      setUrl('');
      return;
    }
    await backend.insert('project_links', {
      project_id: project.id,
      kind: KIND,
      label: 'Conversation Claude',
      url: parsed.href,
      email: 'user',
      position: nextPosition(links),
    });
    setUrl('');
  };

  const startNew = () => {
    const others = links.filter((l) => l.kind !== KIND).map((l) => `- ${l.label} : ${linkSubtitle(l)}`);
    const prompt = [`Je travaille sur mon projet « ${project.name} » (géré dans Ephicasse).`, others.length ? `Ses liens :\n${others.join('\n')}` : '']
      .filter(Boolean)
      .join('\n\n');
    window.open(`https://claude.ai/new?q=${encodeURIComponent(prompt)}`, '_blank', 'noopener');
  };

  const rename = async (s: ProjectLink, label: string) => {
    setRenaming(null);
    if (label.trim() && label.trim() !== s.label) await backend.update('project_links', s.id, { label: label.trim() });
  };

  const remove = async (s: ProjectLink) => {
    if (await confirm({ title: 'Retirer cette conversation ?', message: s.label, confirmLabel: 'Retirer', danger: true })) {
      await backend.remove('project_links', s.id);
    }
  };

  return (
    <div className="claude-tab">
      <div className="claude-bar">
        <form
          className="claude-add"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Colle le lien d’une conversation Claude…" />
          <button className="btn" type="submit" disabled={!url.trim()}>
            <Plus size={15} /> Ajouter
          </button>
        </form>
        <button className="btn primary" onClick={startNew}>
          <MessageSquarePlus size={15} /> Nouvelle conversation
        </button>
      </div>

      {sessions.length === 0 ? (
        <div className="empty-state">
          <Sparkles size={28} className="claude-mark" />
          <h3>Aucune conversation pour l’instant</h3>
          <p>Colle ici le lien d’une conversation Claude. Une fois connecté, Claude ajoute aussi lui-même ses sessions sur ce projet.</p>
        </div>
      ) : (
        <ul className="session-list">
          {sessions.map((s) => {
            const href = linkHref({ ...s, kind: 'other' });
            return (
              <li key={s.id} className="session">
                <Sparkles size={18} className="claude-mark" />
                <div className="session-main">
                  {renaming === s.id ? (
                    <input
                      defaultValue={s.label}
                      autoFocus
                      onBlur={(e) => void rename(s, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        if (e.key === 'Escape') setRenaming(null);
                      }}
                    />
                  ) : (
                    <a href={href ?? undefined} target="_blank" rel="noopener noreferrer" className="truncate">
                      {s.label}
                    </a>
                  )}
                  <small className="muted">
                    {formatDate(s.created_at)}
                    {s.email === 'claude' && ' · ajoutée par Claude'}
                  </small>
                </div>
                <button className="icon-btn" aria-label="Renommer" onClick={() => setRenaming(s.id)}>
                  <Pencil size={14} />
                </button>
                <button className="icon-btn" aria-label="Retirer" onClick={() => void remove(s)}>
                  <Trash2 size={14} />
                </button>
                <a className="btn small" href={href ?? undefined} target="_blank" rel="noopener noreferrer">
                  Ouvrir <ExternalLink size={13} />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
