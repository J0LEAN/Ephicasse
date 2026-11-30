import { InstallButton } from '../components/InstallButton';
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppConfig } from '../lib/config';
import { signupsDisabled } from '../lib/signups';

export function Login({ client, config, onChangeCloud }: { client: SupabaseClient; config: AppConfig; onChangeCloud: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  // Usage personnel : si les inscriptions sont fermées dans Supabase, on n'affiche que la connexion.
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    void signupsDisabled(config.supabaseUrl ?? '', config.supabaseAnonKey ?? '').then((d) => setClosed(d === true));
  }, [config.supabaseUrl, config.supabaseAnonKey]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'signin') {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        if (password.length < 8) throw new Error('Choisissez un mot de passe d’au moins 8 caractères.');
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin + window.location.pathname },
        });
        if (error) throw error;
        if (!data.session) setInfo('Compte créé ! Ouvrez l’e-mail de confirmation envoyé par Supabase, puis connectez-vous.');
      }
    } catch (e) {
      const msg = (e as Error).message;
      setError(
        msg === 'Invalid login credentials'
          ? 'E-mail ou mot de passe incorrect.'
          : msg === 'Email not confirmed'
            ? 'Confirmez d’abord votre adresse via l’e-mail reçu.'
            : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="welcome">
      <div className="welcome-card narrow">
        <div className="brand brand-lg">
          <img src="./icon.svg" alt="" width={44} height={44} />
          <span>Ephicasse</span>
        </div>
        {!closed && (
        <div className="segmented">
          <button className={mode === 'signin' ? 'active' : ''} onClick={() => setMode('signin')}>
            Se connecter
          </button>
          <button className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>
            Créer un compte
          </button>
        </div>
        )}
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="field">
            <span>E-mail</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span>Mot de passe</span>
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && <div className="alert alert-error">{error}</div>}
          {info && <div className="alert alert-success">{info}</div>}
          <button className="btn primary" type="submit" disabled={busy}>
            {mode === 'signin' ? 'Se connecter' : 'Créer mon compte'}
          </button>
        </form>
        {!closed && (
          <button className="btn ghost small" onClick={onChangeCloud}>
            Changer de cloud / passer en mode local
          </button>
        )}
        <InstallButton className="btn ghost small" />
      </div>
    </div>
  );
}
