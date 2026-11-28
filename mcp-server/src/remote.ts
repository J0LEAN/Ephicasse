/**
 * Ephicasse — connecteur Claude « en ligne » (Supabase Edge Function, Deno).
 *
 * Claude (claude.ai, app mobile, Claude Desktop) appelle
 *   https://<projet>.supabase.co/functions/v1/ephicasse-mcp/<jeton>
 * Le jeton (« eph_… ») est généré dans Ephicasse → Paramètres ; seule son empreinte
 * SHA-256 est stockée (table mcp_tokens). La fonction ouvre ensuite une session
 * Supabase AU NOM de l'utilisateur, donc la Row Level Security s'applique comme
 * dans l'app : Claude ne voit que les données de ce compte, jamais le coffre-fort.
 *
 * Ce fichier est assemblé (npm run build:remote) en un seul fichier :
 * supabase/functions/ephicasse-mcp/index.ts, à coller dans l'éditeur Supabase.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { UserError, type Ctx } from "./context.js";
import { createEphicasseServer } from "./server.js";
import { bindCtx } from "./tool.js";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): unknown;
};

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Jeton dans le chemin (…/ephicasse-mcp/eph_xxx) ou en paramètre (?token=eph_xxx). */
export function extractToken(req: Request): string | null {
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("token");
  if (fromQuery?.startsWith("eph_")) return fromQuery;
  const seg = url.pathname.split("/").find((s) => s.startsWith("eph_"));
  return seg ?? null;
}

interface Env {
  url: string;
  anonKey: string;
  serviceKey: string;
}

function readEnv(): Env {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) throw new Error("Variables SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY absentes.");
  return { url, anonKey, serviceKey };
}

const NO_SESSION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/** Sessions utilisateur gardées en mémoire tant que la fonction reste « chaude ». */
const cache = new Map<string, { ctx: Ctx; expiresAt: number }>();

async function userCtx(env: Env, admin: SupabaseClient, hash: string, userId: string): Promise<Ctx> {
  const hit = cache.get(hash);
  if (hit && hit.ctx.userId === userId && hit.expiresAt - Date.now() > 120_000) return hit.ctx;

  // Ouvre une session au nom de l'utilisateur sans mot de passe : lien magique généré
  // côté serveur (aucun e-mail n'est envoyé) puis vérifié immédiatement.
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(userId);
  if (uErr || !u.user?.email) throw new UserError("Compte Ephicasse introuvable pour ce connecteur.");
  const { data: link, error: lErr } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  if (lErr || !link.properties?.hashed_token) throw new UserError(`Connexion impossible : ${lErr?.message ?? "lien non généré"}`);
  const sb = createClient(env.url, env.anonKey, { auth: NO_SESSION });
  const { data: s, error: sErr } = await sb.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (sErr || !s.session || !s.user) throw new UserError(`Connexion impossible : ${sErr?.message ?? "pas de session"}`);

  const ctx: Ctx = { sb, userId: s.user.id };
  cache.set(hash, { ctx, expiresAt: (s.session.expires_at ?? 0) * 1000 || Date.now() + 3_000_000 });
  return ctx;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  if (url.pathname.includes("/.well-known/")) return json(404, { error: "not_found" });

  const token = extractToken(req);
  if (!token) {
    return json(403, {
      error: "Adresse incomplète : copie l'adresse complète depuis Ephicasse → Paramètres → Connecter Claude.",
    });
  }

  const env = readEnv();
  const admin = createClient(env.url, env.serviceKey, { auth: NO_SESSION });
  const hash = await sha256Hex(token);
  const { data: rows, error } = await admin.from("mcp_tokens").select("id,user_id,last_used_at").eq("token_hash", hash).limit(1);
  if (error) return json(500, { error: `Table mcp_tokens inaccessible : ${error.message}` });
  const row = rows?.[0] as { id: string; user_id: string; last_used_at: string | null } | undefined;
  if (!row) return json(403, { error: "Adresse invalide ou révoquée. Génère une nouvelle adresse dans Ephicasse." });

  if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > 3_600_000) {
    await admin.from("mcp_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", row.id);
  }

  // Mode sans état : un serveur MCP neuf par requête, réponses JSON simples.
  const server = createEphicasseServer({ remote: true });
  bindCtx(server, () => userCtx(env, admin, hash, row.user_id));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

if (typeof Deno !== "undefined" && typeof Deno.serve === "function") {
  Deno.serve(handle);
}
