import { Planning } from './pages/Planning';
import { useEffect, useMemo, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { ToastProvider } from './components/Toast';
import { ConfirmProvider } from './components/Modal';
import { Layout } from './components/Layout';
import { BackendContext } from './lib/hooks';
import { loadConfig, saveConfig, type AppConfig } from './lib/config';
import { LocalBackend } from './lib/localBackend';
import { SupabaseBackend } from './lib/supabaseBackend';
import { seedDemo } from './lib/seed';
import type { Backend } from './lib/backend';
import { Welcome } from './pages/Welcome';
import { Login } from './pages/Login';
import { Home } from './pages/Home';
import { ProjectPage } from './pages/ProjectPage';
import { Settings } from './pages/Settings';

export default function App() {
  const [config, setConfigState] = useState<AppConfig | null>(() => loadConfig());

  const setConfig = (c: AppConfig | null) => {
    saveConfig(c);
    setConfigState(c);
  };

  return (
    <ToastProvider>
      <ConfirmProvider>
        {!config ? (
          <Welcome onDone={setConfig} />
        ) : config.mode === 'local' ? (
          <LocalGate setConfig={setConfig} />
        ) : (
          <SupabaseGate key={config.supabaseUrl} config={config} setConfig={setConfig} />
        )}
      </ConfirmProvider>
    </ToastProvider>
  );
}

let seeding: Promise<void> | null = null;

function LocalGate({ setConfig }: { setConfig: (c: AppConfig | null) => void }) {
  const backend = useMemo(() => new LocalBackend(), []);
  const [ready, setReady] = useState(!backend.isEmpty());

  useEffect(() => {
    if (ready) return;
    if (!seeding) {
      // Sentinelle posée avant le chargement pour ne pas créer l'exemple deux fois
      localStorage.setItem('ephicasse.local.projects', '[]');
      seeding = seedDemo(backend).catch(() => undefined);
    }
    seeding.then(() => setReady(true));
  }, [backend, ready]);

  if (!ready) return <div className="boot">Chargement…</div>;
  return <Shell backend={backend} setConfig={setConfig} />;
}

function SupabaseGate({ config, setConfig }: { config: AppConfig; setConfig: (c: AppConfig | null) => void }) {
  const client: SupabaseClient | null = useMemo(() => {
    try {
      return createClient(config.supabaseUrl!, config.supabaseAnonKey!, {
        auth: { persistSession: true, autoRefreshToken: true },
      });
    } catch {
      return null;
    }
  }, [config.supabaseUrl, config.supabaseAnonKey]);
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!client) return;
    client.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = client.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [client]);

  const userId = session?.user.id;
  const email = session?.user.email ?? null;
  const backend = useMemo(
    () => (client && userId ? new SupabaseBackend(client, userId, email) : null),
    [client, userId, email],
  );

  if (!client) {
    return (
      <Welcome
        onDone={setConfig}
        error="L'adresse ou la clé Supabase enregistrée est invalide. Vérifiez-les."
      />
    );
  }
  if (session === undefined) return <div className="boot">Connexion au cloud…</div>;
  if (!backend) return <Login client={client} config={config} onChangeCloud={() => setConfig(null)} />;
  return <Shell backend={backend} setConfig={setConfig} />;
}

function Shell({ backend, setConfig }: { backend: Backend; setConfig: (c: AppConfig | null) => void }) {
  return (
    <BackendContext.Provider value={backend}>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="p/:projectId" element={<ProjectPage />} />
            <Route path="p/:projectId/:tabId" element={<ProjectPage />} />
            <Route path="planning" element={<Planning />} />
            <Route path="settings" element={<Settings setConfig={setConfig} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </BackendContext.Provider>
  );
}
