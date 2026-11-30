import { useMemo, useState } from 'react';
import { Bell, CalendarClock, CalendarPlus, Check, Copy, ExternalLink, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { linkType } from '../lib/linkTypes';
import { loadConfig } from '../lib/config';
import type { FileRow, Project, ScheduledPost } from '../lib/types';
import { NETWORKS, PublishModal, formatWhen, toLocalInput } from '../components/PublishModal';
import { useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';
import { fileCategory } from '../tabs/FilesTab';
import postsSql from '../../../supabase/migrations/20261129100000_scheduled_posts.sql?raw';

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const diff = Math.round((new Date(d.toDateString()).getTime() - new Date(today.toDateString()).getTime()) / 86_400_000);
  if (diff === 0) return 'Aujourd’hui';
  if (diff === 1) return 'Demain';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Fichier .ics : la publication s'ajoute à l'agenda du téléphone, avec un rappel à l'heure prévue. */
function downloadIcs(post: ScheduledPost, project?: Project) {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(post.scheduled_at);
  const end = new Date(start.getTime() + 15 * 60_000);
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => `\\${m}`);
  const nets = post.networks.map((id) => NETWORKS.find((n) => n.id === id)?.label ?? id).join(', ');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ephicasse//Publications//FR',
    'BEGIN:VEVENT',
    `UID:${post.id}@ephicasse`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`Publier : ${post.title || 'vidéo'}${project ? ` (${project.name})` : ''}`)}`,
    `DESCRIPTION:${esc(`Réseaux : ${nets}\n\nOuvre Ephicasse → Publications.`)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Publication à faire',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `publication-${start.toISOString().slice(0, 10)}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function NetworkIcons({ ids }: { ids: string[] }) {
  return (
    <span className="net-icons">
      {ids.map((id) => {
        const n = NETWORKS.find((x) => x.id === id);
        if (!n) return null;
        const t = linkType(n.kind);
        const Icon = t.icon;
        return (
          <span key={id} title={n.label} style={{ color: t.color }}>
            <Icon size={14} />
          </span>
        );
      })}
    </span>
  );
}

export function Planning() {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const { rows: posts, error } = useRows('scheduled_posts', {}, { column: 'scheduled_at' });
  const { rows: projects } = useRows('projects', { archived: false }, { column: 'position' });
  const { rows: files } = useRows('files');
  const [open, setOpen] = useState<ScheduledPost | null>(null);
  const [creating, setCreating] = useState<{ project: Project; file: FileRow | null } | null>(null);
  const [newProject, setNewProject] = useState('');
  const [newFile, setNewFile] = useState('');
  const [copied, setCopied] = useState(false);
  const [notif, setNotif] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');

  const projectOf = (id: string) => projects.find((p) => p.id === id);
  const fileOf = (id: string | null) => (id ? files.find((f) => f.id === id) ?? null : null);
  const now = Date.now();
  const planned = posts.filter((p) => p.status === 'planned');
  const due = planned.filter((p) => Date.parse(p.scheduled_at) <= now);
  const upcoming = planned.filter((p) => Date.parse(p.scheduled_at) > now);
  const published = posts.filter((p) => p.status === 'published').reverse().slice(0, 20);

  const groups = useMemo(() => {
    const m = new Map<string, ScheduledPost[]>();
    for (const p of upcoming) {
      const k = dayLabel(p.scheduled_at);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()];
  }, [upcoming]);

  const tableMissing = !!error && /scheduled_posts|schema cache|does not exist/i.test(error);
  const ref = (loadConfig()?.supabaseUrl ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i)?.[1];

  const projectVideos = files.filter((f) => f.project_id === newProject && fileCategory(f) === 'video');

  const reschedule = async (p: ScheduledPost, value: string) => {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return;
    await backend.update('scheduled_posts', p.id, { scheduled_at: d.toISOString() });
    toast(`Déplacée ${formatWhen(d.toISOString())}`, 'success');
  };

  const remove = async (p: ScheduledPost) => {
    if (await confirm({ title: 'Supprimer cette publication ?', message: p.title || 'Publication', confirmLabel: 'Supprimer', danger: true })) {
      await backend.remove('scheduled_posts', p.id);
    }
  };

  const Row = ({ p, late }: { p: ScheduledPost; late?: boolean }) => {
    const proj = projectOf(p.project_id);
    const f = fileOf(p.file_id);
    return (
      <li className={`post-row ${late ? 'late' : ''} ${p.status === 'published' ? 'published' : ''}`}>
        <span className="post-time">{late || p.status === 'published' ? dayLabel(p.scheduled_at) + ' · ' : ''}{time(p.scheduled_at)}</span>
        {proj && (
          <span className="side-project-icon" style={{ background: proj.color }} title={proj.name}>
            {proj.icon}
          </span>
        )}
        <button className="post-main" onClick={() => setOpen(p)}>
          <strong className="truncate">
            {p.created_by === 'claude' && <Sparkles size={12} className="claude-mark" />} {p.title || p.description.slice(0, 60) || 'Sans titre'}
          </strong>
          <small className="muted truncate">
            {proj?.name ?? 'Projet supprimé'}
            {f ? ` · ${f.name}` : p.file_id ? ' · vidéo supprimée' : ''}
          </small>
        </button>
        <NetworkIcons ids={p.networks} />
        {p.status === 'planned' && (
          <>
            <input
              type="datetime-local"
              className="when-input small"
              defaultValue={toLocalInput(new Date(p.scheduled_at))}
              onBlur={(e) => e.target.value !== toLocalInput(new Date(p.scheduled_at)) && void reschedule(p, e.target.value)}
              aria-label="Changer la date"
            />
            <button className="icon-btn" title="Ajouter à mon agenda (rappel)" onClick={() => downloadIcs(p, proj)}>
              <CalendarPlus size={15} />
            </button>
          </>
        )}
        <button className="icon-btn" title="Supprimer" onClick={() => void remove(p)}>
          <Trash2 size={15} />
        </button>
        {p.status === 'planned' && (
          <button className={`btn small ${late ? 'primary' : ''}`} onClick={() => setOpen(p)}>
            Publier
          </button>
        )}
      </li>
    );
  };

  const openProject = open ? projectOf(open.project_id) : undefined;

  return (
    <div className="page planning">
      <header className="page-header">
        <div>
          <h1>Publications</h1>
        </div>
        <span className="spacer" />
        {notif === 'default' && (
          <button
            className="btn"
            onClick={async () => setNotif(await Notification.requestPermission())}
            title="Une notification s'affiche à l'heure prévue quand Ephicasse est ouvert"
          >
            <Bell size={15} /> Activer les rappels
          </button>
        )}
      </header>

      {tableMissing ? (
        <section className="panel">
          <h2>Une étape avant de programmer</h2>
          <p>Ton cloud Supabase a besoin d’une nouvelle table pour garder tes publications. À faire une seule fois :</p>
          <ol className="steps">
            <li>
              <button
                className="btn small"
                onClick={async () => {
                  await navigator.clipboard.writeText(postsSql);
                  setCopied(true);
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copié' : 'Copier le script'}
              </button>
            </li>
            <li>
              Colle-le dans le{' '}
              <a href={ref ? `https://supabase.com/dashboard/project/${ref}/sql/new` : 'https://supabase.com/dashboard'} target="_blank" rel="noopener noreferrer">
                SQL Editor <ExternalLink size={12} />
              </a>{' '}
              et clique sur <em>Run</em>.
            </li>
            <li>Recharge cette page.</li>
          </ol>
        </section>
      ) : (
        <>
          <section className="panel post-new">
            <CalendarClock size={18} />
            <select value={newProject} onChange={(e) => { setNewProject(e.target.value); setNewFile(''); }}>
              <option value="">Projet…</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.icon} {p.name}
                </option>
              ))}
            </select>
            <select value={newFile} onChange={(e) => setNewFile(e.target.value)} disabled={!newProject}>
              <option value="">{projectVideos.length ? 'Vidéo…' : 'Sans vidéo'}</option>
              {projectVideos.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <button
              className="btn primary"
              disabled={!newProject}
              onClick={() => {
                const project = projectOf(newProject);
                if (project) setCreating({ project, file: fileOf(newFile) });
              }}
            >
              <Plus size={15} /> Programmer une publication
            </button>
          </section>

          {due.length > 0 && (
            <section>
              <h2 className="post-group late">À publier maintenant</h2>
              <ul className="post-list">
                {due.map((p) => (
                  <Row key={p.id} p={p} late />
                ))}
              </ul>
            </section>
          )}

          {groups.map(([label, list]) => (
            <section key={label}>
              <h2 className="post-group">{label}</h2>
              <ul className="post-list">
                {list.map((p) => (
                  <Row key={p.id} p={p} />
                ))}
              </ul>
            </section>
          ))}

          {!planned.length && (
            <div className="empty-state">
              <CalendarClock size={28} />
              <h3>Rien de programmé</h3>
              <p>
                Choisis un projet et une vidéo ci-dessus, ou ouvre une vidéo dans l’onglet Fichiers puis « Publier sur les réseaux » →
                « Programmer… ». Claude peut aussi programmer des publications pour toi.
              </p>
            </div>
          )}

          {published.length > 0 && (
            <details className="details">
              <summary>Déjà publiées ({published.length})</summary>
              <ul className="post-list">
                {published.map((p) => (
                  <Row key={p.id} p={p} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {open && openProject && (
        <PublishModal key={open.id} project={openProject} file={fileOf(open.file_id)} post={open} onClose={() => setOpen(null)} />
      )}
      {creating && <PublishModal project={creating.project} file={creating.file} onClose={() => setCreating(null)} startScheduling />}
    </div>
  );
}
