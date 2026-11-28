import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useBackend, usePoints, useRows } from '../lib/hooks';
import { LINK_TYPES, linkHref, linkSubtitle, linkType, normalizeUrl, safeHref } from '../lib/linkTypes';
import { nextPosition, formatBytes, formatDate } from '../lib/ops';
import { aggregate, formatValue } from '../lib/metrics';
import type { LinkKind, Project, ProjectLink, ProjectTab } from '../lib/types';
import { Modal, useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';
import { TabIcon } from '../components/TabIcon';

export function OverviewTab({ project, tabs }: { project: Project; tabs: ProjectTab[] }) {
  const backend = useBackend();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { rows: links } = useRows('project_links', { project_id: project.id }, { column: 'position' });
  const { rows: cards } = useRows('board_cards', { project_id: project.id });
  const { rows: columns } = useRows('board_columns', { project_id: project.id }, { column: 'position' });
  const { rows: metrics } = useRows('metrics', { project_id: project.id }, { column: 'created_at' });
  const { points } = usePoints(metrics.map((m) => m.id));
  const { rows: files } = useRows('files', { project_id: project.id }, { column: 'created_at', ascending: false });
  const [editing, setEditing] = useState<ProjectLink | 'new' | null>(null);

  const removeLink = async (l: ProjectLink) => {
    if (await confirm({ title: 'Retirer ce lien ?', message: l.label || linkSubtitle(l), confirmLabel: 'Retirer', danger: true })) {
      await backend.remove('project_links', l.id);
    }
  };

  const claudeCards = cards.filter((c) => c.created_by === 'claude').length;
  const claudeFiles = files.filter((f) => f.source === 'claude').length;
  const boards = tabs.filter((t) => t.kind === 'board');

  return (
    <div className="overview">
      <section>
        <div className="section-head">
          <h2>Accès rapides</h2>
          <span className="muted small">Un clic ouvre le lien dans un nouvel onglet</span>
        </div>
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
      </section>

      <div className="overview-grid">
        {boards.map((b) => {
          const cols = columns.filter((c) => c.tab_id === b.id);
          const bc = cards.filter((c) => c.tab_id === b.id);
          return (
            <section key={b.id} className="panel clickable" onClick={() => navigate(`/p/${project.id}/${b.id}`)}>
              <div className="panel-head">
                <TabIcon kind="board" /> <h3>{b.title}</h3>
              </div>
              <div className="col-summary">
                {cols.map((c) => (
                  <div key={c.id} className="col-summary-row">
                    <span className="truncate">{c.title}</span>
                    <strong>{bc.filter((x) => x.column_id === c.id).length}</strong>
                  </div>
                ))}
                {!cols.length && <p className="muted small">Tableau vide</p>}
              </div>
            </section>
          );
        })}

        {metrics.length > 0 && (
          <section className="panel clickable" onClick={() => {
            const d = tabs.find((t) => t.kind === 'dashboard');
            if (d) navigate(`/p/${project.id}/${d.id}`);
          }}>
            <div className="panel-head">
              <TabIcon kind="dashboard" /> <h3>Derniers chiffres</h3>
            </div>
            <div className="col-summary">
              {metrics.slice(0, 5).map((m) => (
                <div key={m.id} className="col-summary-row">
                  <span className="truncate">{m.name}</span>
                  <strong>{formatValue(aggregate(points.filter((p) => p.metric_id === m.id), 'last'), m)}</strong>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="panel">
          <div className="panel-head">
            <TabIcon kind="files" /> <h3>Fichiers récents</h3>
          </div>
          <div className="col-summary">
            {files.slice(0, 5).map((f) => (
              <div key={f.id} className="col-summary-row">
                <span className="truncate">
                  {f.source === 'claude' && <Sparkles size={12} className="claude-mark" />} {f.name}
                </span>
                <span className="muted small">{formatBytes(f.size)}</span>
              </div>
            ))}
            {!files.length && <p className="muted small">Aucun fichier pour l’instant.</p>}
          </div>
        </section>

        <section className="panel panel-claude">
          <div className="panel-head">
            <Sparkles size={16} /> <h3>Claude sur ce projet</h3>
          </div>
          <p className="small">
            {claudeCards || claudeFiles
              ? `Claude a créé ${claudeCards} carte${claudeCards > 1 ? 's' : ''} et ${claudeFiles} fichier${claudeFiles > 1 ? 's' : ''}.`
              : 'Connectez Claude pour qu’il crée des cartes, remplisse vos dashboards et dépose ses créations ici.'}
          </p>
          <p className="muted small">
            Exemple : « Dans le projet <em>{project.name}</em>, crée les cartes pour préparer le lancement et ajoute les visites de la semaine au
            dashboard. »
          </p>
          <button className="btn small" onClick={() => navigate('/settings?s=claude')}>
            Comment connecter Claude
          </button>
        </section>
      </div>

      <p className="muted small">Projet créé le {formatDate(project.created_at)}.</p>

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
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t.placeholder} />
          </label>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
