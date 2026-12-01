import { useState } from 'react';
import { desktop, projectFolder } from '../lib/desktop';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { useBackend } from '../lib/hooks';
import { PROJECT_COLORS, PROJECT_ICONS } from '../lib/ops';
import type { Project } from '../lib/types';

export function EditProjectModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const backend = useBackend();
  const toast = useToast();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [icon, setIcon] = useState(project.icon);
  const [color, setColor] = useState(project.color);

  const save = async () => {
    if (!name.trim()) return;
    try {
      await backend.update('projects', project.id, { name: name.trim(), description: description.trim(), icon, color });
      if (desktop && name.trim() !== project.name) {
        await desktop.renameFolder(projectFolder(project), projectFolder({ name: name.trim() })).catch(() => undefined);
      }
      onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Modal
      title="Modifier le projet"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" onClick={save} disabled={!name.trim()}>
            Enregistrer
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
      >
        <label className="field">
          <span>Nom</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Description</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="field">
          <span>Icône</span>
          <div className="icon-picker">
            {PROJECT_ICONS.map((i) => (
              <button type="button" key={i} className={`emoji-btn ${i === icon ? 'selected' : ''}`} onClick={() => setIcon(i)}>
                {i}
              </button>
            ))}
            <input
              className="emoji-input"
              value={PROJECT_ICONS.includes(icon) ? '' : icon}
              onChange={(e) => e.target.value && setIcon([...e.target.value].slice(-1)[0] ?? icon)}
              placeholder="Autre"
              aria-label="Autre emoji"
            />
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
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
