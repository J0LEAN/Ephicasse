import { useState } from 'react';
import { ArrowLeft, ArrowRight, Database, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { useBackend, usePoints, useRows } from '../lib/hooks';
import { PERIODS, type Period } from '../lib/metrics';
import { nextPosition } from '../lib/ops';
import type { DashboardWidget, Project, ProjectTab } from '../lib/types';
import { WidgetBody } from '../components/Widgets';
import { WidgetModal } from '../components/WidgetModal';
import { MetricsModal } from '../components/MetricsModal';
import { useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';

const PERIOD_KEY = 'ephicasse.period';

export function DashboardTab({ project, tab }: { project: Project; tab: ProjectTab }) {
  const backend = useBackend();
  const confirm = useConfirm();
  const toast = useToast();
  const { rows: widgets, setRows: setWidgets } = useRows('dashboard_widgets', { tab_id: tab.id }, { column: 'position' });
  const { rows: metrics } = useRows('metrics', { project_id: project.id }, { column: 'created_at' });
  const { points } = usePoints(metrics.map((m) => m.id));
  const [period, setPeriodState] = useState<Period>(() => {
    try {
      return (localStorage.getItem(PERIOD_KEY) as Period) || '30d';
    } catch {
      return '30d';
    }
  });
  const [editingWidget, setEditingWidget] = useState<DashboardWidget | 'new' | null>(null);
  const [showData, setShowData] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);

  const setPeriod = (p: Period) => {
    setPeriodState(p);
    try {
      localStorage.setItem(PERIOD_KEY, p);
    } catch {
      /* ignore */
    }
  };

  const move = async (w: DashboardWidget, dir: -1 | 1) => {
    setMenu(null);
    const i = widgets.findIndex((x) => x.id === w.id);
    const other = widgets[i + dir];
    if (!other) return;
    setWidgets((all) =>
      all
        .map((x) => (x.id === w.id ? { ...x, position: other.position } : x.id === other.id ? { ...x, position: w.position } : x))
        .sort((a, b) => a.position - b.position),
    );
    try {
      await backend.update('dashboard_widgets', w.id, { position: other.position });
      await backend.update('dashboard_widgets', other.id, { position: w.position });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const remove = async (w: DashboardWidget) => {
    setMenu(null);
    if (await confirm({ title: 'Retirer ce widget ?', message: 'Les données restent enregistrées.', confirmLabel: 'Retirer', danger: true })) {
      await backend.remove('dashboard_widgets', w.id);
    }
  };

  return (
    <div className="dashboard">
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Période">
          {PERIODS.map((p) => (
            <button key={p.id} className={period === p.id ? 'active' : ''} onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <button className="btn" onClick={() => setShowData(true)}>
          <Database size={15} /> Données ({metrics.length})
        </button>
        <button className="btn primary" onClick={() => setEditingWidget('new')}>
          <Plus size={15} /> Ajouter un widget
        </button>
      </div>

      {widgets.length === 0 ? (
        <div className="empty-state">
          <h3>Créez votre dashboard</h3>
          <p className="muted">
            1. Ajoutez vos <strong>données</strong> : visites du site, revenus pub Play Store, téléchargements… (saisie, import CSV, ou Claude).
            <br />
            2. Ajoutez des <strong>widgets</strong> : chiffre clé, courbe, barres, tableau ou note.
          </p>
          <div className="row-gap">
            <button className="btn" onClick={() => setShowData(true)}>
              <Database size={15} /> Ajouter des données
            </button>
            <button className="btn primary" onClick={() => setEditingWidget('new')}>
              <Plus size={15} /> Ajouter un widget
            </button>
          </div>
        </div>
      ) : (
        <div className="widget-grid">
          {widgets.map((w, i) => (
            <section key={w.id} className={`widget w-${w.width} widget-${w.kind}`}>
              <header className="widget-head">
                <h3 className="truncate">{w.title || 'Sans titre'}</h3>
                <div className="menu-anchor">
                  <button className="icon-btn" aria-label="Actions du widget" onClick={() => setMenu(menu === w.id ? null : w.id)}>
                    <MoreHorizontal size={16} />
                  </button>
                  {menu === w.id && (
                    <div className="menu menu-right" onMouseLeave={() => setMenu(null)}>
                      <button
                        onClick={() => {
                          setMenu(null);
                          setEditingWidget(w);
                        }}
                      >
                        <Pencil size={14} /> Modifier
                      </button>
                      <button disabled={i === 0} onClick={() => void move(w, -1)}>
                        <ArrowLeft size={14} /> Déplacer avant
                      </button>
                      <button disabled={i === widgets.length - 1} onClick={() => void move(w, 1)}>
                        <ArrowRight size={14} /> Déplacer après
                      </button>
                      <button className="danger" onClick={() => void remove(w)}>
                        <Trash2 size={14} /> Retirer
                      </button>
                    </div>
                  )}
                </div>
              </header>
              <WidgetBody widget={w} metrics={metrics} points={points} period={period} />
            </section>
          ))}
        </div>
      )}

      {editingWidget && (
        <WidgetModal
          widget={editingWidget === 'new' ? null : editingWidget}
          metrics={metrics}
          onOpenData={() => {
            setEditingWidget(null);
            setShowData(true);
          }}
          onClose={() => setEditingWidget(null)}
          onSave={async (data) => {
            if (editingWidget === 'new') {
              await backend.insert('dashboard_widgets', { project_id: project.id, tab_id: tab.id, position: nextPosition(widgets), ...data });
            } else {
              await backend.update('dashboard_widgets', editingWidget.id, data);
            }
            setEditingWidget(null);
          }}
        />
      )}
      {showData && <MetricsModal project={project} metrics={metrics} points={points} onClose={() => setShowData(false)} />}
    </div>
  );
}
