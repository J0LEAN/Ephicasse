import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, FolderOpen, Play, RefreshCw, Search, Send, Sparkles, Trash2, Upload } from 'lucide-react';
import { formatBytes } from '../lib/ops';
import type { FileRow, Project } from '../lib/types';
import { CLAUDE_SUBFOLDER, desktop, projectFolder, type LocalEntry } from '../lib/desktop';
import { Modal, useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';
import { PublishModal } from '../components/PublishModal';
import { checkInboxNow, useInboxState } from '../lib/claudeInbox';
import { CloudFilesTab, fileCategory, type FileCategory } from './CloudFilesTab';

export { fileCategory };

type Filter = 'all' | 'image' | 'video' | 'doc' | 'claude';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'claude', label: 'Créés par Claude' },
  { id: 'video', label: 'Vidéos' },
  { id: 'image', label: 'Images' },
  { id: 'doc', label: 'Documents' },
];

const catOf = (e: LocalEntry): FileCategory => fileCategory({ name: e.name, mime: '' });
const isClaude = (e: LocalEntry) => e.rel === CLAUDE_SUBFOLDER || e.rel.startsWith(`${CLAUDE_SUBFOLDER}/`);

export function FilesTab({ project }: { project: Project }) {
  if (!desktop) {
    return (
      <>
        <div className="alert">
          Les fichiers vivent dans le dossier du projet sur ton PC : ouvre l’app <strong>Ephicasse</strong> installée pour les voir. Ici, seuls
          les fichiers en attente (pas encore rangés sur le PC) sont visibles.
        </div>
        <CloudFilesTab project={project} />
      </>
    );
  }
  return <LocalFilesTab project={project} />;
}

function LocalFilesTab({ project }: { project: Project }) {
  const api = desktop!;
  const toast = useToast();
  const confirm = useConfirm();
  const folder = projectFolder(project);
  const [entries, setEntries] = useState<LocalEntry[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<LocalEntry | null>(null);
  const [publishing, setPublishing] = useState<LocalEntry | null>(null);
  const [rootPath, setRootPath] = useState('');

  const refresh = useCallback(() => {
    api
      .list(folder)
      .then(setEntries)
      .catch((e: Error) => toast(e.message, 'error'));
  }, [api, folder, toast]);

  useEffect(() => {
    refresh();
    void api.root().then(setRootPath);
    return api.onChange((f) => f === folder && refresh());
  }, [api, folder, refresh]);

  const files = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (entries ?? [])
      .filter((e) => !e.dir)
      .filter((e) => {
        const c = catOf(e);
        if (filter === 'image' && c !== 'image') return false;
        if (filter === 'video' && c !== 'video') return false;
        if (filter === 'doc' && (c === 'image' || c === 'video')) return false;
        if (filter === 'claude' && !isClaude(e)) return false;
        return !q || e.rel.toLowerCase().includes(q);
      })
      .sort((a, b) => b.mtime - a.mtime);
  }, [entries, filter, search]);

  const full = (e: LocalEntry) => `${folder}/${e.rel}`;
  const inbox = useInboxState();
  const incoming = inbox.pending.filter((x) => x.project_id === project.id);
  const nIncoming = incoming.length;
  useEffect(() => {
    if (nIncoming === 0) refresh();
  }, [nIncoming, refresh]);

  const importPaths = async (paths: string[]) => {
    const n = await api.importPaths(folder, paths).catch((e: Error) => (toast(e.message, 'error'), 0));
    if (n) toast(`${n} fichier${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} au dossier`, 'success');
    refresh();
  };

  const trash = async (e: LocalEntry) => {
    if (!(await confirm({ title: `Mettre « ${e.name} » à la corbeille ?`, message: 'Tu pourras le récupérer dans la corbeille de Windows.', confirmLabel: 'Corbeille', danger: true }))) return;
    await api.remove(full(e)).catch((err: Error) => toast(err.message, 'error'));
    setPreview(null);
    refresh();
  };

  return (
    <div
      className={`files ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const paths = Array.from(e.dataTransfer.files)
          .map((f) => api.pathForFile(f))
          .filter(Boolean);
        if (paths.length) void importPaths(paths);
      }}
    >
      <div className="toolbar">
        <div className="segmented">
          {FILTERS.map((f) => (
            <button key={f.id} className={filter === f.id ? 'active' : ''} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="search-input">
          <Search size={14} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher…" />
        </label>
        <span className="spacer" />
        <button className="btn" onClick={refresh} title="Actualiser">
          <RefreshCw size={15} />
        </button>
        <button className="btn" onClick={() => void api.reveal(folder)} title={rootPath ? `${rootPath}\\${folder}` : undefined}>
          <FolderOpen size={15} /> Ouvrir le dossier
        </button>
        <button className="btn primary" onClick={() => void api.pickAndImport(folder).then((n) => (n ? (toast(`${n} fichier(s) ajouté(s)`, 'success'), refresh()) : undefined))}>
          <Upload size={15} /> Ajouter des fichiers
        </button>
      </div>

      {(incoming.length > 0 || inbox.error) && (
        <div className="alert inbox-alert">
          <div className="row-gap">
            <Sparkles size={15} className="claude-mark" />
            <strong>
              {incoming.length
                ? `${incoming.length} fichier${incoming.length > 1 ? 's' : ''} de Claude en route vers ce dossier`
                : 'Récupération des fichiers de Claude impossible'}
            </strong>
            <span className="spacer" />
            <button className="btn small" onClick={checkInboxNow}>
              <RefreshCw size={13} /> Réessayer
            </button>
          </div>
          {inbox.error && <small>{inbox.error}</small>}
          <ul className="inbox-list">
            {incoming.map((x) => (
              <li key={x.id}>
                {x.name} <span className="muted">· {formatBytes(x.size)}</span>{' '}
                {x.progress ? <em>téléchargement…</em> : x.error ? <em className="danger-text">{x.error}</em> : <em className="muted">en attente</em>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {entries === null ? (
        <p className="muted">Lecture du dossier…</p>
      ) : files.length === 0 ? (
        <div className="empty-state dropzone" onClick={() => void api.reveal(folder)}>
          <FolderOpen size={28} />
          <h3>{entries.some((e) => !e.dir) ? 'Rien dans ce filtre' : 'Le dossier du projet est vide'}</h3>
          <p className="muted">
            Glisse des fichiers ici, ou range-les dans <code>Documents\Ephicasse\{folder}</code>. Ce que Claude crée arrive tout seul dans le
            sous-dossier <code>{CLAUDE_SUBFOLDER}</code>.
          </p>
        </div>
      ) : (
        <div className="file-grid">
          {files.map((e) => {
            const cat = catOf(e);
            const url = api.fileUrl(full(e));
            const sub = e.rel.includes('/') ? e.rel.slice(0, e.rel.lastIndexOf('/')) : '';
            return (
              <button key={e.rel} className="file-card" onClick={() => setPreview(e)} onDoubleClick={() => void api.open(full(e))}>
                <div className="file-thumb">
                  {cat === 'image' ? (
                    <img src={url} alt={e.name} loading="lazy" />
                  ) : cat === 'video' ? (
                    <>
                      <video src={`${url}#t=0.5`} preload="metadata" muted />
                      <span className="play-badge">
                        <Play size={16} />
                      </span>
                    </>
                  ) : (
                    <span className="file-ext">{e.name.split('.').pop()?.toUpperCase().slice(0, 5) || 'FICHIER'}</span>
                  )}
                  {isClaude(e) && (
                    <span className="claude-badge" title="Créé par Claude">
                      <Sparkles size={12} /> Claude
                    </span>
                  )}
                </div>
                <div className="file-info">
                  <strong className="truncate" title={e.rel}>
                    {e.name}
                  </strong>
                  <small className="muted truncate">
                    {formatBytes(e.size)} · {new Date(e.mtime).toLocaleDateString('fr-FR')}
                    {sub ? ` · ${sub}` : ''}
                  </small>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {dragging && <div className="drop-overlay">Dépose pour copier dans le dossier du projet</div>}

      {preview && (
        <LocalPreview
          entry={preview}
          url={api.fileUrl(full(preview))}
          onClose={() => setPreview(null)}
          onOpen={() => void api.open(full(preview))}
          onReveal={() => void api.reveal(full(preview))}
          onTrash={() => void trash(preview)}
          onPublish={
            catOf(preview) === 'video'
              ? () => {
                  setPublishing(preview);
                  setPreview(null);
                }
              : undefined
          }
        />
      )}

      {publishing && (
        <PublishModal
          project={project}
          file={
            {
              id: `local-${publishing.rel}`,
              name: publishing.name,
              path: `local:${full(publishing)}`,
              mime: 'video/mp4',
              size: publishing.size,
              source: isClaude(publishing) ? 'claude' : 'user',
              description: '',
              project_id: project.id,
              user_id: '',
              created_at: new Date(publishing.mtime).toISOString(),
            } satisfies FileRow
          }
          onClose={() => setPublishing(null)}
        />
      )}
    </div>
  );
}

function LocalPreview({
  entry,
  url,
  onClose,
  onOpen,
  onReveal,
  onTrash,
  onPublish,
}: {
  entry: LocalEntry;
  url: string;
  onClose: () => void;
  onOpen: () => void;
  onReveal: () => void;
  onTrash: () => void;
  onPublish?: () => void;
}) {
  const cat = catOf(entry);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (cat !== 'html' && cat !== 'text') return;
    if (entry.size > 2_000_000) return setText('Fichier trop gros pour l’aperçu : ouvre-le.');
    let cancelled = false;
    fetch(url)
      .then((r) => r.text())
      .then((t) => !cancelled && setText(t))
      .catch(() => !cancelled && setText('Impossible de lire ce fichier.'));
    return () => {
      cancelled = true;
    };
  }, [url, cat, entry.size]);

  return (
    <Modal
      title={entry.name}
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button className="btn danger-ghost" onClick={onTrash}>
            <Trash2 size={15} /> Corbeille
          </button>
          <span className="spacer" />
          <button className="btn" onClick={onReveal}>
            <FolderOpen size={15} /> Afficher dans le dossier
          </button>
          <button className={`btn ${onPublish ? '' : 'primary'}`} onClick={onOpen}>
            <ExternalLink size={15} /> Ouvrir
          </button>
          {onPublish && (
            <button className="btn primary" onClick={onPublish}>
              <Send size={15} /> Publier sur les réseaux
            </button>
          )}
        </>
      }
    >
      <div className="preview">
        {cat === 'image' && <img src={url} alt={entry.name} />}
        {cat === 'video' && <video src={url} controls autoPlay />}
        {cat === 'pdf' && <iframe src={url} title={entry.name} />}
        {cat === 'html' && text !== null && (
          <iframe sandbox="allow-scripts allow-forms allow-popups" srcDoc={text} title={entry.name} className="artifact-frame" />
        )}
        {cat === 'text' && text !== null && <pre className="code">{text}</pre>}
        {cat === 'other' && (
          <div className="empty-state">
            <p className="muted">Pas d’aperçu pour ce type de fichier : clique sur « Ouvrir ».</p>
          </div>
        )}
      </div>
      <p className="muted small">
        {isClaude(entry) ? 'Créé par Claude · ' : ''}
        {formatBytes(entry.size)} · {entry.rel} · modifié le {new Date(entry.mtime).toLocaleString('fr-FR')}
      </p>
    </Modal>
  );
}
