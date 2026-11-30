import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Cloud, Copy, Download, ExternalLink, HardDrive, LogOut, Monitor, Moon, ShieldCheck, Sparkles, Sun } from 'lucide-react';
import { useBackend } from '../lib/hooks';
import { loadConfig, type AppConfig } from '../lib/config';
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme';
import { lockVault } from '../lib/vaultSession';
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
  'vault_keys',
  'vault_entries',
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
    lockVault();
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
          <span className="muted small">Contient vos projets, cartes, données et la liste des fichiers. Le coffre-fort y reste chiffré.</span>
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
  const backend = useBackend();
  const toast = useToast();
  const config = loadConfig();
  const [folder, setFolder] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const isWindows = navigator.userAgent.includes('Windows');

  const entry = useMemo(() => {
    const base = folder.trim().replace(/[\\/]+$/, '') || (isWindows ? 'C:\\Users\\MOI\\Ephicasse' : '/Users/moi/Ephicasse');
    const sep = base.includes('\\') ? '\\' : '/';
    return [base, 'mcp-server', 'dist', 'index.js'].join(sep);
  }, [folder, isWindows]);

  const env = {
    EPHICASSE_SUPABASE_URL: config?.supabaseUrl ?? 'https://VOTRE-PROJET.supabase.co',
    EPHICASSE_SUPABASE_ANON_KEY: config?.supabaseAnonKey ?? 'VOTRE_CLE_ANON',
    EPHICASSE_EMAIL: backend.userEmail ?? 'vous@example.com',
    EPHICASSE_PASSWORD: 'VOTRE_MOT_DE_PASSE_EPHICASSE',
  };

  const desktopJson = JSON.stringify({ mcpServers: { ephicasse: { command: 'node', args: [entry], env } } }, null, 2);
  const q = (v: string) => (isWindows ? `"${v}"` : `'${v.replace(/'/g, `'\\''`)}'`);
  const codeCmd = [
    'claude mcp add ephicasse',
    ...Object.entries(env).map(([k, v]) => `-e ${k}=${q(v)}`),
    `-- node ${q(entry)}`,
  ].join(isWindows ? ' ' : ' \\\n  ');

  const copy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast('Copie impossible — sélectionnez le texte à la main.', 'error');
    }
  };

  return (
    <section className="panel" id="claude">
      <h2>
        <Sparkles size={18} className="inline-icon claude-mark" /> Connecter Claude
      </h2>
      <p>
        Une fois connecté, Claude peut <strong>créer des projets et des cartes</strong>, ajouter des liens, <strong>remplir vos dashboards</strong>
        , écrire dans vos notes et <strong>enregistrer ses créations</strong> (pages web, images, documents) dans l’onglet Fichiers. Il passe
        par un connecteur hébergé sur ton Supabase : rien à installer. Il n’a <strong>jamais</strong> accès au coffre-fort.
      </p>

      <ClaudeConnector />

      <details className="details">
        <summary>Méthode avancée : Claude Desktop / Claude Code avec Node.js sur ton ordinateur</summary>
      <ol className="steps big">
        <li>
          <strong>Installez Node.js</strong> (version 20 ou plus) depuis{' '}
          <a href="https://nodejs.org" target="_blank" rel="noopener noreferrer">
            nodejs.org
          </a>
          .
        </li>
        <li>
          <strong>Récupérez le code et compilez le serveur MCP</strong> (une seule fois) : téléchargez le dépôt depuis{' '}
          <a href="https://github.com/J0LEAN/Ephicasse" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>{' '}
          (bouton <em>Code → Download ZIP</em>), puis dans un terminal ouvrez le dossier <code>Ephicasse/mcp-server</code> et lancez{' '}
          <code>npm install</code> puis <code>npm run build</code>.
        </li>
        <li>
          <strong>Indiquez où se trouve le dossier Ephicasse</strong> sur votre ordinateur pour compléter la configuration :
          <input
            className="mono path-input"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder={isWindows ? 'C:\\Users\\MOI\\Documents\\Ephicasse' : '/Users/moi/Documents/Ephicasse'}
          />
        </li>
        <li>
          <strong>Claude Desktop</strong> : <em>Paramètres → Développeur → Modifier la configuration</em>, collez ceci dans{' '}
          <code>claude_desktop_config.json</code>, remplacez <code>VOTRE_MOT_DE_PASSE_EPHICASSE</code>, puis redémarrez Claude.
          <div className="code-block">
            <button className="btn small copy-btn" onClick={() => void copy(desktopJson, 'json')}>
              {copied === 'json' ? <Check size={13} /> : <Copy size={13} />} {copied === 'json' ? 'Copié' : 'Copier'}
            </button>
            <pre className="code">{desktopJson}</pre>
          </div>
          <small className="muted">
            Si le fichier contient déjà d’autres serveurs, ajoutez seulement le bloc <code>"ephicasse"</code> dans <code>"mcpServers"</code>.
          </small>
        </li>
        <li>
          <strong>Ou Claude Code</strong> (terminal) :
          <div className="code-block">
            <button className="btn small copy-btn" onClick={() => void copy(codeCmd, 'cmd')}>
              {copied === 'cmd' ? <Check size={13} /> : <Copy size={13} />} {copied === 'cmd' ? 'Copié' : 'Copier'}
            </button>
            <pre className="code">{codeCmd}</pre>
          </div>
        </li>
      </ol>
      </details>

      <h3>Exemples de demandes</h3>
      <ul className="examples">
        <li>« Liste mes projets Ephicasse. »</li>
        <li>« Dans le projet Mon app mobile, crée les cartes pour préparer la publication sur le Play Store. »</li>
        <li>« Voici mes visites de la semaine : … Ajoute-les au dashboard et crée une courbe. »</li>
        <li>« Crée une landing page HTML pour mon projet et enregistre-la dans ses fichiers. »</li>
      </ul>
      <p className="muted small">
        Sécurité : le connecteur n’agit qu’avec tes droits, grâce à la Row Level Security de Supabase. Une adresse peut être révoquée à tout
        moment ci-dessus.
      </p>
    </section>
  );
}
