import { useState } from 'react';
import { ExternalLink } from 'lucide-react';

const SCHEMA_URL = 'https://github.com/J0LEAN/Ephicasse/blob/main/supabase/migrations/20261128000000_init.sql';

/** Formulaire "adresse du projet Supabase + clé publique". */
export function CloudForm({
  initialUrl = '',
  initialKey = '',
  onSubmit,
  submitLabel = 'Connecter',
}: {
  initialUrl?: string;
  initialKey?: string;
  onSubmit: (url: string, key: string) => void;
  submitLabel?: string;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [key, setKey] = useState(initialKey);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const u = url.trim().replace(/\/+$/, '');
    try {
      const parsed = new URL(u);
      if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
        throw new Error();
      }
    } catch {
      setError('L’adresse doit ressembler à https://abcdefgh.supabase.co');
      return;
    }
    if (key.trim().length < 20) {
      setError('La clé publique (anon / publishable) semble incomplète.');
      return;
    }
    onSubmit(u, key.trim());
  };

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <ol className="steps">
        <li>
          Créez un compte gratuit sur{' '}
          <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer">
            supabase.com <ExternalLink size={12} />
          </a>{' '}
          puis un nouveau projet.
        </li>
        <li>
          Dans <em>SQL Editor</em>, collez le contenu du{' '}
          <a href={SCHEMA_URL} target="_blank" rel="noopener noreferrer">
            fichier de schéma <ExternalLink size={12} />
          </a>{' '}
          (<code>supabase/migrations/…_init.sql</code>) et cliquez sur <em>Run</em>.
        </li>
        <li>
          Dans <em>Project Settings → API</em>, copiez l’<strong>URL du projet</strong> et la clé <strong>anon / publishable</strong>.
        </li>
      </ol>
      <label className="field">
        <span>URL du projet Supabase</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcdefgh.supabase.co" />
      </label>
      <label className="field">
        <span>Clé publique (anon / publishable)</span>
        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="eyJhbGciOi… ou sb_publishable_…" />
        <small className="muted">
          Cette clé est faite pour être utilisée dans le navigateur. N’utilisez jamais la clé <em>service_role</em> / <em>secret</em> ici.
        </small>
      </label>
      {error && <div className="alert alert-error">{error}</div>}
      <button className="btn primary" type="submit">
        {submitLabel}
      </button>
    </form>
  );
}
