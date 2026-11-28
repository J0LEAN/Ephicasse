import { useMemo, useState } from 'react';
import { ChevronLeft, FileUp, Plus, Trash2 } from 'lucide-react';
import { Modal, useConfirm } from './Modal';
import { useToast } from './Toast';
import { useBackend } from '../lib/hooks';
import { aggregate, formatValue, isoDay, METRIC_TEMPLATES, parseCsv } from '../lib/metrics';
import type { Metric, MetricFormat, MetricPoint, Project } from '../lib/types';

export function MetricsModal({
  project,
  metrics,
  points,
  onClose,
}: {
  project: Project;
  metrics: Metric[];
  points: MetricPoint[];
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const metric = metrics.find((m) => m.id === selected);

  return (
    <Modal title={metric ? metric.name : 'Données du projet'} onClose={onClose} size="lg">
      {metric ? (
        <MetricEditor metric={metric} points={points.filter((p) => p.metric_id === metric.id)} onBack={() => setSelected(null)} />
      ) : (
        <MetricList project={project} metrics={metrics} points={points} onOpen={setSelected} />
      )}
    </Modal>
  );
}

function MetricList({
  project,
  metrics,
  points,
  onOpen,
}: {
  project: Project;
  metrics: Metric[];
  points: MetricPoint[];
  onOpen: (id: string) => void;
}) {
  const backend = useBackend();
  const toast = useToast();
  const [name, setName] = useState('');
  const [format, setFormat] = useState<MetricFormat>('number');
  const [unit, setUnit] = useState('');

  const create = async (n = name, f = format, u = unit) => {
    if (!n.trim()) return;
    if (metrics.some((m) => m.name.toLowerCase() === n.trim().toLowerCase())) {
      toast('Une métrique porte déjà ce nom.', 'error');
      return;
    }
    try {
      const m = await backend.insert('metrics', {
        project_id: project.id,
        name: n.trim(),
        format: f,
        unit: f === 'currency' ? u.trim().toUpperCase() || 'EUR' : f === 'percent' ? '' : u.trim(),
        source: 'manual',
      });
      setName('');
      setUnit('');
      onOpen(m.id);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const unused = METRIC_TEMPLATES.filter((t) => !metrics.some((m) => m.name === t.name));

  return (
    <div className="form">
      <p className="muted small">
        Une <strong>métrique</strong> est une série de valeurs datées (une par jour). Saisissez-les ici, importez un fichier CSV exporté de Google
        Analytics, AdMob ou de la Play Console, ou demandez à Claude de les ajouter.
      </p>
      {metrics.length > 0 && (
        <div className="metric-list">
          {metrics.map((m) => {
            const mp = points.filter((p) => p.metric_id === m.id);
            return (
              <button key={m.id} className="metric-row" onClick={() => onOpen(m.id)}>
                <strong>{m.name}</strong>
                <span className="muted small">
                  {mp.length} valeur{mp.length > 1 ? 's' : ''}
                  {m.source === 'claude' ? ' · ajoutée par Claude' : ''}
                </span>
                <span className="num">{formatValue(aggregate(mp, 'last'), m)}</span>
              </button>
            );
          })}
        </div>
      )}

      {unused.length > 0 && (
        <div className="field">
          <span>Modèles rapides</span>
          <div className="row-gap wrap">
            {unused.map((t) => (
              <button key={t.name} className="btn small" onClick={() => void create(t.name, t.format, t.unit)}>
                <Plus size={13} /> {t.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <form
        className="field-row align-end"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label className="field grow">
          <span>Nouvelle métrique</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Inscriptions newsletter" />
        </label>
        <label className="field">
          <span>Format</span>
          <select value={format} onChange={(e) => setFormat(e.target.value as MetricFormat)}>
            <option value="number">Nombre</option>
            <option value="currency">Montant</option>
            <option value="percent">Pourcentage</option>
          </select>
        </label>
        {format !== 'percent' && (
          <label className="field narrow">
            <span>{format === 'currency' ? 'Devise' : 'Unité'}</span>
            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={format === 'currency' ? 'EUR' : 'ex : km'} />
          </label>
        )}
        <button className="btn primary" type="submit" disabled={!name.trim()}>
          Créer
        </button>
      </form>
    </div>
  );
}

function MetricEditor({ metric, points, onBack }: { metric: Metric; points: MetricPoint[]; onBack: () => void }) {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const [date, setDate] = useState(isoDay(new Date()));
  const [value, setValue] = useState('');
  const [csv, setCsv] = useState('');
  const [showCsv, setShowCsv] = useState(false);
  const sorted = useMemo(() => [...points].sort((a, b) => b.date.localeCompare(a.date)), [points]);

  const add = async () => {
    const v = Number(value.replace(/\s/g, '').replace(',', '.'));
    if (!date || !Number.isFinite(v) || value.trim() === '') return;
    try {
      await backend.upsert('metric_points', [{ metric_id: metric.id, date, value: v }], 'metric_id,date');
      setValue('');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const importCsv = async (text: string) => {
    const rows = parseCsv(text);
    if (!rows.length) {
      toast('Aucune ligne reconnue. Format attendu : date;valeur (ex : 2026-03-01;125).', 'error');
      return;
    }
    // Dédoublonne : la dernière valeur d'une date l'emporte
    const unique = [...new Map(rows.map((r) => [r.date, r])).values()];
    try {
      await backend.upsert(
        'metric_points',
        unique.map((r) => ({ metric_id: metric.id, ...r })),
        'metric_id,date',
      );
      toast(`${unique.length} valeur${unique.length > 1 ? 's' : ''} importée${unique.length > 1 ? 's' : ''}`, 'success');
      setCsv('');
      setShowCsv(false);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const removeMetric = async () => {
    const ok = await confirm({
      title: `Supprimer « ${metric.name} » ?`,
      message: `Ses ${points.length} valeurs seront supprimées, et les widgets qui l’utilisent seront vides.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (ok) {
      await backend.remove('metrics', metric.id);
      onBack();
    }
  };

  return (
    <div className="form">
      <div className="row-gap">
        <button className="btn ghost small" onClick={onBack}>
          <ChevronLeft size={15} /> Toutes les données
        </button>
        <span className="spacer" />
        <button className="btn small" onClick={() => setShowCsv((v) => !v)}>
          <FileUp size={14} /> Importer un CSV
        </button>
        <button className="btn small danger-ghost" onClick={() => void removeMetric()}>
          <Trash2 size={14} /> Supprimer
        </button>
      </div>

      {showCsv && (
        <div className="csv-box">
          <p className="muted small">
            Collez deux colonnes <code>date;valeur</code> (une ligne par jour, dates en 2026-03-01 ou 01/03/2026), ou choisissez un fichier. Les
            dates déjà présentes sont mises à jour.
          </p>
          <textarea rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'2026-03-01;125\n2026-03-02;140'} />
          <div className="row-gap">
            <label className="btn small">
              Choisir un fichier…
              <input
                type="file"
                accept=".csv,.txt,text/csv"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await importCsv(await f.text());
                  e.target.value = '';
                }}
              />
            </label>
            <button className="btn primary small" disabled={!csv.trim()} onClick={() => void importCsv(csv)}>
              Importer le texte collé
            </button>
          </div>
        </div>
      )}

      <form
        className="field-row align-end"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field grow">
          <span>Valeur</span>
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="ex : 128" />
        </label>
        <button className="btn primary" type="submit">
          Ajouter
        </button>
      </form>

      <div className="table-scroll tall">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th className="num">Valeur</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.id}>
                <td>{new Date(p.date + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</td>
                <td className="num">{formatValue(p.value, metric)}</td>
                <td className="actions">
                  <button className="icon-btn" aria-label="Supprimer la valeur" onClick={() => void backend.remove('metric_points', p.id)}>
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
            {!sorted.length && (
              <tr>
                <td colSpan={3} className="muted center">
                  Aucune valeur pour l’instant.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
