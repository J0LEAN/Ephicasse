import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { addTab, deleteProject, deleteTab, SINGLE_TABS, TAB_DEFAULT_TITLES, TAB_DESCRIPTIONS } from '../lib/ops';
import type { Project, ProjectTab, TabKind } from '../lib/types';
import { TabIcon } from '../components/TabIcon';
import { useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';
import { EditProjectModal } from '../components/EditProjectModal';
import { OverviewTab } from '../tabs/OverviewTab';
import { BoardTab } from '../tabs/BoardTab';
import { DashboardTab } from '../tabs/DashboardTab';
import { VaultTab } from '../tabs/VaultTab';
import { FilesTab } from '../tabs/FilesTab';
import { NotesTab } from '../tabs/NotesTab';
import { ClaudeTab } from '../tabs/ClaudeTab';

const ADDABLE: TabKind[] = ['board', 'dashboard', 'vault', 'files', 'notes'];

export function ProjectPage() {
  const { projectId = '', tabId } = useParams();
  const backend = useBackend();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { rows: projectRows, loading } = useRows('projects', { id: projectId });
  const { rows: tabs } = useRows('project_tabs', { project_id: projectId }, { column: 'position' });
  const project = projectRows[0];
  const [menu, setMenu] = useState<'add' | 'project' | null>(null);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  if (loading) return <div className="page muted">Chargement…</div>;
  if (!project) {
    return (
      <div className="page">
        <h1>Projet introuvable</h1>
        <button className="btn" onClick={() => navigate('/')}>
          Retour à mes projets
        </button>
      </div>
    );
  }

  const activeTab = tabs.find((t) => t.id === tabId) ?? null;

  const onAdd = async (kind: TabKind) => {
    setMenu(null);
    try {
      const tab = await addTab(backend, project.id, kind);
      navigate(`/p/${project.id}/${tab.id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const onDeleteTab = async (tab: ProjectTab) => {
    const what =
      tab.kind === 'board'
        ? 'Toutes les colonnes et cartes de ce tableau seront supprimées.'
        : tab.kind === 'dashboard'
          ? 'Les widgets de ce dashboard seront supprimés (vos données chiffrées restent disponibles).'
          : tab.kind === 'notes'
            ? 'Le contenu de ces notes sera supprimé.'
            : 'L’onglet sera masqué. Vos éléments restent enregistrés et réapparaîtront si vous rouvrez cet onglet.';
    const ok = await confirm({ title: `Supprimer l’onglet « ${tab.title} » ?`, message: what, confirmLabel: 'Supprimer', danger: true });
    if (!ok) return;
    await deleteTab(backend, tab);
    if (tab.id === tabId) navigate(`/p/${project.id}`);
  };

  const rename = async (tab: ProjectTab, title: string) => {
    setRenaming(null);
    if (title.trim() && title.trim() !== tab.title) await backend.update('project_tabs', tab.id, { title: title.trim() });
  };

  const toggleArchive = async () => {
    setMenu(null);
    await backend.update('projects', project.id, { archived: !project.archived });
    toast(project.archived ? 'Projet désarchivé' : 'Projet archivé — il est masqué de l’accueil', 'success');
  };

  const onDeleteProject = async () => {
    setMenu(null);
    const ok = await confirm({
      title: `Supprimer « ${project.name} » ?`,
      message: 'Tout sera supprimé définitivement : liens, cartes, dashboards, mots de passe et fichiers de ce projet.',
      confirmLabel: 'Supprimer définitivement',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteProject(backend, project);
      toast('Projet supprimé', 'success');
      navigate('/');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div className="page project-page">
      <header className="project-header">
        <span className="project-icon" style={{ background: `${project.color}22`, borderColor: project.color }}>
          {project.icon}
        </span>
        <div className="project-titles">
          <h1>
            {project.name}
            {project.archived && <span className="pill">Archivé</span>}
          </h1>
        </div>
        <div className="header-actions" ref={menu === 'project' ? menuRef : undefined}>
          <button className="btn" onClick={() => setEditing(true)}>
            <Pencil size={15} /> Modifier
          </button>
          <div className="menu-anchor">
            <button className="icon-btn bordered" aria-label="Plus d’actions" onClick={() => setMenu(menu === 'project' ? null : 'project')}>
              <MoreHorizontal size={18} />
            </button>
            {menu === 'project' && (
              <div className="menu menu-right">
                <button onClick={toggleArchive}>
                  {project.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                  {project.archived ? 'Désarchiver' : 'Archiver'}
                </button>
                <button className="danger" onClick={onDeleteProject}>
                  <Trash2 size={15} /> Supprimer le projet
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <nav className="tabbar" aria-label="Onglets du projet">
        <button className={`tab ${!activeTab && tabId !== 'claude' ? 'active' : ''}`} onClick={() => navigate(`/p/${project.id}`)}>
          <TabIcon kind="overview" size={15} /> Vue d’ensemble
        </button>
        <button className={`tab ${tabId === 'claude' ? 'active' : ''}`} onClick={() => navigate(`/p/${project.id}/claude`)}>
          <TabIcon kind="claude" size={15} /> Claude
        </button>
        {tabs.map((t) => (
          <div
            key={t.id}
            className={`tab ${activeTab?.id === t.id ? 'active' : ''}`}
            onClick={() => navigate(`/p/${project.id}/${t.id}`)}
            onDoubleClick={() => setRenaming(t.id)}
            title="Double-cliquez pour renommer"
            role="tab"
          >
            <TabIcon kind={t.kind} size={15} />
            {renaming === t.id ? (
              <input
                className="tab-rename"
                defaultValue={t.title}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => void rename(t, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setRenaming(null);
                }}
              />
            ) : (
              <span>{t.title}</span>
            )}
            <button
              className="tab-close"
              aria-label={`Supprimer l’onglet ${t.title}`}
              onClick={(e) => {
                e.stopPropagation();
                void onDeleteTab(t);
              }}
            >
              <X size={13} />
            </button>
          </div>
        ))}
        <div className="menu-anchor" ref={menu === 'add' ? menuRef : undefined}>
          <button className="tab tab-add" onClick={() => setMenu(menu === 'add' ? null : 'add')}>
            <Plus size={15} /> Ouvrir un onglet
          </button>
          {menu === 'add' && (
            <div className="menu menu-wide">
              {ADDABLE.map((k) => {
                const disabled = SINGLE_TABS.includes(k) && tabs.some((t) => t.kind === k);
                return (
                  <button key={k} disabled={disabled} onClick={() => void onAdd(k)}>
                    <TabIcon kind={k} size={16} />
                    <span className="menu-text">
                      <strong>{TAB_DEFAULT_TITLES[k]}</strong>
                      <small className="muted">{disabled ? 'Déjà ouvert dans ce projet' : TAB_DESCRIPTIONS[k]}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      <section className="tab-content">
        {tabId === 'claude' ? <ClaudeTab project={project} /> : <TabContent project={project} tab={activeTab} tabs={tabs} />}
      </section>

      {editing && <EditProjectModal project={project} onClose={() => setEditing(false)} />}
    </div>
  );
}

function TabContent({ project, tab, tabs }: { project: Project; tab: ProjectTab | null; tabs: ProjectTab[] }) {
  if (!tab) return <OverviewTab project={project} tabs={tabs} />;
  switch (tab.kind) {
    case 'board':
      return <BoardTab key={tab.id} project={project} tab={tab} />;
    case 'dashboard':
      return <DashboardTab key={tab.id} project={project} tab={tab} />;
    case 'vault':
      return <VaultTab key={tab.id} project={project} />;
    case 'files':
      return <FilesTab key={tab.id} project={project} />;
    case 'notes':
      return <NotesTab key={tab.id} tab={tab} />;
  }
}
