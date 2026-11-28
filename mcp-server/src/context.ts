import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Error whose message is safe and useful to show to Claude / the user. */
export class UserError extends Error {}

export interface Ctx {
  sb: SupabaseClient;
  userId: string;
}

export const BUCKET = "project-files";
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // limite par fichier de l'offre gratuite Supabase

let ctxPromise: Promise<Ctx> | null = null;

function readEnv() {
  const url = process.env.EPHICASSE_SUPABASE_URL?.trim();
  const anonKey = process.env.EPHICASSE_SUPABASE_ANON_KEY?.trim();
  const email = process.env.EPHICASSE_EMAIL?.trim();
  const password = process.env.EPHICASSE_PASSWORD;
  const missing = [
    !url && "EPHICASSE_SUPABASE_URL",
    !anonKey && "EPHICASSE_SUPABASE_ANON_KEY",
    !email && "EPHICASSE_EMAIL",
    !password && "EPHICASSE_PASSWORD",
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new UserError(
      `Configuration manquante : ${missing.join(", ")}. ` +
        "Ajoute ces variables d'environnement dans la configuration MCP de Claude " +
        "(voir mcp-server/README.md, section « Connecter Claude »).",
    );
  }
  return { url: url!, anonKey: anonKey!, email: email!, password: password! };
}

async function connect(): Promise<Ctx> {
  const env = readEnv();
  const sb = createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const { data, error } = await sb.auth.signInWithPassword({
    email: env.email,
    password: env.password,
  });
  if (error || !data.user) {
    throw new UserError(
      `Connexion à Ephicasse (Supabase) impossible : ${error?.message ?? "utilisateur introuvable"}. ` +
        "Vérifie EPHICASSE_SUPABASE_URL, EPHICASSE_SUPABASE_ANON_KEY, EPHICASSE_EMAIL et EPHICASSE_PASSWORD.",
    );
  }
  console.error(`[ephicasse-mcp] connecté en tant que l'utilisateur ${data.user.id}`);
  return { sb, userId: data.user.id };
}

function startConnect(): Promise<Ctx> {
  ctxPromise = connect().catch((err) => {
    ctxPromise = null;
    throw err;
  });
  return ctxPromise;
}

/** Lazily signs in on first use; a failed attempt is retried on the next call. */
export async function getCtx(): Promise<Ctx> {
  if (!ctxPromise) return startConnect();
  const ctx = await ctxPromise;
  // getSession() refreshes the access token if it has expired; if that fails, sign in again once.
  const { data, error } = await ctx.sb.auth.getSession();
  if (error || !data.session) return startConnect();
  return ctx;
}

interface PgResult<T> {
  data: T | null;
  error: { message: string; details?: string | null; hint?: string | null } | null;
}

/**
 * Awaits a supabase-js query and throws a readable error on failure.
 * Rows are untyped (no generated DB types), so the caller states the row type.
 */
export async function q<T = unknown>(query: PromiseLike<PgResult<unknown>>): Promise<T> {
  const { data, error } = await query;
  if (error) {
    const extra = [error.details, error.hint].filter(Boolean).join(" — ");
    throw new UserError(`Erreur Supabase : ${error.message}${extra ? ` (${extra})` : ""}`);
  }
  return data as T;
}
