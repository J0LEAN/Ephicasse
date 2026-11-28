import { useState } from 'react';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { useBackend } from '../lib/hooks';
import { createProject, PROJECT_COLORS, PROJECT_ICONS, TAB_DEFAULT_TITLES, TAB_DESCRIPTIONS } from '../lib/ops';
import type { TabKind } from '../lib/types';
import { TabIcon } from './TabIcon';

const TAB_CHOICES: TabKind[] = ['board', 'dashboard', 'vault', 'files', 'notes'];

export function NewProjectModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const backend = useBackend();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState(PROJECT_ICONS[1]);
  const [color, setColor] = useState(PROJECT_COLORS[0]);
  const [tabs, setTabs] = useState<TabKind[]>(['board', 'dashboard', 'vault', 'files']);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const p = await createProject(backend, { name, description, icon, color, tabs });
      toast(`Projet « ${p.name} » créé`, 'success');
      onCreated(p.id);
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Nouveau projet"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={!name.trim() || busy} onClick={submit}>
            Créer le projet
          </button>
        </>
      }
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span>Nom du projet</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Mon application" autoFocus />
        </label>
        <label className="field">
          <span>Description (facultatif)</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Facultatif (sert à la recherche)" />
        </label>
        <div className="field">
          <span>Icône</span>
          <div className="icon-picker">
            {PROJECT_ICONS.map((i) => (
              <button type="button" key={i} className={`emoji-btn ${i === icon ? 'selected' : ''}`} onClick={() => setIcon(i)}>
                {i}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Couleur</span>
          <div className="color-picker">
            {PROJECT_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                aria-label={`Couleur ${c}`}
                className={`swatch ${c === color ? 'selected' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </div>
        <div className="field">
          <span>Onglets à ouvrir (modifiable plus tard)</span>
          <div className="check-list">
            {TAB_CHOICES.map((k) => (
              <label key={k} className="check-row">
                <input
                  type="checkbox"
                  checked={tabs.includes(k)}
                  onChange={(e) => setTabs((t) => (e.target.checked ? [...t, k] : t.filter((x) => x !== k)))}
                />
                <TabIcon kind={k} size={16} />
                <strong>{TAB_DEFAULT_TITLES[k]}</strong>
                <span className="muted">— {TAB_DESCRIPTIONS[k]}</span>
              </label>
            ))}
          </div>
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
