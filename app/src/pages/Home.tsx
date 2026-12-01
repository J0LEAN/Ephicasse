import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, ListPlus, Plus, Search } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { linkHref, linkType } from '../lib/linkTypes';
import { NewProjectModal } from '../components/NewProjectModal';
import { ImportModal } from '../components/ImportModal';
import { TabIcon } from '../components/TabIcon';
import { useToast } from '../components/Toast';
import type { Project } from '../lib/types';

export function Home() {
  const backend = useBackend();
  const toast = useToast();
  const navigate = useNavigate();
  const { rows: projects, setRows: setProjects, loading } = useRows('projects', {}, { column: 'position' });
  const { rows: links } = useRows('project_links', {}, { column: 'position' });
  const { rows: tabs } = useRows('project_tabs', {}, { column: 'position' });
  const { rows: cards } = useRows('board_cards');
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter(
      (p) => p.archived === showArchived && (!q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)),
    );
  }, [projects, query, showArchived]);

  const archivedCount = projects.filter((p) => p.archived).length;

  /** Glisser-déposer : place le projet déplacé juste avant la case survolée. */
  const drop = async (target: Project) => {
    const dragged = projects.find((p) => p.id === dragId);
    setDragId(null);
    setOverId(null);
    if (!dragged || dragged.id === target.id) return;
    const list = visible.filter((p) => p.id !== dragged.id);
    const idx = list.findIndex((p) => p.id === target.id);
    const before = list[idx - 1]?.position ?? target.position - 1;
    const position = (before + target.position) / 2;
    setProjects((all) => all.map((p) => (p.id === dragged.id ? { ...p, position } : p)).sort((a, b) => a.position - b.position));
    try {
      await backend.update('projects', dragged.id, { position });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{showArchived ? 'Projets archivés' : 'Mes projets'}</h1>
          <p className="muted">
            {showArchived
              ? 'Ces projets sont masqués de l’accueil. Ouvrez-en un pour le désarchiver.'
              : 'Cliquez sur une case pour ouvrir le projet. Glissez les cases pour les réorganiser.'}
          </p>
        </div>
        <div className="header-actions">
          <label className="search">
            <Search size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un projet" />
          </label>
          {(archivedCount > 0 || showArchived) && (
            <button className="btn" onClick={() => setShowArchived((v) => !v)}>
              <Archive size={16} /> {showArchived ? 'Projets actifs' : `Archivés (${archivedCount})`}
            </button>
          )}
          <button className="btn" onClick={() => setImporting(true)}>
            <ListPlus size={16} /> Importer
          </button>
          <button className="btn primary" onClick={() => setCreating(true)}>
            <Plus size={16} /> Nouveau projet
          </button>
        </div>
      </header>

      <div className="project-grid">
        {visible.map((p) => {
          const pLinks = links.filter((l) => l.project_id === p.id);
          const pTabs = tabs.filter((t) => t.project_id === p.id);
          const pCards = cards.filter((c) => c.project_id === p.id);
          return (
            <div
              key={p.id}
              className={`project-tile ${dragId === p.id ? 'dragging' : ''} ${overId === p.id && dragId !== p.id ? 'drop-target' : ''}`}
              draggable={!query}
              onDragStart={(e) => {
                setDragId(p.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                setOverId(p.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                void drop(p);
              }}
              onClick={() => navigate(`/p/${p.id}`)}
              role="link"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && navigate(`/p/${p.id}`)}
            >
              <div className="tile-band" style={{ background: p.color }} />
              <div className="tile-body">
                <div className="tile-head">
                  <span className="tile-icon" style={{ background: `${p.color}1f` }}>
                    {p.icon}
                  </span>
                  <div className="tile-titles">
                    <h3 className="truncate">{p.name}</h3>
                  </div>
                </div>
                <div className="tile-links" onClick={(e) => e.stopPropagation()}>
                  {pLinks.slice(0, 6).map((l) => {
                    const t = linkType(l.kind);
                    const href = linkHref(l);
                    const Icon = t.icon;
                    return href ? (
                      <a
                        key={l.id}
                        className="tile-link"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${l.label || t.label} — ouvrir`}
                        style={{ color: t.color }}
                        draggable={false}
                      >
                        <Icon size={15} />
                      </a>
                    ) : null;
                  })}
                  {pLinks.length > 6 && <span className="tile-more">+{pLinks.length - 6}</span>}
                </div>
                <div className="tile-foot">
                  <div className="tile-tabs">
                    {pTabs.map((t) => (
                      <span key={t.id} title={t.title}>
                        <TabIcon kind={t.kind} size={13} />
                      </span>
                    ))}
                  </div>
                  {pCards.length > 0 && <span className="muted small">{pCards.length} carte{pCards.length > 1 ? 's' : ''}</span>}
                </div>
              </div>
            </div>
          );
        })}

        {!showArchived && !query && (
          <button className="project-tile new-tile" onClick={() => setCreating(true)}>
            <Plus size={22} />
            <span>Nouveau projet</span>
          </button>
        )}
      </div>

      {!loading && visible.length === 0 && query && <p className="muted center">Aucun projet ne correspond à « {query} ».</p>}

      {importing && <ImportModal onClose={() => setImporting(false)} />}

      {creating && (
        <NewProjectModal
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            navigate(`/p/${id}`);
          }}
        />
      )}
    </div>
  );
}
