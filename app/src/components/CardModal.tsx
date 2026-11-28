import { useState } from 'react';
import { Sparkles, Trash2, X } from 'lucide-react';
import { Modal, useConfirm } from './Modal';
import { useToast } from './Toast';
import { useBackend } from '../lib/hooks';
import { labelColor } from '../lib/labels';
import { formatDate } from '../lib/ops';
import type { BoardCard, BoardColumn } from '../lib/types';

export function CardModal({
  card,
  columns,
  endPosition,
  onClose,
}: {
  card: BoardCard;
  columns: BoardColumn[];
  /** Position pour placer la carte en bas d'une colonne. */
  endPosition: (columnId: string) => number;
  onClose: () => void;
}) {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [labels, setLabels] = useState<string[]>(card.labels);
  const [labelDraft, setLabelDraft] = useState('');
  const [due, setDue] = useState(card.due_date ?? '');
  const [columnId, setColumnId] = useState(card.column_id);

  const addLabel = () => {
    const l = labelDraft.trim().replace(/,$/, '');
    if (l && !labels.includes(l)) setLabels([...labels, l]);
    setLabelDraft('');
  };

  const save = async () => {
    if (!title.trim()) return;
    const pending = labelDraft.trim();
    try {
      await backend.update('board_cards', card.id, {
        title: title.trim(),
        description,
        labels: pending && !labels.includes(pending) ? [...labels, pending] : labels,
        due_date: due || null,
        ...(columnId !== card.column_id ? { column_id: columnId, position: endPosition(columnId) } : {}),
      });
      onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const remove = async () => {
    if (await confirm({ title: 'Supprimer cette carte ?', message: card.title, confirmLabel: 'Supprimer', danger: true })) {
      await backend.remove('board_cards', card.id);
      onClose();
    }
  };

  return (
    <Modal
      title="Carte"
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button className="btn danger-ghost" onClick={() => void remove()}>
            <Trash2 size={15} /> Supprimer
          </button>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={!title.trim()}>
            Enregistrer
          </button>
        </>
      }
    >
      <div className="form">
        <label className="field">
          <span>Titre</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Colonne</span>
            <select value={columnId} onChange={(e) => setColumnId(e.target.value)}>
              {columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Échéance</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
        </div>
        <div className="field">
          <span>Étiquettes</span>
          <div className="label-editor">
            {labels.map((l) => (
              <span key={l} className="label" style={{ background: labelColor(l) }}>
                {l}
                <button aria-label={`Retirer ${l}`} onClick={() => setLabels(labels.filter((x) => x !== l))}>
                  <X size={11} />
                </button>
              </span>
            ))}
            <input
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addLabel();
                }
              }}
              onBlur={addLabel}
              placeholder="Ajouter (Entrée pour valider)"
            />
          </div>
        </div>
        <label className="field">
          <span>Description</span>
          <textarea rows={8} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Détails, liens, checklist…" />
        </label>
        <p className="muted small">
          {card.created_by === 'claude' && (
            <>
              <Sparkles size={12} className="claude-mark" /> Créée par Claude ·{' '}
            </>
          )}
          Créée le {formatDate(card.created_at)}
        </p>
      </div>
    </Modal>
  );
}
