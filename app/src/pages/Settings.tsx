import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cloud, Download, ExternalLink, HardDrive, LogOut, Monitor, Moon, ShieldCheck, Sparkles, Sun } from 'lucide-react';
import { useBackend } from '../lib/hooks';
import { loadConfig, type AppConfig } from '../lib/config';
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme';
import type { TableName } from '../lib/types';
import { CloudForm } from '../components/CloudForm';
import { ClaudeConnector } from '../components/ClaudeConnector';
import { signupsDisabled, supabaseProjectRef } from '../lib/signups';
import { useConfirm } from '../components/Modal';
import { useToast } from '../components/Toast';

const EXPORT_TABLES: TableName[] = [
  'projects',
  'project_links',
  'project_tabs',
  'board_columns',
  'board_cards',
  'metrics',
  'metric_points',
  'dashboard_widgets',
  'files',
];

export function Settings({ setConfig }: { setConfig: (c: AppConfig | null) => void }) {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const [params] = useSearchParams();
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const config = loadConfig();

  useEffect(() => {
    if (params.get('s') === 'claude') document.getElementById('claude')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [params]);

  const exportData = async () => {
    const data: Record<string, unknown> = { app: 'ephicasse', version: 1, exported_at: new Date().toISOString() };
    for (const t of EXPORT_TABLES) data[t] = await backend.list(t);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ephicasse-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Sauvegarde téléchargée', 'success');
  };

  const signOut = async () => {
    await backend.signOut();
  };

  const switchToCloud = async (url: string, key: string) => {
    const ok = await confirm({
      title: 'Passer au cloud ?',
      message:
        'Vos données locales restent dans ce navigateur mais ne seront pas copiées dans le cloud. Pensez à télécharger une sauvegarde si besoin.',
      confirmLabel: 'Connecter le cloud',
    });
    if (ok) setConfig({ mode: 'supabase', supabaseUrl: url, supabaseAnonKey: key });
  };

  return (
    <div className="page settings">
      <header className="page-header">
        <div>
          <h1>Paramètres</h1>
          <p className="muted">Apparence, stockage de vos données et connexion à Claude.</p>
        </div>
      </header>

      <section className="panel">
        <h2>Apparence</h2>
        <div className="segmented">
          {(
            [
              ['system', 'Système', Monitor],
              ['light', 'Clair', Sun],
              ['dark', 'Sombre', Moon],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              className={theme === id ? 'active' : ''}
              onClick={() => {
                setTheme(id);
                setThemePref(id);
              }}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Stockage des données</h2>
        {backend.mode === 'local' ? (
          <>
            <p>
              <HardDrive size={15} className="inline-icon" /> <strong>Mode local</strong> — vos données sont enregistrées uniquement dans ce
              navigateur, sur cet ordinateur. Pour y accéder partout et permettre à Claude de travailler dessus, connectez votre cloud gratuit.
            </p>
            <details className="details">
              <summary>Connecter mon cloud Supabase (gratuit)</summary>
              <CloudForm onSubmit={(u, k) => void switchToCloud(u, k)} submitLabel="Connecter le cloud" />
            </details>
          </>
        ) : (
          <>
            <p>
              <Cloud size={15} className="inline-icon" /> <strong>Cloud Supabase</strong> — connecté en tant que <strong>{backend.userEmail}</strong>
            </p>
            <p className="muted small mono">{config?.supabaseUrl}</p>
            <div className="row-gap">
              <button className="btn" onClick={() => void signOut()}>
                <LogOut size={15} /> Se déconnecter
              </button>
              <button
                className="btn ghost"
                onClick={async () => {
                  if (await confirm({ title: 'Changer de cloud ?', message: 'Vous pourrez saisir un autre projet Supabase ou passer en mode local.' })) {
                    await signOut();
                    setConfig(null);
                  }
                }}
              >
                Changer de cloud / mode local
              </button>
            </div>
          </>
        )}
        <div className="row-gap">
          <button className="btn" onClick={() => void exportData()}>
            <Download size={15} /> Télécharger une sauvegarde (JSON)
          </button>
          <span className="muted small">Contient vos projets, cartes, données et la liste des fichiers.</span>
        </div>
      </section>

      {backend.mode === 'supabase' && config && <PersonalSection url={config.supabaseUrl ?? ''} anonKey={config.supabaseAnonKey ?? ''} />}

      <ClaudeSection />
    </div>
  );
}

/** Usage personnel : vérifie que personne d'autre ne peut créer de compte sur ce cloud. */
function PersonalSection({ url, anonKey }: { url: string; anonKey: string }) {
  const [closed, setClosed] = useState<boolean | null | undefined>(undefined);
  const check = () => {
    setClosed(undefined);
    void signupsDisabled(url, anonKey).then(setClosed);
  };
  useEffect(check, [url, anonKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = supabaseProjectRef(url);
  return (
    <section className="panel">
      <h2>Usage personnel</h2>
      {closed === true ? (
        <p>
          <ShieldCheck size={15} className="inline-icon ok-mark" /> <strong>Inscriptions fermées</strong> — tu es le seul à pouvoir te connecter à
          ton Ephicasse. La page de connexion n’affiche plus « Créer un compte ».
        </p>
      ) : (
        <>
          <p>
            {closed === false ? (
              <>
                <strong>Inscriptions encore ouvertes</strong> : n’importe qui trouvant l’adresse du site pourrait créer un compte (il ne verrait
                pas tes données, mais occuperait ton cloud).
              </>
            ) : closed === undefined ? (
              'Vérification…'
            ) : (
              'Impossible de vérifier l’état des inscriptions.'
            )}
          </p>
          <ol className="steps">
            <li>
              Ouvre{' '}
              <a href={ref ? `https://supabase.com/dashboard/project/${ref}/auth/providers` : 'https://supabase.com/dashboard'} target="_blank" rel="noopener noreferrer">
                Supabase → Authentication → Sign In / Providers <ExternalLink size={12} />
              </a>
              .
            </li>
            <li>
              Désactive <em>Allow new users to sign up</em> puis enregistre (ton compte existant continue de fonctionner).
            </li>
            <li>
              <button className="btn small" onClick={check}>
                Vérifier
              </button>
            </li>
          </ol>
        </>
      )}
    </section>
  );
}

function ClaudeSection() {
  return (
    <section className="panel" id="claude">
      <h2>
        <Sparkles size={18} className="inline-icon claude-mark" /> Connecter Claude
      </h2>
      <p>
        Une fois connecté, Claude peut <strong>créer des projets et des cartes</strong>, ajouter des sources, écrire dans tes notes et{' '}
        <strong>déposer ses créations</strong> (vidéos, images, documents) : l’app Ephicasse de ton PC les range toute seule dans le dossier du
        projet.
      </p>
      <ClaudeConnector />
      <h3>Exemples de demandes</h3>
      <ul className="examples">
        <li>« Liste mes projets Ephicasse. »</li>
        <li>« Mets la vidéo que tu viens de faire dans le projet Bambineuro. »</li>
        <li>« Ajoute ce lien dans les sources du projet Le Vestiaire. »</li>
      </ul>
    </section>
  );
}
