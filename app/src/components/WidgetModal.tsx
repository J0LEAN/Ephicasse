import { useState } from 'react';
import { BarChart3, Hash, LineChart as LineIcon, StickyNote, Table2 } from 'lucide-react';
import { Modal } from './Modal';
import { useToast } from './Toast';
import type { DashboardWidget, Metric, WidgetConfig, WidgetKind } from '../lib/types';

const KINDS: { kind: WidgetKind; label: string; hint: string; icon: typeof Hash }[] = [
  { kind: 'kpi', label: 'Chiffre clé', hint: 'Un grand nombre + son évolution', icon: Hash },
  { kind: 'line', label: 'Courbe', hint: 'Évolution dans le temps (plusieurs séries)', icon: LineIcon },
  { kind: 'bar', label: 'Barres', hint: 'Totaux par jour, semaine ou mois', icon: BarChart3 },
  { kind: 'table', label: 'Tableau', hint: 'Les valeurs détaillées', icon: Table2 },
  { kind: 'note', label: 'Note', hint: 'Un texte libre', icon: StickyNote },
];

type WidgetData = Pick<DashboardWidget, 'kind' | 'title' | 'metric_ids' | 'config' | 'width'>;

export function WidgetModal({
  widget,
  metrics,
  onSave,
  onClose,
  onOpenData,
}: {
  widget: DashboardWidget | null;
  metrics: Metric[];
  onSave: (data: WidgetData) => Promise<void>;
  onClose: () => void;
  onOpenData: () => void;
}) {
  const toast = useToast();
  const [kind, setKind] = useState<WidgetKind>(widget?.kind ?? 'kpi');
  const [title, setTitle] = useState(widget?.title ?? '');
  const [metricIds, setMetricIds] = useState<string[]>(widget?.metric_ids ?? (metrics[0] ? [metrics[0].id] : []));
  const [config, setConfig] = useState<WidgetConfig>(widget?.config ?? {});
  const [width, setWidth] = useState(widget?.width ?? 1);

  const single = kind === 'kpi' || kind === 'bar';
  const needsMetric = kind !== 'note';
  const valid = !needsMetric || metricIds.length > 0;

  const pickKind = (k: WidgetKind) => {
    setKind(k);
    if ((k === 'kpi' || k === 'bar') && metricIds.length > 1) setMetricIds(metricIds.slice(0, 1));
    if (!widget) setWidth(k === 'line' || k === 'bar' || k === 'table' ? 2 : 1);
  };

  const toggleMetric = (id: string) => {
    if (single) setMetricIds([id]);
    else setMetricIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  };

  const save = async () => {
    if (!valid) return;
    const fallbackTitle = kind === 'note' ? 'Note' : metrics.filter((m) => metricIds.includes(m.id)).map((m) => m.name).join(' · ');
    try {
      await onSave({ kind, title: title.trim() || fallbackTitle, metric_ids: needsMetric ? metricIds : [], config, width });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Modal
      title={widget ? 'Modifier le widget' : 'Ajouter un widget'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={!valid} onClick={() => void save()}>
            Enregistrer
          </button>
        </>
      }
    >
      <div className="form">
        <div className="field">
          <span>Type de widget</span>
          <div className="kind-grid kind-grid-5">
            {KINDS.map((k) => {
              const Icon = k.icon;
              return (
                <button key={k.kind} type="button" className={`kind-btn tall ${kind === k.kind ? 'selected' : ''}`} onClick={() => pickKind(k.kind)}>
                  <Icon size={20} />
                  <strong>{k.label}</strong>
                  <small className="muted">{k.hint}</small>
                </button>
              );
            })}
          </div>
        </div>

        <label className="field">
          <span>Titre</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Automatique si vide" />
        </label>

        {needsMetric && (
          <div className="field">
            <span>{single ? 'Métrique' : 'Métriques (une ou plusieurs)'}</span>
            {metrics.length === 0 ? (
              <div className="alert">
                Aucune donnée pour l’instant.{' '}
                <button className="link-btn" onClick={onOpenData}>
                  Créer une métrique
                </button>
              </div>
            ) : (
              <div className="check-list">
                {metrics.map((m) => (
                  <label key={m.id} className="check-row">
                    <input type={single ? 'radio' : 'checkbox'} name="metric" checked={metricIds.includes(m.id)} onChange={() => toggleMetric(m.id)} />
                    <strong>{m.name}</strong>
                    <span className="muted small">{m.format === 'currency' ? m.unit || 'EUR' : m.format === 'percent' ? '%' : m.unit}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {kind === 'kpi' && (
          <label className="field">
            <span>Calcul sur la période</span>
            <select value={config.aggregation ?? 'last'} onChange={(e) => setConfig({ ...config, aggregation: e.target.value as WidgetConfig['aggregation'] })}>
              <option value="sum">Total (ex : visites, revenus)</option>
              <option value="avg">Moyenne par jour</option>
              <option value="last">Dernière valeur (ex : nombre d’abonnés)</option>
            </select>
          </label>
        )}
        {kind === 'bar' && (
          <label className="field">
            <span>Regrouper par</span>
            <select value={config.bucket ?? 'day'} onChange={(e) => setConfig({ ...config, bucket: e.target.value as WidgetConfig['bucket'] })}>
              <option value="day">Jour</option>
              <option value="week">Semaine</option>
              <option value="month">Mois</option>
            </select>
          </label>
        )}
        {kind === 'note' && (
          <label className="field">
            <span>Texte</span>
            <textarea rows={5} value={config.text ?? ''} onChange={(e) => setConfig({ ...config, text: e.target.value })} />
          </label>
        )}

        <div className="field">
          <span>Largeur</span>
          <div className="segmented">
            {[1, 2, 3, 4].map((w) => (
              <button key={w} type="button" className={width === w ? 'active' : ''} onClick={() => setWidth(w)}>
                {w === 4 ? 'Pleine largeur' : `${w}/4`}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
