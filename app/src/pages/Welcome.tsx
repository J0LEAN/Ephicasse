import { InstallButton } from '../components/InstallButton';
import { useState } from 'react';
import { Cloud, HardDrive } from 'lucide-react';
import type { AppConfig } from '../lib/config';
import { ENV_SUPABASE_ANON_KEY, ENV_SUPABASE_URL } from '../lib/config';
import { CloudForm } from '../components/CloudForm';

export function Welcome({ onDone, error }: { onDone: (c: AppConfig) => void; error?: string }) {
  const [cloud, setCloud] = useState(Boolean(error));

  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="brand brand-lg">
          <img src="./icon.svg" alt="" width={44} height={44} />
          <span>Ephicasse</span>
        </div>
        <p className="welcome-lead">
          Tous vos projets au même endroit : liens rapides, tableau de cartes, dashboards, mots de passe et fichiers — et Claude
          pour vous aider à les remplir.
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        {!cloud ? (
          <div className="choice-grid">
            <button className="choice" onClick={() => setCloud(true)}>
              <Cloud size={26} />
              <strong>Connecter mon cloud gratuit</strong>
              <span className="muted">
                Supabase, offre gratuite. Vos données sont accessibles depuis tous vos appareils, et Claude peut les remplir.
              </span>
              <span className="choice-tag">Recommandé</span>
            </button>
            <button className="choice" onClick={() => onDone({ mode: 'local' })}>
              <HardDrive size={26} />
              <strong>Essayer en local</strong>
              <span className="muted">
                Sans compte. Les données restent dans ce navigateur, avec un projet d’exemple. Vous pourrez connecter le cloud plus tard.
              </span>
            </button>
          </div>
        ) : (
          <>
            <CloudForm
              initialUrl={ENV_SUPABASE_URL}
              initialKey={ENV_SUPABASE_ANON_KEY}
              onSubmit={(url, key) => onDone({ mode: 'supabase', supabaseUrl: url, supabaseAnonKey: key })}
            />
            <button className="btn ghost" onClick={() => setCloud(false)}>
              ← Retour
            </button>
          </>
        )}
        <InstallButton className="btn ghost small" />
      </div>
    </div>
  );
}
