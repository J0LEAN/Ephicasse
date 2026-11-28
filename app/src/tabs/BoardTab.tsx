import { useMemo, useState, type DragEvent } from 'react';
import { AlignLeft, CalendarDays, MoreHorizontal, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useBackend, useRows } from '../lib/hooks';
import type { BoardCard, BoardColumn, Project, ProjectTab } from '../lib/types';
import { useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';
import { CardModal } from '../components/CardModal';
import { labelColor } from '../lib/labels';

type Drag = { type: 'card'; id: string } | { type: 'column'; id: string } | null;

/** Position entre deux voisins (positions fractionnaires : un seul enregistrement modifié). */
function between(before?: number, after?: number): number {
  if (before !== undefined && after !== undefined) return (before + after) / 2;
  if (before !== undefined) return before + 1;
  if (after !== undefined) return after - 1;
  return 1;
}

export function BoardTab({ project, tab }: { project: Project; tab: ProjectTab }) {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const { rows: columns, setRows: setColumns } = useRows('board_columns', { tab_id: tab.id }, { column: 'position' });
  const { rows: cards, setRows: setCards } = useRows('board_cards', { tab_id: tab.id }, { column: 'position' });
  const [drag, setDrag] = useState<Drag>(null);
  const [dropHint, setDropHint] = useState<{ columnId: string; index: number } | null>(null);
  const [colHint, setColHint] = useState<string | null>(null);
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [composer, setComposer] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [newCol, setNewCol] = useState('');
  const [addingCol, setAddingCol] = useState(false);
  const [renamingCol, setRenamingCol] = useState<string | null>(null);
  const [colMenu, setColMenu] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const byColumn = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const map = new Map<string, BoardCard[]>();
    for (const c of columns) map.set(c.id, []);
    for (const card of cards) {
      if (q && !card.title.toLowerCase().includes(q) && !card.labels.some((l) => l.toLowerCase().includes(q))) continue;
      map.get(card.column_id)?.push(card);
    }
    for (const list of map.values()) list.sort((a, b) => a.position - b.position);
    return map;
  }, [columns, cards, filter]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  // --- Cartes ---------------------------------------------------------------
  const addCard = async (columnId: string) => {
    const title = draft.trim();
    if (!title) return;
    setDraft('');
    const list = byColumn.get(columnId) ?? [];
    await run(() =>
      backend.insert('board_cards', {
        project_id: project.id,
        tab_id: tab.id,
        column_id: columnId,
        title,
        description: '',
        labels: [],
        due_date: null,
        position: between(list[list.length - 1]?.position),
        created_by: 'user',
      }),
    );
  };

  const onCardDragOver = (e: DragEvent, columnId: string, index: number) => {
    if (drag?.type !== 'card') return;
    e.preventDefault();
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    const i = after ? index + 1 : index;
    if (dropHint?.columnId !== columnId || dropHint.index !== i) setDropHint({ columnId, index: i });
  };

  const onListDragOver = (e: DragEvent, columnId: string) => {
    if (drag?.type !== 'card') return;
    e.preventDefault();
    const len = (byColumn.get(columnId) ?? []).length;
    if (dropHint?.columnId !== columnId) setDropHint({ columnId, index: len });
  };

  const dropCard = async () => {
    if (drag?.type !== 'card' || !dropHint) return reset();
    const card = cards.find((c) => c.id === drag.id);
    if (!card) return reset();
    const list = (byColumn.get(dropHint.columnId) ?? []).filter((c) => c.id !== card.id);
    // L'index affiché inclut la carte déplacée si elle vient de cette colonne
    const original = (byColumn.get(dropHint.columnId) ?? []).findIndex((c) => c.id === card.id);
    let index = dropHint.index;
    if (original >= 0 && original < index) index -= 1;
    const position = between(list[index - 1]?.position, list[index]?.position);
    const columnId = dropHint.columnId;
    reset();
    if (card.column_id === columnId && card.position === position) return;
    setCards((all) => all.map((c) => (c.id === card.id ? { ...c, column_id: columnId, position } : c)));
    await run(() => backend.update('board_cards', card.id, { column_id: columnId, position }));
  };

  // --- Colonnes -------------------------------------------------------------
  const addColumn = async () => {
    const title = newCol.trim();
    if (!title) return;
    setNewCol('');
    await run(() =>
      backend.insert('board_columns', {
        project_id: project.id,
        tab_id: tab.id,
        title,
        position: between(columns[columns.length - 1]?.position),
      }),
    );
  };

  const dropColumn = async (target: BoardColumn) => {
    if (drag?.type !== 'column' || drag.id === target.id) return reset();
    const moving = columns.find((c) => c.id === drag.id);
    if (!moving) return reset();
    const rest = columns.filter((c) => c.id !== moving.id);
    const ti = rest.findIndex((c) => c.id === target.id);
    const movingRight = columns.indexOf(moving) < columns.indexOf(target);
    const position = movingRight
      ? between(rest[ti]?.position, rest[ti + 1]?.position)
      : between(rest[ti - 1]?.position, rest[ti]?.position);
    reset();
    setColumns((all) => all.map((c) => (c.id === moving.id ? { ...c, position } : c)).sort((a, b) => a.position - b.position));
    await run(() => backend.update('board_columns', moving.id, { position }));
  };

  const deleteColumn = async (col: BoardColumn) => {
    setColMenu(null);
    const n = (byColumn.get(col.id) ?? []).length;
    const ok = await confirm({
      title: `Supprimer la colonne « ${col.title} » ?`,
      message: n ? `Ses ${n} carte${n > 1 ? 's' : ''} seront aussi supprimées.` : 'La colonne est vide.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (ok) await run(() => backend.remove('board_columns', col.id));
  };

  const renameColumn = async (col: BoardColumn, title: string) => {
    setRenamingCol(null);
    if (title.trim() && title.trim() !== col.title) await run(() => backend.update('board_columns', col.id, { title: title.trim() }));
  };

  function reset() {
    setDrag(null);
    setDropHint(null);
    setColHint(null);
  }

  const today = new Date().toISOString().slice(0, 10);
  const card = cards.find((c) => c.id === openCard);

  return (
    <div className="board-wrap">
      <div className="toolbar">
        <input className="toolbar-search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrer les cartes (titre ou étiquette)" />
        <span className="muted small">
          {cards.length} carte{cards.length > 1 ? 's' : ''} · glissez-déposez pour réorganiser
        </span>
      </div>

      <div className="board" onDragEnd={reset}>
        {columns.map((col) => {
          const list = byColumn.get(col.id) ?? [];
          return (
            <div
              key={col.id}
              className={`column ${drag?.type === 'column' && drag.id === col.id ? 'dragging' : ''} ${colHint === col.id ? 'col-drop' : ''}`}
              onDragOver={(e) => {
                if (drag?.type === 'column') {
                  e.preventDefault();
                  setColHint(col.id);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag?.type === 'column') void dropColumn(col);
                else void dropCard();
              }}
            >
              <div
                className="column-head"
                draggable={renamingCol !== col.id}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', col.title);
                  setDrag({ type: 'column', id: col.id });
                }}
              >
                {renamingCol === col.id ? (
                  <input
                    className="column-rename"
                    defaultValue={col.title}
                    autoFocus
                    onBlur={(e) => void renameColumn(col, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      if (e.key === 'Escape') setRenamingCol(null);
                    }}
                  />
                ) : (
                  <h3 onClick={() => setRenamingCol(col.id)} title="Cliquez pour renommer">
                    {col.title}
                  </h3>
                )}
                <span className="count">{list.length}</span>
                <div className="menu-anchor">
                  <button className="icon-btn" aria-label="Actions de la colonne" onClick={() => setColMenu(colMenu === col.id ? null : col.id)}>
                    <MoreHorizontal size={16} />
                  </button>
                  {colMenu === col.id && (
                    <div className="menu menu-right" onMouseLeave={() => setColMenu(null)}>
                      <button
                        onClick={() => {
                          setColMenu(null);
                          setRenamingCol(col.id);
                        }}
                      >
                        Renommer
                      </button>
                      <button className="danger" onClick={() => void deleteColumn(col)}>
                        <Trash2 size={14} /> Supprimer la colonne
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="card-list" onDragOver={(e) => onListDragOver(e, col.id)}>
                {list.map((c, i) => (
                  <div key={c.id}>
                    {dropHint?.columnId === col.id && dropHint.index === i && <div className="drop-line" />}
                    <article
                      className={`card ${drag?.type === 'card' && drag.id === c.id ? 'dragging' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', c.title);
                        setDrag({ type: 'card', id: c.id });
                      }}
                      onDragOver={(e) => onCardDragOver(e, col.id, i)}
                      onClick={() => setOpenCard(c.id)}
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && setOpenCard(c.id)}
                    >
                      {c.labels.length > 0 && (
                        <div className="card-labels">
                          {c.labels.map((l) => (
                            <span key={l} className="label" style={{ background: labelColor(l) }}>
                              {l}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="card-title">{c.title}</p>
                      {(c.description || c.due_date || c.created_by === 'claude') && (
                        <div className="card-meta">
                          {c.due_date && (
                            <span className={`chip ${c.due_date < today && col.title.toLowerCase() !== 'terminé' ? 'chip-late' : ''}`}>
                              <CalendarDays size={12} />
                              {new Date(c.due_date + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                            </span>
                          )}
                          {c.description && (
                            <span className="chip" title="A une description">
                              <AlignLeft size={12} />
                            </span>
                          )}
                          {c.created_by === 'claude' && (
                            <span className="chip chip-claude" title="Créée par Claude">
                              <Sparkles size={12} /> Claude
                            </span>
                          )}
                        </div>
                      )}
                    </article>
                  </div>
                ))}
                {dropHint?.columnId === col.id && dropHint.index >= list.length && <div className="drop-line" />}
              </div>

              {composer === col.id ? (
                <form
                  className="composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void addCard(col.id);
                  }}
                >
                  <textarea
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Titre de la carte…"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void addCard(col.id);
                      }
                      if (e.key === 'Escape') setComposer(null);
                    }}
                  />
                  <div className="composer-actions">
                    <button className="btn primary small" type="submit">
                      Ajouter
                    </button>
                    <button type="button" className="icon-btn" aria-label="Annuler" onClick={() => setComposer(null)}>
                      <X size={16} />
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  className="add-card"
                  onClick={() => {
                    setDraft('');
                    setComposer(col.id);
                  }}
                >
                  <Plus size={15} /> Ajouter une carte
                </button>
              )}
            </div>
          );
        })}

        <div className="column column-new">
          {addingCol ? (
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                void addColumn();
              }}
            >
              <input autoFocus value={newCol} onChange={(e) => setNewCol(e.target.value)} placeholder="Nom de la colonne" onKeyDown={(e) => e.key === 'Escape' && setAddingCol(false)} />
              <div className="composer-actions">
                <button className="btn primary small" type="submit">
                  Ajouter la colonne
                </button>
                <button type="button" className="icon-btn" aria-label="Annuler" onClick={() => setAddingCol(false)}>
                  <X size={16} />
                </button>
              </div>
            </form>
          ) : (
            <button className="add-card" onClick={() => setAddingCol(true)}>
              <Plus size={15} /> Ajouter une colonne
            </button>
          )}
        </div>
      </div>

      {card && (
        <CardModal
          card={card}
          columns={columns}
          endPosition={(columnId) => {
            const list = cards.filter((c) => c.column_id === columnId);
            return between(list.reduce((m, c) => Math.max(m, c.position), 0) || undefined);
          }}
          onClose={() => setOpenCard(null)}
        />
      )}
    </div>
  );
}
