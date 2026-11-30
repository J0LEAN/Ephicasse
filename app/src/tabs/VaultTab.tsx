import { useEffect, useMemo, useState } from 'react';
import { Copy, Eye, Hash, EyeOff, ExternalLink, KeyRound, Lock, Pencil, Plus, Search, ShieldCheck, StickyNote, Trash2, UserRound } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import { createVault, decryptString, encryptString, unlockVault } from '../lib/crypto';
import { lockVault, pinUnlocked, setVaultKey, touchVault, useVaultKey } from '../lib/vaultSession';
import { hasPin } from '../lib/vaultPin';
import { PinModal } from '../components/PinModal';
import { safeHref } from '../lib/linkTypes';
import type { Project, VaultEntryRow } from '../lib/types';
import { useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';
import { PasswordStrength } from '../components/PasswordStrength';
import { VaultEntryModal, type VaultEntry, type VaultEntryKind } from '../components/VaultEntryModal';

interface Decrypted {
  row: VaultEntryRow;
  entry: VaultEntry | null; // null = illisible (autre mot de passe maître ?)
}

export function VaultTab({ project }: { project: Project }) {
  const { rows: keys, loading } = useRows('vault_keys');
  const key = useVaultKey();
  const record = keys[0];

  if (loading) return <p className="muted">Chargement…</p>;
  if (!record) return <VaultSetup />;
  if (!key) return <VaultUnlock record={record} />;
  return <VaultList project={project} cryptoKey={key} />;
}

function VaultSetup() {
  const backend = useBackend();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = pw.length >= 10 && pw === pw2 && ack;

  const submit = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      const { key, record } = await createVault(pw);
      await backend.insert('vault_keys', record);
      setVaultKey(key);
      toast('Coffre-fort créé et déverrouillé', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vault-gate">
      <ShieldCheck size={36} className="vault-gate-icon" />
      <h2>Créez votre mot de passe maître</h2>
      <p className="muted">
        Il protège <strong>tous</strong> vos coffres-forts Ephicasse. Vos mots de passe et clés sont chiffrés sur cet appareil avant d’être
        enregistrés : ni le cloud, ni Claude, ni personne d’autre ne peut les lire.
      </p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span>Mot de passe maître (10 caractères minimum)</span>
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <PasswordStrength password={pw} />
        </label>
        <label className="field">
          <span>Confirmer</span>
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {pw2 && pw !== pw2 && <small className="error-text">Les deux mots de passe ne correspondent pas.</small>}
        </label>
        <label className="check-row">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          <span>J’ai compris : si j’oublie ce mot de passe, mes éléments du coffre ne pourront pas être récupérés.</span>
        </label>
        <button className="btn primary" disabled={!ok || busy} type="submit">
          {busy ? 'Chiffrement…' : 'Créer le coffre-fort'}
        </button>
      </form>
    </div>
  );
}

function VaultUnlock({ record }: { record: { salt: string; iterations: number; check_iv: string; check_ct: string } }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(false);
    const key = await unlockVault(pw, record);
    setBusy(false);
    if (key) setVaultKey(key);
    else setError(true);
  };

  return (
    <div className="vault-gate">
      <Lock size={36} className="vault-gate-icon" />
      <h2>Coffre-fort verrouillé</h2>
      <p className="muted">Entrez votre mot de passe maître pour afficher les mots de passe et clés de ce projet.</p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span>Mot de passe maître</span>
          <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        </label>
        {error && <div className="alert alert-error">Mot de passe incorrect.</div>}
        <button className="btn primary" type="submit" disabled={!pw || busy}>
          {busy ? 'Vérification…' : 'Déverrouiller'}
        </button>
      </form>
    </div>
  );
}

const KIND_ICON: Record<VaultEntryKind, typeof KeyRound> = { login: UserRound, apikey: KeyRound, note: StickyNote };

function VaultList({ project, cryptoKey }: { project: Project; cryptoKey: CryptoKey }) {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const { rows } = useRows('vault_entries', { project_id: project.id }, { column: 'created_at' });
  const [items, setItems] = useState<Decrypted[]>([]);
  const [query, setQuery] = useState('');
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Decrypted | 'new' | null>(null);
  // Code PIN : null = vérification en cours, false = à créer, true = existe
  const [pinReady, setPinReady] = useState<boolean | null>(null);
  const [pinPrompt, setPinPrompt] = useState<{ mode: 'create' | 'verify'; then?: () => void } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void hasPin(cryptoKey, backend.userId).then((ok) => !cancelled && setPinReady(ok));
    return () => {
      cancelled = true;
    };
  }, [cryptoKey, backend.userId]);

  // Les secrets affichés se masquent d'eux-mêmes au bout d'une minute.
  useEffect(() => {
    if (!revealed.size) return;
    const t = setTimeout(() => setRevealed(new Set()), 60_000);
    return () => clearTimeout(t);
  }, [revealed]);

  /** Exécute l'action seulement après le code PIN (valable 1 minute). */
  const withPin = (action: () => void) => {
    if (pinUnlocked()) action();
    else setPinPrompt({ mode: 'verify', then: action });
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      rows.map(async (row) => {
        try {
          return { row, entry: JSON.parse(await decryptString(cryptoKey, row.iv, row.ciphertext)) as VaultEntry };
        } catch {
          return { row, entry: null };
        }
      }),
    ).then((list) => !cancelled && setItems(list));
    return () => {
      cancelled = true;
    };
  }, [rows, cryptoKey]);

  // Toute interaction repousse le verrouillage automatique
  useEffect(() => {
    const t = () => touchVault();
    window.addEventListener('pointerdown', t);
    window.addEventListener('keydown', t);
    return () => {
      window.removeEventListener('pointerdown', t);
      window.removeEventListener('keydown', t);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => !q || !i.entry || [i.entry.title, i.entry.username, i.entry.url].some((s) => s?.toLowerCase().includes(q)))
      .sort((a, b) => (a.entry?.title ?? '').localeCompare(b.entry?.title ?? '', 'fr'));
  }, [items, query]);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copié — le presse-papiers sera vidé dans 30 s`, 'success');
      setTimeout(() => void navigator.clipboard.writeText('').catch(() => undefined), 30_000);
    } catch {
      toast('Copie impossible dans ce navigateur', 'error');
    }
  };

  const save = async (entry: VaultEntry) => {
    const { iv, ciphertext } = await encryptString(cryptoKey, JSON.stringify(entry));
    if (editing === 'new') await backend.insert('vault_entries', { project_id: project.id, iv, ciphertext });
    else if (editing) await backend.update('vault_entries', editing.row.id, { iv, ciphertext });
    setEditing(null);
  };

  const remove = async (item: Decrypted) => {
    const ok = await confirm({
      title: 'Supprimer cet élément ?',
      message: item.entry?.title ?? 'Élément illisible',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (ok) await backend.remove('vault_entries', item.row.id);
  };

  const toggleReveal = (id: string) => {
    if (revealed.has(id)) return hide(id);
    withPin(() => setRevealed((s) => new Set(s).add(id)));
  };

  const hide = (id: string) =>
    setRevealed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="vault">
      <div className="toolbar">
        <label className="search">
          <Search size={16} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher" />
        </label>
        <span className="muted small vault-note">
          <ShieldCheck size={14} /> Chiffré sur cet appareil (AES-256). Claude n’y a pas accès.
        </span>
        <span className="spacer" />
        {pinReady && (
          <button className="btn" onClick={() => withPin(() => setPinPrompt({ mode: 'create' }))}>
            <Hash size={15} /> Changer le code PIN
          </button>
        )}
        <button className="btn" onClick={lockVault}>
          <Lock size={15} /> Verrouiller
        </button>
        <button className="btn primary" onClick={() => setEditing('new')}>
          <Plus size={15} /> Ajouter
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <h3>{items.length ? 'Aucun résultat' : 'Coffre-fort vide'}</h3>
          <p className="muted">Ajoutez les identifiants du projet : hébergeur, Play Console, réseaux sociaux, clés d’API…</p>
        </div>
      ) : (
        <div className="vault-list">
          {filtered.map((item) => {
            if (!item.entry) {
              return (
                <div key={item.row.id} className="vault-row unreadable">
                  <Lock size={18} />
                  <span className="muted">Élément illisible avec ce mot de passe maître.</span>
                  <span className="spacer" />
                  <button className="icon-btn" aria-label="Supprimer" onClick={() => void remove(item)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            }
            const e = item.entry;
            const Icon = KIND_ICON[e.kind] ?? KeyRound;
            const href = e.url ? safeHref(e.url) : null;
            const shown = revealed.has(item.row.id);
            return (
              <div key={item.row.id} className="vault-row">
                <span className="vault-icon">
                  <Icon size={18} />
                </span>
                <div className="vault-main">
                  <strong className="truncate">{e.title}</strong>
                  <span className="muted small truncate">
                    {e.kind === 'login' ? e.username || '—' : e.kind === 'apikey' ? 'Clé d’API / secret' : 'Note sécurisée'}
                    {href && (
                      <>
                        {' · '}
                        <a href={href} target="_blank" rel="noopener noreferrer">
                          {new URL(href).hostname} <ExternalLink size={11} />
                        </a>
                      </>
                    )}
                  </span>
                </div>
                {e.kind !== 'note' && e.password && (
                  <code className={`secret ${shown ? '' : 'masked'}`}>{shown ? e.password : '••••••••••••'}</code>
                )}
                <div className="vault-actions">
                  {e.kind === 'login' && e.username && (
                    <button className="icon-btn" title="Copier l’identifiant" aria-label="Copier l’identifiant" onClick={() => void copy(e.username!, 'Identifiant')}>
                      <UserRound size={15} />
                    </button>
                  )}
                  {e.password && (
                    <>
                      <button className="icon-btn" title={shown ? 'Masquer' : 'Afficher'} aria-label={shown ? 'Masquer' : 'Afficher'} onClick={() => toggleReveal(item.row.id)}>
                        {shown ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      <button
                        className="icon-btn"
                        title="Copier"
                        aria-label="Copier le mot de passe"
                        onClick={() => withPin(() => void copy(e.password!, e.kind === 'apikey' ? 'Clé' : 'Mot de passe'))}
                      >
                        <Copy size={15} />
                      </button>
                    </>
                  )}
                  <button className="icon-btn" title="Modifier" aria-label="Modifier" onClick={() => withPin(() => setEditing(item))}>
                    <Pencil size={15} />
                  </button>
                  <button className="icon-btn" title="Supprimer" aria-label="Supprimer" onClick={() => void remove(item)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pinReady === false && !pinPrompt && (
        <PinModal mode="create" cryptoKey={cryptoKey} userId={backend.userId} onDone={() => setPinReady(true)} onCancel={lockVault} />
      )}
      {pinPrompt && (
        <PinModal
          mode={pinPrompt.mode}
          cryptoKey={cryptoKey}
          userId={backend.userId}
          onDone={() => {
            const then = pinPrompt.then;
            setPinPrompt(null);
            setPinReady(true);
            then?.();
          }}
          onCancel={() => setPinPrompt(null)}
        />
      )}

      {editing && (
        <VaultEntryModal
          entry={editing === 'new' ? null : editing.entry}
          onClose={() => setEditing(null)}
          onSave={async (e) => {
            try {
              await save(e);
            } catch (err) {
              toast((err as Error).message, 'error');
            }
          }}
        />
      )}
    </div>
  );
}
