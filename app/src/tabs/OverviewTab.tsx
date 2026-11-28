import { useState } from 'react';
import { ExternalLink, LayoutGrid, Pencil, Plus, Share2, Trash2 } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { detectKind, LINK_TYPES, linkHref, linkSubtitle, linkType, normalizeUrl, safeHref } from '../lib/linkTypes';
import { nextPosition } from '../lib/ops';
import type { LinkKind, Project, ProjectLink, ProjectTab } from '../lib/types';
import { Modal, useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';

const VIEW_KEY = 'ephicasse.overviewView';

/** Vue graphique : le projet au centre, chaque accès rapide relié par un trait. */
function LinkGraph({
  project,
  links,
  onAdd,
  onEdit,
}: {
  project: Project;
  links: ProjectLink[];
  onAdd: () => void;
  onEdit: (l: ProjectLink) => void;
}) {
  const n = links.length + 1; // + la case « Ajouter »
  const pos = (i: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: 50 + 38 * Math.cos(a), y: 50 + 38 * Math.sin(a) };
  };
  return (
    <div className="graph">
      <svg className="graph-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => {
          const p = pos(i);
          const last = i === n - 1;
          return (
            <line
              key={i}
              x1={50}
              y1={50}
              x2={p.x}
              y2={p.y}
              stroke={last ? 'var(--border-strong)' : linkType(links[i].kind).color}
              strokeDasharray={last ? '4 4' : undefined}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              opacity={last ? 1 : 0.55}
            />
          );
        })}
      </svg>
      <div className="graph-center" style={{ borderColor: project.color, background: `linear-gradient(${project.color}1f, ${project.color}1f), var(--surface)` }}>
        <span className="graph-logo">{project.icon}</span>
        <strong className="truncate">{project.name}</strong>
      </div>
      {links.map((l, i) => {
        const t = linkType(l.kind);
        const Icon = t.icon;
        const href = linkHref(l);
        const p = pos(i);
        return (
          <div key={l.id} className="graph-node" style={{ left: `${p.x}%`, top: `${p.y}%`, borderColor: t.color }}>
            <a href={href ?? undefined} target="_blank" rel="noopener noreferrer" title={linkSubtitle(l)}>
              <span className="graph-icon" style={{ background: `${t.color}18`, color: t.color }}>
                <Icon size={20} />
              </span>
              <span className="truncate">{l.label || t.label}</span>
            </a>
            <button className="icon-btn graph-edit" aria-label="Modifier" onClick={() => onEdit(l)}>
              <Pencil size={12} />
            </button>
          </div>
        );
      })}
      <button className="graph-node graph-add" style={{ left: `${pos(n - 1).x}%`, top: `${pos(n - 1).y}%` }} onClick={onAdd}>
        <Plus size={18} /> Ajouter
      </button>
    </div>
  );
}

export function OverviewTab({ project }: { project: Project; tabs: ProjectTab[] }) {
  const backend = useBackend();
  const confirm = useConfirm();
  const { rows: links } = useRows('project_links', { project_id: project.id }, { column: 'position' });
  const [editing, setEditing] = useState<ProjectLink | 'new' | null>(null);
  const [view, setView] = useState<'cards' | 'graph'>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'graph' ? 'graph' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const changeView = (v: 'cards' | 'graph') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  };

  const removeLink = async (l: ProjectLink) => {
    if (await confirm({ title: 'Retirer ce lien ?', message: l.label || linkSubtitle(l), confirmLabel: 'Retirer', danger: true })) {
      await backend.remove('project_links', l.id);
    }
  };


  return (
    <div className="overview">
      <section>
        <div className="section-head">
          <h2>Accès rapides</h2>
          <span className="muted small">Un clic ouvre le lien dans un nouvel onglet</span>
          <span className="spacer" />
          <div className="segmented" role="group" aria-label="Affichage">
            <button className={view === 'cards' ? 'active' : ''} onClick={() => changeView('cards')}>
              <LayoutGrid size={14} /> Cases
            </button>
            <button className={view === 'graph' ? 'active' : ''} onClick={() => changeView('graph')}>
              <Share2 size={14} /> Vue graphique
            </button>
          </div>
        </div>
        {view === 'graph' ? (
          <LinkGraph project={project} links={links} onAdd={() => setEditing('new')} onEdit={setEditing} />
        ) : (
        <div className="link-grid">
          {links.map((l) => {
            const t = linkType(l.kind);
            const Icon = t.icon;
            const href = linkHref(l);
            return (
              <div key={l.id} className="link-tile">
                <a href={href ?? undefined} target="_blank" rel="noopener noreferrer" className="link-main" aria-disabled={!href}>
                  <span className="link-icon" style={{ background: `${t.color}18`, color: t.color }}>
                    <Icon size={22} />
                  </span>
                  <span className="link-text">
                    <strong className="truncate">{l.label || t.label}</strong>
                    <small className="muted truncate">{linkSubtitle(l) || 'Lien non renseigné'}</small>
                  </span>
                  <ExternalLink size={14} className="link-ext" />
                </a>
                <div className="link-actions">
                  <button className="icon-btn" aria-label="Modifier" onClick={() => setEditing(l)}>
                    <Pencil size={14} />
                  </button>
                  <button className="icon-btn" aria-label="Retirer" onClick={() => void removeLink(l)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
          <button className="link-tile link-add" onClick={() => setEditing('new')}>
            <Plus size={20} />
            <span>Ajouter un accès rapide</span>
            <small className="muted">Site web, boîte mail, Facebook, Play Store…</small>
          </button>
        </div>
        )}
      </section>


      {editing && (
        <LinkModal
          link={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (data) => {
            if (editing === 'new') {
              await backend.insert('project_links', { project_id: project.id, position: nextPosition(links), ...data });
            } else {
              await backend.update('project_links', editing.id, data);
            }
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function LinkModal({
  link,
  onClose,
  onSave,
}: {
  link: ProjectLink | null;
  onClose: () => void;
  onSave: (data: { kind: LinkKind; label: string; url: string; email: string | null }) => Promise<void>;
}) {
  const toast = useToast();
  const [kind, setKind] = useState<LinkKind>(link?.kind ?? 'website');
  const [label, setLabel] = useState(link?.label ?? '');
  const [url, setUrl] = useState(link?.url ?? '');
  const [email, setEmail] = useState(link?.email ?? '');
  const t = linkType(kind);
  const isEmail = kind === 'email';
  const valid = isEmail ? /.+@.+\..+/.test(email.trim()) && (!url.trim() || safeHref(url)) : Boolean(safeHref(url));

  const save = async () => {
    if (!valid) return;
    try {
      await onSave({
        kind,
        label: label.trim(),
        url: url.trim() ? normalizeUrl(url) : '',
        email: isEmail ? email.trim() : null,
      });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Modal
      title={link ? 'Modifier l’accès rapide' : 'Ajouter un accès rapide'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={!valid} onClick={() => void save()}>
            Enregistrer
          </button>
        </>
      }
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="field">
          <span>Type</span>
          <div className="kind-grid">
            {LINK_TYPES.map((lt) => {
              const Icon = lt.icon;
              return (
                <button
                  type="button"
                  key={lt.kind}
                  className={`kind-btn ${kind === lt.kind ? 'selected' : ''}`}
                  onClick={() => setKind(lt.kind)}
                >
                  <Icon size={18} style={{ color: lt.color }} />
                  <span>{lt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
        <label className="field">
          <span>Nom affiché (facultatif)</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t.label} />
        </label>
        {isEmail ? (
          <>
            <label className="field">
              <span>Adresse e-mail du projet</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.placeholder} />
            </label>
            <label className="field">
              <span>Lien de la boîte mail (facultatif)</span>
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://mail.ovh.net/… (webmail de votre hébergeur)" />
              <small className="muted">
                Laissez vide pour Gmail, Outlook, Yahoo ou Proton : Ephicasse ouvrira directement la bonne boîte. Sinon, collez l’adresse de
                votre webmail.
              </small>
            </label>
          </>
        ) : (
          <label className="field">
            <span>Adresse du lien</span>
            <input
              value={url}
              onChange={(e) => {
                const v = e.target.value;
                const k = detectKind(v);
                if (k === 'email') {
                  setEmail(v.trim());
                  setUrl('');
                } else setUrl(v);
                if (k && !link) setKind(k);
              }}
              placeholder={t.placeholder}
              autoFocus
            />
            <small className="muted">Collez simplement le lien : le type (Facebook, Play Store…) est reconnu tout seul.</small>
          </label>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
