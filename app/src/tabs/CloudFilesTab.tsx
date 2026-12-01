import { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Download, File, FileText, Film, ImageIcon, Pencil, Play, Send, Sparkles, Trash2, Upload } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { formatBytes, formatDate, safeFileName } from '../lib/ops';
import type { FileRow, Project } from '../lib/types';
import { Modal, useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';
import { PublishModal } from '../components/PublishModal';

const MAX_SIZE = 50 * 1024 * 1024; // limite par fichier de l'offre gratuite Supabase
const FREE_QUOTA = 1024 ** 3; // 1 Go de stockage gratuit

type Filter = 'all' | 'image' | 'video' | 'doc' | 'claude';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Vidéos' },
  { id: 'doc', label: 'Documents & artefacts' },
  { id: 'claude', label: 'Créés par Claude' },
];

export type FileCategory = 'image' | 'video' | 'html' | 'text' | 'pdf' | 'other';

export function fileCategory(f: Pick<FileRow, 'mime' | 'name'>): FileCategory {
  const m = f.mime.toLowerCase();
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp'].includes(ext)) return 'image';
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(ext)) return 'video';
  if (m === 'text/html' || ext === 'html' || ext === 'htm') return 'html';
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (m.startsWith('text/') || ['json', 'md', 'csv', 'txt', 'js', 'ts', 'tsx', 'jsx', 'css', 'py', 'xml', 'yaml', 'yml'].includes(ext)) return 'text';
  return 'other';
}

function CategoryIcon({ cat, size = 28 }: { cat: FileCategory; size?: number }) {
  if (cat === 'image') return <ImageIcon size={size} />;
  if (cat === 'video') return <Film size={size} />;
  if (cat === 'html') return <Code2 size={size} />;
  if (cat === 'text' || cat === 'pdf') return <FileText size={size} />;
  return <File size={size} />;
}

export function CloudFilesTab({ project }: { project: Project }) {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const { rows: files } = useRows('files', { project_id: project.id }, { column: 'created_at', ascending: false });
  const { rows: allFiles } = useRows('files');
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Filter>('all');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string[]>([]);
  const [preview, setPreview] = useState<FileRow | null>(null);
  const [publishing, setPublishing] = useState<FileRow | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pathsKey = files.map((f) => f.path).join('|');
  useEffect(() => {
    let cancelled = false;
    const paths = pathsKey ? pathsKey.split('|') : [];
    backend
      .fileUrls(paths)
      .then((u) => !cancelled && setUrls(u))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [backend, pathsKey]);

  const visible = useMemo(
    () =>
      files.filter((f) => {
        const c = fileCategory(f);
        if (filter === 'image') return c === 'image';
        if (filter === 'video') return c === 'video';
        if (filter === 'doc') return c !== 'image' && c !== 'video';
        if (filter === 'claude') return f.source === 'claude';
        return true;
      }),
    [files, filter],
  );

  const used = allFiles.reduce((s, f) => s + f.size, 0);

  const upload = async (list: FileList | File[]) => {
    for (const file of Array.from(list)) {
      if (file.size > MAX_SIZE) {
        toast(`« ${file.name} » dépasse 50 Mo (limite de l’offre gratuite).`, 'error');
        continue;
      }
      const id = crypto.randomUUID();
      const path = `${backend.userId}/${project.id}/${id}-${safeFileName(file.name)}`;
      const mime = file.type || 'application/octet-stream';
      setUploading((u) => [...u, file.name]);
      try {
        await backend.uploadFile(path, file, mime);
        try {
          await backend.insert('files', { id, project_id: project.id, name: file.name, path, mime, size: file.size, source: 'user', description: '' });
        } catch (e) {
          await backend.deleteFiles([path]).catch(() => undefined);
          throw e;
        }
      } catch (e) {
        toast(`Échec de l’envoi de « ${file.name} » : ${(e as Error).message}`, 'error');
      } finally {
        setUploading((u) => u.filter((n) => n !== file.name));
      }
    }
  };

  const download = async (f: FileRow) => {
    try {
      const blob = await backend.downloadFile(f.path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const remove = async (f: FileRow) => {
    if (!(await confirm({ title: `Supprimer « ${f.name} » ?`, message: 'Le fichier sera supprimé définitivement.', confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await backend.deleteFiles([f.path]);
      await backend.remove('files', f.id);
      setPreview(null);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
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
        if (e.dataTransfer.files.length) void upload(e.dataTransfer.files);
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
        <span className="spacer" />
        <span className="muted small" title="Espace utilisé par tous vos projets">
          {backend.mode === 'supabase' ? `${formatBytes(used)} / 1 Go gratuits` : `${formatBytes(used)} dans ce navigateur`}
        </span>
        <button className="btn primary" onClick={() => inputRef.current?.click()}>
          <Upload size={15} /> Importer des fichiers
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void upload(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {backend.mode === 'supabase' && used > FREE_QUOTA * 0.8 && (
        <div className="alert">Vous approchez de la limite de 1 Go de l’offre gratuite Supabase. Supprimez les vidéos inutiles ou stockez-les ailleurs.</div>
      )}

      {uploading.length > 0 && <div className="alert">Envoi en cours : {uploading.join(', ')}…</div>}

      {visible.length === 0 ? (
        <div className="empty-state dropzone" onClick={() => inputRef.current?.click()}>
          <Upload size={28} />
          <h3>{files.length ? 'Rien dans ce filtre' : 'Déposez vos fichiers ici'}</h3>
          <p className="muted">Images, vidéos, documents… (50 Mo max par fichier). Claude peut aussi y enregistrer ses créations.</p>
        </div>
      ) : (
        <div className="file-grid">
          {visible.map((f) => {
            const cat = fileCategory(f);
            const url = urls[f.path];
            return (
              <button key={f.id} className="file-card" onClick={() => setPreview(f)}>
                <div className="file-thumb">
                  {cat === 'image' && url ? (
                    <img src={url} alt={f.name} loading="lazy" />
                  ) : cat === 'video' && url ? (
                    <>
                      <video src={url} preload="metadata" muted />
                      <span className="play-badge">
                        <Play size={16} />
                      </span>
                    </>
                  ) : (
                    <CategoryIcon cat={cat} />
                  )}
                  {f.source === 'claude' && (
                    <span className="claude-badge" title="Créé par Claude">
                      <Sparkles size={12} /> Claude
                    </span>
                  )}
                </div>
                <div className="file-info">
                  <strong className="truncate" title={f.name}>
                    {f.name}
                  </strong>
                  <small className="muted">
                    {formatBytes(f.size)} · {formatDate(f.created_at)}
                  </small>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {dragging && <div className="drop-overlay">Déposez pour ajouter au projet</div>}

      {preview && (
        <FilePreview
          file={preview}
          url={urls[preview.path]}
          onClose={() => setPreview(null)}
          onDownload={() => void download(preview)}
          onDelete={() => void remove(preview)}
          onPublish={
            fileCategory(preview) === 'video'
              ? () => {
                  setPublishing(preview);
                  setPreview(null);
                }
              : undefined
          }
        />
      )}

      {publishing && <PublishModal project={project} file={publishing} onClose={() => setPublishing(null)} />}
    </div>
  );
}

function FilePreview({
  file,
  url,
  onClose,
  onDownload,
  onDelete,
  onPublish,
}: {
  file: FileRow;
  url?: string;
  onClose: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onPublish?: () => void;
}) {
  const backend = useBackend();
  const toast = useToast();
  const cat = fileCategory(file);
  const [text, setText] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(file.name);
  const [description, setDescription] = useState(file.description);
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    if (cat !== 'html' && cat !== 'text') return;
    let cancelled = false;
    backend
      .downloadFile(file.path)
      .then((b) => b.text())
      .then((t) => !cancelled && setText(t))
      .catch(() => !cancelled && setText('Impossible de lire ce fichier.'));
    return () => {
      cancelled = true;
    };
  }, [backend, file.path, cat]);

  const saveMeta = async () => {
    try {
      await backend.update('files', file.id, { name: name.trim() || file.name, description });
      setRenaming(false);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Modal
      title={file.name}
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button className="btn danger-ghost" onClick={onDelete}>
            <Trash2 size={15} /> Supprimer
          </button>
          <span className="spacer" />
          <button className="btn" onClick={() => setRenaming((r) => !r)}>
            <Pencil size={15} /> Renommer / décrire
          </button>
          <button className={`btn ${onPublish ? '' : 'primary'}`} onClick={onDownload}>
            <Download size={15} /> Télécharger
          </button>
          {onPublish && (
            <button className="btn primary" onClick={onPublish}>
              <Send size={15} /> Publier sur les réseaux
            </button>
          )}
        </>
      }
    >
      {renaming && (
        <div className="form preview-meta">
          <div className="field-row align-end">
            <label className="field grow">
              <span>Nom</span>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button className="btn primary" onClick={() => void saveMeta()}>
              Enregistrer
            </button>
          </div>
          <label className="field">
            <span>Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
        </div>
      )}
      {!renaming && file.description && <p className="muted">{file.description}</p>}

      <div className="preview">
        {cat === 'image' && url && <img src={url} alt={file.name} />}
        {cat === 'video' && url && <video src={url} controls autoPlay />}
        {cat === 'pdf' && url && <iframe src={url} title={file.name} />}
        {cat === 'html' && text !== null && (
          <>
            <div className="row-gap">
              <div className="segmented">
                <button className={!showCode ? 'active' : ''} onClick={() => setShowCode(false)}>
                  Aperçu
                </button>
                <button className={showCode ? 'active' : ''} onClick={() => setShowCode(true)}>
                  Code
                </button>
              </div>
            </div>
            {showCode ? (
              <pre className="code">{text}</pre>
            ) : (
              // sandbox sans allow-same-origin : le code de l'artefact est isolé de l'app
              <iframe sandbox="allow-scripts allow-forms allow-popups" srcDoc={text} title={file.name} className="artifact-frame" />
            )}
          </>
        )}
        {cat === 'text' && text !== null && <pre className="code">{text}</pre>}
        {cat === 'other' && (
          <div className="empty-state">
            <CategoryIcon cat="other" />
            <p className="muted">Pas d’aperçu pour ce type de fichier. Téléchargez-le pour l’ouvrir.</p>
          </div>
        )}
      </div>
      <p className="muted small">
        {file.source === 'claude' ? 'Créé par Claude · ' : ''}
        {formatBytes(file.size)} · {file.mime} · ajouté le {formatDate(file.created_at)}
      </p>
    </Modal>
  );
}
