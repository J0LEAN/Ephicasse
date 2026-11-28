// Assemble src/remote.ts en UN fichier pour Supabase Edge Functions (à coller dans l'éditeur).
// Les dépendances npm restent des imports « npm:… » résolus par Deno.
import { build } from "esbuild";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgs = ["@modelcontextprotocol/sdk", "@supabase/supabase-js", "zod"];
const version = (p) => JSON.parse(readFileSync(resolve(root, "node_modules", p, "package.json"), "utf8")).version;
const alias = Object.fromEntries(pkgs.map((p) => [p, `npm:${p}@${version(p)}`]));

const result = await build({
  entryPoints: [resolve(root, "src/remote.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  write: false,
  alias,
  external: ["npm:*", "node:*"],
  legalComments: "none",
});

const banner = `// Ephicasse — connecteur Claude (Supabase Edge Function « ephicasse-mcp »).
// FICHIER GÉNÉRÉ par mcp-server/scripts/build-remote.mjs — ne pas modifier à la main.
// À coller tel quel dans Supabase → Edge Functions → Deploy a new function → Via Editor.
`;
const code = banner + result.outputFiles[0].text;
for (const out of [resolve(root, "../supabase/functions/ephicasse-mcp/index.ts")]) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, code);
  console.log(`${out} (${(code.length / 1024).toFixed(1)} Ko)`);
}
