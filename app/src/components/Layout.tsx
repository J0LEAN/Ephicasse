import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { CalendarClock, Cloud, Download, RefreshCw, HardDrive, LayoutGrid, Plus, Settings as SettingsIcon, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useToast } from './Toast';
import { Modal } from './Modal';
import { applyUpdate, isIOS, promptInstall, useAppStatus } from '../lib/appUpdate';
import { useBackend, useRows } from '../lib/hooks';
import { NewProjectModal } from './NewProjectModal';

export function Layout() {
  const backend = useBackend();
  const navigate = useNavigate();
  const { rows: projects } = useRows('projects', { archived: false }, { column: 'position' });
  const [creating, setCreating] = useState(false);
  const dueCount = usePublishReminders();
  const app = useAppStatus();
  const [iosHelp, setIosHelp] = useState(false);
  const showInstall = !app.installed && (app.canInstall || isIOS());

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
          <NavLink to="/planning" className="side-link">
            <CalendarClock size={17} /> Publications
            {dueCount > 0 && <span className="side-badge">{dueCount}</span>}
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
          {showInstall && (
            <button className="side-link side-install" onClick={() => (app.canInstall ? void promptInstall() : setIosHelp(true))}>
              <Download size={17} /> Installer l’app
            </button>
          )}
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
        {app.updateReady && (
          <div className="update-banner">
            <RefreshCw size={15} /> Une nouvelle version d’Ephicasse est disponible.
            <button className="btn small primary" onClick={applyUpdate}>
              Mettre à jour
            </button>
          </div>
        )}
        <Outlet />
      </main>

      {iosHelp && (
        <Modal title="Installer Ephicasse" onClose={() => setIosHelp(false)} size="sm">
          <ol className="steps">
            <li>
              Dans Safari, touche le bouton <strong>Partager</strong> (carré avec une flèche).
            </li>
            <li>
              Choisis <strong>Sur l’écran d’accueil</strong>, puis <strong>Ajouter</strong>.
            </li>
          </ol>
          <p className="muted small">Ephicasse s’ouvre alors comme une app et se met à jour toute seule.</p>
        </Modal>
      )}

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

const NOTIFIED_KEY = 'ephicasse.notifiedPosts';

/** Rappels : à l'heure prévue, un message (et une notification si autorisée) invite à publier. */
function usePublishReminders(): number {
  const navigate = useNavigate();
  const toast = useToast();
  const { rows: posts } = useRows('scheduled_posts', { status: 'planned' });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const due = posts.filter((p) => Date.parse(p.scheduled_at) <= now);

  useEffect(() => {
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? '[]') as string[];
    } catch {
      /* ignore */
    }
    const fresh = due.filter((p) => !seen.includes(p.id));
    if (!fresh.length) return;
    for (const p of fresh) {
      const title = p.title || 'Publication';
      toast(`C’est l’heure de publier « ${title} » — ouvre Publications`, 'success');
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const n = new Notification('Ephicasse — à publier', { body: title, tag: p.id });
        n.onclick = () => {
          window.focus();
          navigate('/planning');
        };
      }
    }
    try {
      localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...seen, ...fresh.map((p) => p.id)].slice(-200)));
    } catch {
      /* ignore */
    }
  }, [due, navigate, toast]);

  return due.length;
}
