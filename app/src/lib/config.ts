export interface AppConfig {
  mode: 'local' | 'supabase';
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

const KEY = 'ephicasse.config';

/** Valeurs fournies au build (fichier app/.env) — facultatives. */
export const ENV_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
export const ENV_SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';

export function loadConfig(): AppConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as AppConfig;
  } catch {
    /* ignore */
  }
  if (ENV_SUPABASE_URL && ENV_SUPABASE_ANON_KEY) {
    return { mode: 'supabase', supabaseUrl: ENV_SUPABASE_URL, supabaseAnonKey: ENV_SUPABASE_ANON_KEY };
  }
  return null;
}

export function saveConfig(config: AppConfig | null) {
  try {
    if (config) localStorage.setItem(KEY, JSON.stringify(config));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
