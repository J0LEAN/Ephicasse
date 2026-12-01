import { useEffect, useMemo, useRef, useState } from 'react';
import { desktop } from '../lib/desktop';
import { CalendarClock, Check, CheckCircle2, ChevronDown, ChevronUp, Copy, Download, ExternalLink, Share2 } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { linkType } from '../lib/linkTypes';
import type { FileRow, LinkKind, Project, ScheduledPost } from '../lib/types';
import { Modal } from './Modal';
import { useToast } from './Toast';

/** Publication assistée : on écrit une fois, Ephicasse prépare le texte de chaque réseau et ouvre sa page d'envoi. */

interface Network {
  id: string;
  kind: LinkKind; // pour l'icône et la couleur
  label: string;
  limit: number;
  /** Page d'envoi ; `text` est fourni quand le réseau accepte un texte pré-rempli. */
  url: (text: string) => string;
  prefill?: boolean;
  hint: string;
}

export const NETWORKS: Network[] = [
  { id: 'youtube', kind: 'youtube', label: 'YouTube', limit: 5000, url: () => 'https://www.youtube.com/upload', hint: 'Glisse la vidéo, colle le titre puis la description.' },
  { id: 'tiktok', kind: 'tiktok', label: 'TikTok', limit: 2200, url: () => 'https://www.tiktok.com/tiktokstudio/upload', hint: 'Glisse la vidéo puis colle la légende.' },
  { id: 'instagram', kind: 'instagram', label: 'Instagram', limit: 2200, url: () => 'https://www.instagram.com/', hint: 'Clique sur « + Créer », choisis la vidéo puis colle la légende.' },
  { id: 'facebook', kind: 'facebook', label: 'Facebook', limit: 63206, url: () => 'https://www.facebook.com/reels/create', hint: 'Ajoute la vidéo puis colle la description.' },
  { id: 'x', kind: 'x', label: 'X / Twitter', limit: 280, prefill: true, url: (t) => `https://x.com/intent/post?text=${encodeURIComponent(t)}`, hint: 'Le texte est déjà rempli : ajoute la vidéo avec l’icône image.' },
  { id: 'linkedin', kind: 'linkedin', label: 'LinkedIn', limit: 3000, prefill: true, url: (t) => `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(t)}`, hint: 'Le texte est déjà rempli : ajoute la vidéo avec l’icône média.' },
  { id: 'threads', kind: 'other', label: 'Threads', limit: 500, prefill: true, url: (t) => `https://www.threads.net/intent/post?text=${encodeURIComponent(t)}`, hint: 'Le texte est déjà rempli : ajoute la vidéo.' },
];

interface Draft {
  title: string;
  description: string;
  hashtags: string;
  selected: string[];
  overrides: Record<string, string>;
  done: string[];
}

const SELECTED_KEY = 'ephicasse.publish.networks';
const draftKey = (fileId: string) => `ephicasse.publish.${fileId}`;

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function normalizeTags(tags: string): string {
  return tags
    .split(/[\s,]+/)
    .map((t) => t.trim().replace(/^#+/, ''))
    .filter(Boolean)
    .map((t) => `#${t}`)
    .join(' ');
}

/** Texte par défaut d'un réseau : description + hashtags, raccourci si le réseau limite la longueur. */
function buildText(net: Network, d: Draft): string {
  const tags = normalizeTags(d.hashtags);
  const body = d.description.trim() || d.title.trim();
  const full = [body, tags].filter(Boolean).join('\n\n');
  if (full.length <= net.limit) return full;
  const room = net.limit - (tags ? tags.length + 2 : 0) - 1;
  if (room < 20) return full.slice(0, net.limit - 1) + '…';
  return [body.slice(0, room).trimEnd() + '…', tags].filter(Boolean).join('\n\n');
}

/** Date locale au format attendu par <input type="datetime-local">. */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function tomorrowEvening(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return toLocalInput(d);
}

export function PublishModal({
  project,
  file,
  post,
  onClose,
  startScheduling = false,
}: {
  project: Project;
  file: FileRow | null;
  /** Publication programmée : le brouillon est alors enregistré dans le cloud. */
  post?: ScheduledPost;
  onClose: () => void;
  /** Ouvre directement le choix de la date (création depuis la page Publications). */
  startScheduling?: boolean;
}) {
  const backend = useBackend();
  const toast = useToast();
  const { rows: links } = useRows('project_links', { project_id: project.id });
  const localKey = draftKey(file?.id ?? `project-${project.id}`);
  const [scheduling, setScheduling] = useState(startScheduling);
  const [when, setWhen] = useState(tomorrowEvening);
  const [status, setStatus] = useState(post?.status ?? 'planned');
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>(() => {
    if (post) {
      return {
        title: post.title,
        description: post.description,
        hashtags: post.hashtags,
        selected: post.networks,
        overrides: post.overrides ?? {},
        done: post.done ?? [],
      };
    }
    const saved = readJson<Draft>(localKey);
    if (saved) return saved;
    return {
      title: (file?.name ?? '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
      description: file?.description ?? '',
      hashtags: '',
      selected: readJson<string[]>(SELECTED_KEY) ?? [],
      overrides: {},
      done: [],
    };
  });
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [videoReady, setVideoReady] = useState<File | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);

  // Première fois : on coche les réseaux présents dans les accès rapides du projet.
  useEffect(() => {
    if (draft.selected.length || !links.length) return;
    const kinds = new Set(links.map((l) => l.kind));
    const pre = NETWORKS.filter((n) => n.kind !== 'other' && kinds.has(n.kind)).map((n) => n.id);
    if (pre.length) setDraft((d) => ({ ...d, selected: pre }));
  }, [links, draft.selected.length]);

  useEffect(() => {
    writeJson(SELECTED_KEY, draft.selected);
    if (!post) {
      writeJson(localKey, draft);
      return;
    }
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void backend
        .update('scheduled_posts', post.id, {
          title: draft.title,
          description: draft.description,
          hashtags: draft.hashtags,
          networks: draft.selected,
          overrides: draft.overrides,
          done: draft.done,
        })
        .catch((e: Error) => toast(e.message, 'error'));
    }, 500);
    return () => clearTimeout(saveTimer.current);
  }, [draft, localKey, post, backend, toast]);

  const setPostStatus = async (s: 'planned' | 'published') => {
    if (!post) return;
    setStatus(s);
    await backend.update('scheduled_posts', post.id, { status: s });
    if (s === 'published') toast('Publication marquée comme faite', 'success');
  };

  const schedule = async () => {
    const date = new Date(when);
    if (Number.isNaN(date.getTime())) return toast('Choisis une date et une heure.', 'error');
    if (!draft.selected.length) return toast('Choisis au moins un réseau.', 'error');
    try {
      await backend.insert('scheduled_posts', {
        project_id: project.id,
        file_id: file && !file.path.startsWith('local:') ? file.id : null,
        title: draft.title,
        description: draft.description,
        hashtags: draft.hashtags,
        networks: draft.selected,
        overrides: draft.overrides,
        done: [],
        scheduled_at: date.toISOString(),
        status: 'planned',
        created_by: 'user',
      });
    } catch (e) {
      const msg = (e as Error).message;
      toast(
        msg.includes('scheduled_posts') ? 'La table des publications n’existe pas encore : ouvre la page Publications pour la créer.' : msg,
        'error',
      );
      return;
    }
    try {
      localStorage.removeItem(localKey);
    } catch {
      /* ignore */
    }
    toast(`Publication programmée ${formatWhen(date.toISOString())}`, 'success');
    onClose();
  };

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const textFor = (n: Network) => draft.overrides[n.id] ?? buildText(n, draft);
  const chosen = NETWORKS.filter((n) => draft.selected.includes(n.id));
  const doneCount = chosen.filter((n) => draft.done.includes(n.id)).length;

  const canShareFiles = useMemo(() => {
    try {
      return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'v.mp4', { type: 'video/mp4' })] });
    } catch {
      return false;
    }
  }, []);

  const getVideo = async (): Promise<File | null> => {
    if (!file) return null;
    if (videoReady) return videoReady;
    setLoadingVideo(true);
    try {
      const blob = file.path.startsWith('local:')
        ? await fetch(desktop!.fileUrl(file.path.slice(6))).then((r) => r.blob())
        : await backend.downloadFile(file.path);
      const f = new File([blob], file.name, { type: file.mime || blob.type || 'video/mp4' });
      setVideoReady(f);
      return f;
    } catch (e) {
      toast(`Vidéo indisponible : ${(e as Error).message}`, 'error');
      return null;
    } finally {
      setLoadingVideo(false);
    }
  };

  const downloadVideo = async () => {
    const f = await getVideo();
    if (!f) return;
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const shareVideo = async () => {
    const f = await getVideo();
    if (!f) return;
    try {
      await navigator.share({ files: [f], text: buildText(NETWORKS[1], draft) });
    } catch {
      /* annulé */
    }
  };

  const copy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied((c) => (c === id ? null : c)), 2000);
      return true;
    } catch {
      toast('Copie impossible — sélectionne le texte à la main.', 'error');
      return false;
    }
  };

  const publish = async (n: Network) => {
    const text = textFor(n);
    if (!n.prefill) await copy(text, n.id);
    window.open(n.url(text), '_blank', 'noopener');
    if (!draft.done.includes(n.id)) {
      const done = [...draft.done, n.id];
      set({ done });
      if (post && status === 'planned' && draft.selected.every((id) => done.includes(id))) void setPostStatus('published');
    }
  };

  const toggleNetwork = (id: string) =>
    set({ selected: draft.selected.includes(id) ? draft.selected.filter((x) => x !== id) : [...draft.selected, id] });

  return (
    <Modal
      title={post ? `Publication du ${formatWhen(post.scheduled_at)}` : 'Publier sur les réseaux'}
      onClose={onClose}
      size="lg"
      footer={
        scheduling ? (
          <>
            <CalendarClock size={16} />
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="when-input" />
            <span className="spacer" />
            <button className="btn ghost" onClick={() => setScheduling(false)}>
              Annuler
            </button>
            <button className="btn primary" onClick={() => void schedule()}>
              Programmer
            </button>
          </>
        ) : (
          <>
            <span className="muted small">
              {chosen.length
                ? `${doneCount} / ${chosen.length} réseau${chosen.length > 1 ? 'x' : ''} ouvert${doneCount > 1 ? 's' : ''}`
                : 'Choisis au moins un réseau'}
            </span>
            <span className="spacer" />
            {draft.done.length > 0 && (
              <button className="btn ghost" onClick={() => set({ done: [] })}>
                Recommencer
              </button>
            )}
            {!post && (
              <button className="btn" onClick={() => setScheduling(true)}>
                <CalendarClock size={15} /> Programmer…
              </button>
            )}
            {post && status === 'planned' && (
              <button className="btn" onClick={() => void setPostStatus('published')}>
                <Check size={15} /> Marquer comme publiée
              </button>
            )}
            {post && status === 'published' && (
              <button className="btn ghost" onClick={() => void setPostStatus('planned')}>
                Remettre à publier
              </button>
            )}
            <button className="btn primary" onClick={onClose}>
              Terminé
            </button>
          </>
        )
      }
    >
      <div className="publish">
        {file && (
        <section className="publish-step">
          <h3>1. La vidéo</h3>
          <p className="muted small">
            <strong>{file.name}</strong> — télécharge-la une fois, puis glisse-la dans la page de chaque réseau.
          </p>
          <div className="row-gap">
            <button className="btn" onClick={() => void downloadVideo()} disabled={loadingVideo}>
              <Download size={15} /> {loadingVideo ? 'Préparation…' : 'Télécharger la vidéo'}
            </button>
            {canShareFiles && (
              <button className="btn" onClick={() => void shareVideo()} disabled={loadingVideo}>
                <Share2 size={15} /> Partager vers une app
              </button>
            )}
          </div>
        </section>
        )}

        <section className="publish-step">
          <h3>{file ? '2. ' : '1. '}Le texte, écrit une seule fois</h3>
          <label className="field">
            <span>Titre (YouTube)</span>
            <input value={draft.title} maxLength={100} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea rows={4} value={draft.description} onChange={(e) => set({ description: e.target.value, overrides: {} })} />
          </label>
          <label className="field">
            <span>Hashtags</span>
            <input
              value={draft.hashtags}
              onChange={(e) => set({ hashtags: e.target.value, overrides: {} })}
              placeholder="voyage astuce appmobile"
            />
          </label>
        </section>

        <section className="publish-step">
          <h3>{file ? '3. ' : '2. '}Les réseaux</h3>
          <div className="net-chips">
            {NETWORKS.map((n) => {
              const t = linkType(n.kind);
              const Icon = t.icon;
              const on = draft.selected.includes(n.id);
              return (
                <button key={n.id} className={`net-chip ${on ? 'on' : ''}`} style={on ? { borderColor: t.color, color: t.color } : undefined} onClick={() => toggleNetwork(n.id)}>
                  <Icon size={14} /> {n.label}
                </button>
              );
            })}
          </div>

          <ul className="net-list">
            {chosen.map((n) => {
              const t = linkType(n.kind);
              const Icon = t.icon;
              const text = textFor(n);
              const over = text.length > n.limit;
              const done = draft.done.includes(n.id);
              return (
                <li key={n.id} className={`net-row ${done ? 'done' : ''}`}>
                  <div className="net-row-head">
                    <span className="graph-icon" style={{ background: `${t.color}18`, color: t.color }}>
                      {done ? <CheckCircle2 size={18} /> : <Icon size={18} />}
                    </span>
                    <div className="net-row-main">
                      <strong>{n.label}</strong>
                      <small className={over ? 'text-danger' : 'muted'}>
                        {text.length} / {n.limit} caractères{over ? ' — trop long' : ''}
                      </small>
                    </div>
                    <button className="icon-btn" aria-label="Voir le texte" onClick={() => setOpen(open === n.id ? null : n.id)}>
                      {open === n.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                    {n.id === 'youtube' && (
                      <button className="btn small" onClick={() => void copy(draft.title, 'yt-title')}>
                        {copied === 'yt-title' ? <Check size={13} /> : <Copy size={13} />} Titre
                      </button>
                    )}
                    <button className={`btn small ${done ? '' : 'primary'}`} onClick={() => void publish(n)}>
                      {copied === n.id ? <Check size={13} /> : <ExternalLink size={13} />} {n.prefill ? 'Ouvrir' : 'Copier et ouvrir'}
                    </button>
                  </div>
                  {open === n.id && (
                    <div className="net-row-body">
                      <textarea
                        rows={4}
                        value={text}
                        onChange={(e) => set({ overrides: { ...draft.overrides, [n.id]: e.target.value } })}
                      />
                      <small className="muted">{n.hint}</small>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </Modal>
  );
}
