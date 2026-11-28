# Ephicasse

Gestionnaire de projets à **cartes** (dans l'esprit de Trello), pensé pour l'ordinateur et connecté à **Claude**.

Chaque projet est une case sur la page d'accueil. Un clic l'ouvre, avec :

- **Vue d'ensemble** : des accès rapides vers ton site web, la boîte mail du projet, Facebook, Instagram, le Play Store, GitHub…, plus un résumé du tableau, des derniers chiffres et des fichiers.
- Des **onglets** que tu ouvres selon le besoin :
  - **Tableau** : colonnes et cartes à glisser-déposer (étiquettes, échéances, description).
  - **Dashboard** : un créateur de tableaux de bord. Il propose des chiffres clés, des courbes, des barres, des tableaux et des notes, sur tes propres données (visites du site, revenus pub Play Store, téléchargements…). Ces données se saisissent à la main, s'importent en CSV ou sont envoyées par Claude.
  - **Coffre-fort** : mots de passe et clés d'API, **chiffrés dans ton navigateur** avec un mot de passe maître. Ni le cloud ni Claude ne peuvent les lire.
  - **Fichiers** : images, vidéos, documents, et les créations de Claude (pages HTML, SVG…), avec un aperçu.
  - **Notes** : un bloc-notes libre.
- **Claude**, connecté par un serveur MCP : il peut créer des projets et des cartes, ajouter des liens, remplir les dashboards, écrire dans les notes et déposer ses fichiers. Tout ce qu'il crée est marqué « Claude ».

## Organisation du dépôt

| Dossier | Contenu |
| --- | --- |
| `app/` | L'application web (React + TypeScript + Vite). Elle s'installe comme une application sur l'ordinateur (PWA). |
| `mcp-server/` | Le serveur MCP qui connecte Claude Desktop / Claude Code à tes projets ([son README](mcp-server/README.md)). |
| `supabase/migrations/` | Le schéma de la base de données à exécuter une fois dans Supabase. |

## 1. Essayer tout de suite (mode local)

Il faut [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
cd app
npm install
npm run dev
```

Ouvre <http://localhost:5173> puis choisis **« Essayer en local »**. Les données restent dans ce navigateur, et un projet d'exemple est créé pour découvrir l'app.

## 2. Le cloud gratuit : Supabase

Pour retrouver tes projets sur tous tes appareils et laisser Claude travailler dessus, Ephicasse utilise [Supabase](https://supabase.com). Son offre gratuite ne demande pas de carte bancaire et fournit une base de données, des comptes utilisateurs et un stockage de fichiers.

1. Crée un compte sur [supabase.com](https://supabase.com/dashboard), puis **New project**. Choisis une région en Europe et garde le mot de passe de la base dans un coin.
2. Va dans **SQL Editor → New query**, colle tout le contenu de [`supabase/migrations/20261128000000_init.sql`](supabase/migrations/20261128000000_init.sql) et clique sur **Run**. Ce script crée :
   - les tables et la sécurité, chaque utilisateur ne voyant que ses données (Row Level Security) ;
   - la mise à jour en temps réel ;
   - l'espace de stockage des fichiers.
3. Va dans **Project Settings → API** et copie l'**URL du projet** et la clé **anon / publishable**. N'utilise jamais la clé `service_role` / `secret` dans l'app.
4. Dans **Authentication → URL Configuration**, mets l'adresse de ton app dans **Site URL** (par exemple `http://localhost:5173` pour commencer). Le lien de l'e-mail de confirmation de compte ramènera à cette adresse.
5. Dans Ephicasse, choisis **« Connecter mon cloud gratuit »**, colle l'URL et la clé, puis crée ton compte.

Tu peux aussi pré-remplir l'URL et la clé avec un fichier `app/.env` :

```bash
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=ta-cle-anon-ou-publishable
```

**Limites de l'offre gratuite** (à vérifier sur [supabase.com/pricing](https://supabase.com/pricing), elles peuvent changer) :

- 500 Mo de base de données (largement suffisant pour les projets, cartes et données) ;
- **1 Go de stockage de fichiers**, 50 Mo maximum par fichier. Les vidéos remplissent vite cet espace : l'onglet Fichiers affiche l'espace utilisé ;
- un projet gratuit inutilisé pendant une semaine est mis en pause. Il suffit de le relancer depuis le tableau de bord Supabase.

## 3. Mettre l'app en ligne (gratuit)

L'app est un site statique. Elle s'héberge gratuitement sur **Vercel**, **Netlify** ou **Cloudflare Pages** :

| Réglage | Valeur |
| --- | --- |
| Dossier racine | `app` |
| Commande de build | `npm run build` |
| Dossier publié | `dist` |

Ajoute ensuite l'adresse obtenue dans **Site URL** (étape 2.4).

**L'installer comme une application sur l'ordinateur** : ouvre Ephicasse dans Chrome ou Edge, puis clique sur l'icône **« Installer »** dans la barre d'adresse. L'app s'ouvre alors dans sa propre fenêtre, avec son icône.

## 4. Connecter Claude

Tout est expliqué dans l'app (**Connecter Claude**, en bas de la barre latérale) et dans [`mcp-server/README.md`](mcp-server/README.md). En résumé :

```bash
cd mcp-server
npm install
npm run build
```

Ajoute ensuite le serveur dans Claude Desktop (fichier `claude_desktop_config.json`) ou dans Claude Code (`claude mcp add …`). L'app génère la configuration avec ton URL et ta clé déjà remplies.

Exemples de demandes à Claude :

- « Dans le projet *Mon app mobile*, crée les cartes pour préparer la publication sur le Play Store. »
- « Voici mes visites de la semaine : … Ajoute-les au dashboard et fais une courbe. »
- « Crée une landing page HTML pour mon projet et enregistre-la dans ses fichiers. »

## Sécurité

- **Row Level Security** : chaque ligne de la base appartient à un utilisateur, et Supabase refuse tout accès aux données d'un autre compte.
- **Coffre-fort chiffré de bout en bout** :
  - le chiffrement est AES-256-GCM, avec une clé dérivée du mot de passe maître (PBKDF2, 600 000 itérations) ;
  - le mot de passe maître ne quitte jamais l'appareil et **ne peut pas être récupéré** en cas d'oubli ;
  - le coffre se verrouille tout seul après 10 minutes d'inactivité.
- **Claude n'a aucun accès au coffre-fort** : le serveur MCP n'a pas d'outil pour le lire.
- Les créations HTML de Claude s'affichent dans un cadre isolé (`sandbox`), sans accès à l'app ni à tes données.

## Et ensuite ?

Pistes pour les prochaines versions :

- **Version mobile** : l'interface s'adapte déjà aux petits écrans. On pourra en faire une vraie app Android/iOS (Capacitor) ou soigner la version installable.
- **Application de bureau** native (Tauri) si l'app installée depuis le navigateur ne suffit pas.
- **Connexions directes** aux sources de données, pour remplir les dashboards automatiquement : Google Analytics, AdMob / Play Console, Facebook.
- **Connecteur Claude distant**, utilisable depuis claude.ai sans rien installer.
- **Partage** d'un projet avec d'autres personnes.
