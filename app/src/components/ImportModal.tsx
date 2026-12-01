import { useMemo, useState } from 'react';
import { useBackend } from '../lib/hooks';
import { createProject } from '../lib/ops';
import { detectKind, linkType, normalizeUrl } from '../lib/linkTypes';
import { Modal } from './Modal';
import { useToast } from './Toast';

const COLORS = ['#257de0', '#e1306c', '#00a173', '#f2a600', '#6a4ce2', '#ec4647', '#0a66c2'];

interface Parsed {
  name: string;
  links: { kind: ReturnType<typeof detectKind>; value: string }[];
}

/**
 * Une ligne = un projet : « Nom : lien, lien, e-mail… » (les liens sont facultatifs).
 * Les types de liens (TikTok, Facebook, site…) sont reconnus tout seuls.
 */
export function parseImport(text: string): Parsed[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^:]+?)\s*:\s+(.*)$/) ?? line.match(/^([^:]+?)\s*:\s*$/);
      const name = (m ? m[1] : line).replace(/^[-•*]\s*/, '').trim();
      const rest = m ? m[2] ?? '' : '';
      const links = rest
        .split(/[\s,;]+/)
        .map((v) => v.trim())
        .filter((v) => v.includes('.'))
        .map((value) => ({ kind: detectKind(value), value }));
      return { name, links };
    })
    .filter((p) => p.name);
}

export function ImportModal({ onClose }: { onClose: () => void }) {
  const backend = useBackend();
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => parseImport(text), [text]);

  const run = async () => {
    setBusy(true);
    try {
      for (const [i, p] of parsed.entries()) {
        const project = await createProject(backend, {
          name: p.name,
          description: '',
          icon: '📁',
          color: COLORS[i % COLORS.length],
          tabs: ['board', 'dashboard', 'vault', 'files'],
        });
        for (const [j, l] of p.links.entries()) {
          const kind = l.kind ?? 'website';
          await backend.insert('project_links', {
            project_id: project.id,
            kind,
            label: linkType(kind).label,
            url: kind === 'email' && !l.value.includes('/') ? '' : normalizeUrl(l.value),
            email: kind === 'email' && !l.value.includes('/') ? l.value.replace(/^mailto:/, '') : null,
            position: j + 1,
          });
        }
      }
      toast(`${parsed.length} projet${parsed.length > 1 ? 's' : ''} créé${parsed.length > 1 ? 's' : ''}`, 'success');
      onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Importer des projets"
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={!parsed.length || busy} onClick={() => void run()}>
            {busy ? 'Création…' : `Créer ${parsed.length || ''} projet${parsed.length > 1 ? 's' : ''}`}
          </button>
        </>
      }
    >
      <p className="muted small">Un projet par ligne. Ajoute ses liens après « : » si tu veux.</p>
      <textarea
        rows={7}
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Bambineuro : tiktok.com/@bambineuro\nLe Vestiaire\nPimpr'}
        style={{ width: '100%' }}
      />
      {parsed.length > 0 && (
        <ul className="import-preview">
          {parsed.map((p, i) => (
            <li key={i}>
              <strong>{p.name}</strong>
              {p.links.map((l, j) => {
                const t = linkType(l.kind ?? 'website');
                const Icon = t.icon;
                return (
                  <span key={j} className="import-link" style={{ color: t.color }} title={l.value}>
                    <Icon size={13} /> {t.label}
                  </span>
                );
              })}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
