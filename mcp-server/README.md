# Ephicasse — serveur MCP pour Claude

Ce petit serveur permet à **Claude** (Claude Desktop ou Claude Code) de travailler directement dans tes
projets Ephicasse : créer des projets, des cartes sur tes tableaux, remplir tes dashboards, écrire des
notes et déposer ses créations (pages HTML, SVG, images, documents…) dans l'onglet **Fichiers**.

Il utilise le protocole [MCP](https://modelcontextprotocol.io) (Model Context Protocol) et se connecte à
ton cloud Supabase **avec ton propre compte Ephicasse** : Claude ne voit que tes données, avec exactement
les mêmes droits que toi dans l'app (Row Level Security).

> 💡 **Plus simple : le connecteur en ligne.** Le même serveur peut tourner sur ton Supabase (Edge Function
> `supabase/functions/ephicasse-mcp`, générée par `npm run build:remote` depuis `src/remote.ts`). Rien à
> installer : suis **Paramètres → Connecter Claude** dans l'app. Ce dossier reste utile pour Claude Code
> ou pour envoyer des fichiers de ton disque (`ephicasse_upload_local_file`, absent du connecteur en ligne).

> 🔒 **Le coffre-fort n'est jamais accessible à Claude.** Tes mots de passe et clés sont chiffrés dans ton
> navigateur avec ton mot de passe maître ; le serveur MCP n'a aucun outil pour les lire ou les écrire.

## 1. Installation

Prérequis : [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
cd mcp-server
npm install
npm run build
```

Le serveur compilé se trouve dans `mcp-server/dist/index.js`. Note son **chemin absolu**, par exemple :

- macOS / Linux : `/Users/moi/Ephicasse/mcp-server/dist/index.js`
- Windows : `C:\Users\moi\Ephicasse\mcp-server\dist\index.js` (dans un fichier JSON, écris chaque `\` en double : `C:\\Users\\moi\\…`)

## 2. Les 4 variables de connexion

| Variable | Où la trouver |
| --- | --- |
| `EPHICASSE_SUPABASE_URL` | Supabase → *Project Settings* → *API* → *Project URL* (ex. `https://abcd.supabase.co`) |
| `EPHICASSE_SUPABASE_ANON_KEY` | Supabase → *Project Settings* → *API* → clé **anon / public** (jamais la clé `service_role`) |
| `EPHICASSE_EMAIL` | l'email de ton compte Ephicasse |
| `EPHICASSE_PASSWORD` | le mot de passe de ton compte Ephicasse (pas le mot de passe maître du coffre-fort) |

La page **Paramètres → Connecter Claude** de l'app Ephicasse génère la configuration ci-dessous avec ton
URL et ta clé déjà remplies.

## 3. Connecter Claude

### Claude Desktop

Ouvre *Claude Desktop → Paramètres → Développeur → Modifier la configuration*, ce qui ouvre le fichier
`claude_desktop_config.json`, et ajoute :

```json
{
  "mcpServers": {
    "ephicasse": {
      "command": "node",
      "args": ["/chemin/absolu/vers/Ephicasse/mcp-server/dist/index.js"],
      "env": {
        "EPHICASSE_SUPABASE_URL": "https://xxxxxxxx.supabase.co",
        "EPHICASSE_SUPABASE_ANON_KEY": "ta-cle-anon",
        "EPHICASSE_EMAIL": "toi@example.com",
        "EPHICASSE_PASSWORD": "ton-mot-de-passe-ephicasse"
      }
    }
  }
}
```

Redémarre Claude Desktop : les outils `ephicasse_…` apparaissent dans le menu des outils.

### Claude Code

```bash
claude mcp add ephicasse \
  -e EPHICASSE_SUPABASE_URL=https://xxxxxxxx.supabase.co \
  -e EPHICASSE_SUPABASE_ANON_KEY=ta-cle-anon \
  -e EPHICASSE_EMAIL=toi@example.com \
  -e EPHICASSE_PASSWORD=ton-mot-de-passe-ephicasse \
  -- node /chemin/absolu/vers/Ephicasse/mcp-server/dist/index.js
```

Vérifie avec `claude mcp list`.

### Exemples de demandes à Claude

- « Liste mes projets Ephicasse. »
- « Dans mon projet *Appli Météo*, crée des cartes pour chaque étape de la publication sur le Play Store. »
- « Ajoute le lien Facebook https://facebook.com/maPage au projet *Mon Blog*. »
- « Voici mes visites du mois (…) : ajoute-les dans la métrique *Visiteurs du site* et crée un graphique. »
- « Crée une landing page HTML pour *Appli Météo* et enregistre-la dans ses fichiers. »

## 4. Outils disponibles

| Outil | Rôle |
| --- | --- |
| `ephicasse_list_projects` | Liste les projets (les archivés sur demande) |
| `ephicasse_get_project` | Vue d'ensemble d'un projet : liens, onglets, tableaux et cartes, dashboards, métriques, fichiers, notes |
| `ephicasse_create_project` | Crée un projet (emoji, couleur, liens rapides, onglets ; par défaut Tableau, Dashboard et Fichiers, comme dans l'app) |
| `ephicasse_update_project` | Renomme / modifie / archive un projet |
| `ephicasse_add_link` | Ajoute un lien rapide : site web, boîte mail, Facebook, Instagram, X, LinkedIn, YouTube, TikTok, Play Store, App Store, GitHub, Discord, Drive, autre |
| `ephicasse_remove_link` | Supprime un lien rapide |
| `ephicasse_add_tab` | Ouvre un onglet : tableau, dashboard, fichiers, notes, coffre-fort (vide) |
| `ephicasse_create_card` | Crée une carte (colonne, étiquettes, échéance) — marquée « créée par Claude » |
| `ephicasse_update_card` | Modifie une carte |
| `ephicasse_move_card` | Déplace une carte vers une autre colonne (ex. « Terminé ») |
| `ephicasse_delete_card` | Supprime une carte |
| `ephicasse_create_metric` | Crée une métrique (série de données : visiteurs, revenus pub…) |
| `ephicasse_add_metric_points` | Ajoute / remplace des valeurs datées d'une métrique |
| `ephicasse_add_dashboard_widget` | Ajoute un widget au dashboard : chiffre clé, courbe, barres, tableau, note |
| `ephicasse_write_notes` | Écrit dans l'onglet Notes (ajout ou remplacement) |
| `ephicasse_save_file` | Enregistre un fichier / artefact (texte ou base64) dans l'onglet Fichiers |
| `ephicasse_upload_local_file` | Envoie un fichier de ton ordinateur dans l'onglet Fichiers |
| `ephicasse_list_files` | Liste les fichiers d'un projet |
| `ephicasse_read_text_file` | Lit un fichier texte (HTML, Markdown, SVG, CSV, JSON…) |

Les projets, onglets, colonnes et métriques peuvent être désignés par leur **nom** (sans tenir compte des
majuscules ni des accents, un début de nom suffit s'il est unique) ou par leur **id**.

## 5. Sécurité

- Le serveur tourne **sur ton ordinateur** et parle à Claude uniquement par l'entrée/sortie standard.
- Il se connecte avec la clé publique *anon* et **ton** compte : la Row Level Security de Supabase limite
  tout ce qu'il fait à tes propres données. N'utilise jamais la clé `service_role`.
- Le fichier de configuration de Claude contient ton mot de passe Ephicasse en clair : garde-le privé et
  ne le partage pas. Tu peux créer un mot de passe dédié et le changer à tout moment dans Supabase.
- Le coffre-fort reste chiffré de bout en bout : ni Supabase, ni ce serveur, ni Claude ne peuvent lire tes
  mots de passe. Ne colle jamais de secret dans une conversation avec Claude.
- Les fichiers sont limités à 50 Mo chacun (limite de l'offre gratuite Supabase).

## Dépannage

- **« Configuration manquante »** : une des 4 variables n'est pas définie dans la configuration MCP.
- **« Invalid login credentials »** : email ou mot de passe incorrect, ou compte non confirmé
  (vérifie l'email de confirmation Supabase).
- **« fetch failed »** : l'URL Supabase est incorrecte ou ton ordinateur n'a pas accès à Internet.
- Les journaux du serveur s'affichent dans les logs MCP de Claude Desktop
  (*Paramètres → Développeur*) ; ils ne contiennent jamais ton mot de passe.
