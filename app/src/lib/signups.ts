/**
 * Usage personnel : on lit dans les réglages publics de Supabase Auth si les
 * inscriptions sont fermées (personne d'autre ne peut alors créer de compte).
 */
export async function signupsDisabled(url: string, anonKey: string): Promise<boolean | null> {
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/auth/v1/settings`, { headers: { apikey: anonKey } });
    if (!res.ok) return null;
    const data = (await res.json()) as { disable_signup?: boolean };
    return typeof data.disable_signup === 'boolean' ? data.disable_signup : null;
  } catch {
    return null;
  }
}

export function supabaseProjectRef(url: string | undefined): string | null {
  return (url ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i)?.[1] ?? null;
}
