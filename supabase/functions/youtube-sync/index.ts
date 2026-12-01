// Ephicasse — synchronisation quotidienne des statistiques publiques YouTube.
// Pour chaque lien « youtube » d'un projet, lit les stats de la chaîne via
// l'API YouTube Data v3 et ajoute un point du jour dans les métriques du projet.
// Secrets requis : YOUTUBE_API_KEY, CRON_SECRET (SUPABASE_URL et
// SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const METRICS = {
  subs: { name: "YouTube – Abonnés", unit: "abonnés" },
  total: { name: "YouTube – Vues totales", unit: "vues" },
  daily: { name: "YouTube – Vues", unit: "vues" },
  videos: { name: "YouTube – Vidéos", unit: "vidéos" },
} as const;

function channelQuery(url: string): string | null {
  const m = url.match(/youtube\.com\/(@[\w.\-]+)/i);
  if (m) return `forHandle=${encodeURIComponent(m[1])}`;
  const c = url.match(/youtube\.com\/channel\/(UC[\w-]+)/i);
  if (c) return `id=${c[1]}`;
  return null;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) {
    return new Response("forbidden", { status: 403 });
  }
  const key = Deno.env.get("YOUTUBE_API_KEY");
  if (!key) return new Response("YOUTUBE_API_KEY manquant", { status: 500 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const today = new Date().toISOString().slice(0, 10);
  const report: unknown[] = [];

  const { data: links, error } = await db
    .from("project_links").select("project_id, user_id, url").eq("kind", "youtube");
  if (error) return new Response(error.message, { status: 500 });

  for (const link of links ?? []) {
    const q = link.url && channelQuery(link.url);
    if (!q) continue;
    const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=statistics&${q}&key=${key}`);
    const json = await res.json();
    const st = json.items?.[0]?.statistics;
    if (!st) { report.push({ url: link.url, error: json.error?.message ?? "chaîne introuvable" }); continue; }

    const ids: Record<string, string> = {};
    for (const [k, m] of Object.entries(METRICS)) {
      const { data: found } = await db.from("metrics").select("id")
        .eq("project_id", link.project_id).eq("name", m.name).maybeSingle();
      if (found) { ids[k] = found.id; continue; }
      const { data: created, error: e } = await db.from("metrics").insert({
        project_id: link.project_id, user_id: link.user_id, name: m.name, unit: m.unit, source: "YouTube (auto)",
      }).select("id").single();
      if (e) throw e;
      ids[k] = created.id;
    }

    const total = Number(st.viewCount);
    const { data: prev } = await db.from("metric_points").select("value")
      .eq("metric_id", ids.total).lt("date", today).order("date", { ascending: false }).limit(1).maybeSingle();

    const points = [
      { metric_id: ids.subs, value: Number(st.subscriberCount) },
      { metric_id: ids.total, value: total },
      { metric_id: ids.videos, value: Number(st.videoCount) },
    ];
    if (prev) points.push({ metric_id: ids.daily, value: Math.max(0, total - prev.value) });

    const { error: pe } = await db.from("metric_points").upsert(
      points.map((p) => ({ ...p, user_id: link.user_id, date: today })),
      { onConflict: "metric_id,date" },
    );
    report.push({ url: link.url, stats: st, error: pe?.message });
  }
  return Response.json({ date: today, report });
});
