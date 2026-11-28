import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Cloud, HardDrive, LayoutGrid, Plus, Settings as SettingsIcon, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useBackend, useRows } from '../lib/hooks';
import { NewProjectModal } from './NewProjectModal';

export function Layout() {
  const backend = useBackend();
  const navigate = useNavigate();
  const { rows: projects } = useRows('projects', { archived: false }, { column: 'position' });
  const [creating, setCreating] = useState(false);

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src="./icon.svg" alt="" width={28} height={28} />
          <span>Ephicasse</span>
        </div>

        <nav className="side-nav">
          <NavLink to="/" end className="side-link">
            <LayoutGrid size={17} /> Mes projets
          </NavLink>
        </nav>

        <div className="side-section">
          <div className="side-section-title">
            <span>Projets</span>
            <button className="icon-btn" aria-label="Nouveau projet" title="Nouveau projet" onClick={() => setCreating(true)}>
              <Plus size={16} />
            </button>
          </div>
          <div className="side-projects">
            {projects.map((p) => (
              <NavLink key={p.id} to={`/p/${p.id}`} className="side-link side-project">
                <span className="side-project-icon" style={{ background: p.color }}>
                  {p.icon}
                </span>
                <span className="truncate">{p.name}</span>
              </NavLink>
            ))}
            {!projects.length && <p className="side-empty">Aucun projet pour l'instant.</p>}
          </div>
        </div>

        <div className="side-bottom">
          <Link to="/settings?s=claude" className="side-link side-claude">
            <Sparkles size={17} /> Connecter Claude
          </Link>
          <NavLink to="/settings" className="side-link" end>
            <SettingsIcon size={17} /> Paramètres
          </NavLink>
          <div className="mode-badge" title={backend.mode === 'local' ? 'Données stockées dans ce navigateur' : 'Données dans votre cloud Supabase'}>
            {backend.mode === 'local' ? <HardDrive size={14} /> : <Cloud size={14} />}
            <span className="truncate">{backend.mode === 'local' ? 'Mode local' : backend.userEmail ?? 'Cloud'}</span>
          </div>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>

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
