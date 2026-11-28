import { useState } from 'react';
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { Modal } from './Modal';
import { PasswordStrength } from './PasswordStrength';
import { generatePassword } from '../lib/crypto';

export type VaultEntryKind = 'login' | 'apikey' | 'note';

/** Contenu d'un élément du coffre — entièrement chiffré avant l'envoi. */
export interface VaultEntry {
  kind: VaultEntryKind;
  title: string;
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
}

const KINDS: { kind: VaultEntryKind; label: string }[] = [
  { kind: 'login', label: 'Identifiant' },
  { kind: 'apikey', label: 'Clé d’API / secret' },
  { kind: 'note', label: 'Note sécurisée' },
];

export function VaultEntryModal({
  entry,
  onSave,
  onClose,
}: {
  entry: VaultEntry | null;
  onSave: (e: VaultEntry) => Promise<void>;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<VaultEntryKind>(entry?.kind ?? 'login');
  const [title, setTitle] = useState(entry?.title ?? '');
  const [username, setUsername] = useState(entry?.username ?? '');
  const [password, setPassword] = useState(entry?.password ?? '');
  const [url, setUrl] = useState(entry?.url ?? '');
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [show, setShow] = useState(!entry);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) return;
    setBusy(true);
    await onSave({
      kind,
      title: title.trim(),
      username: kind === 'login' ? username.trim() : undefined,
      password: kind !== 'note' ? password : undefined,
      url: url.trim() || undefined,
      notes: notes || undefined,
    });
    setBusy(false);
  };

  return (
    <Modal
      title={entry ? 'Modifier l’élément' : 'Nouvel élément du coffre'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={!title.trim() || busy} onClick={() => void save()}>
            Chiffrer et enregistrer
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
        autoComplete="off"
      >
        <div className="segmented">
          {KINDS.map((k) => (
            <button key={k.kind} type="button" className={kind === k.kind ? 'active' : ''} onClick={() => setKind(k.kind)}>
              {k.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Nom</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === 'login' ? 'Ex : Hébergeur OVH' : kind === 'apikey' ? 'Ex : Clé API Stripe' : 'Ex : Codes de secours'}
          />
        </label>
        {kind === 'login' && (
          <label className="field">
            <span>Identifiant / e-mail</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
          </label>
        )}
        {kind !== 'note' && (
          <label className="field">
            <span>{kind === 'apikey' ? 'Clé / secret' : 'Mot de passe'}</span>
            <div className="input-group">
              <input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className="mono"
              />
              <button type="button" className="icon-btn bordered" aria-label={show ? 'Masquer' : 'Afficher'} onClick={() => setShow(!show)}>
                {show ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              {kind === 'login' && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setPassword(generatePassword());
                    setShow(true);
                  }}
                >
                  <RefreshCw size={13} /> Générer
                </button>
              )}
            </div>
            {kind === 'login' && <PasswordStrength password={password} />}
          </label>
        )}
        <label className="field">
          <span>Adresse du site (facultatif)</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
        </label>
        <label className="field">
          <span>Notes (facultatif)</span>
          <textarea rows={kind === 'note' ? 8 : 3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
