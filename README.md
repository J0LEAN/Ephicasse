# Ephicasse

Gestionnaire de projets à **cartes** (dans l'esprit de Trello), pensé pour l'ordinateur et connecté à **Claude**.

**Version web : <https://pepouzeapp.com/Ephicasse/>** — rien à installer, elle s'ouvre dans le navigateur et se met à jour toute seule à chaque modification du code. La mise en ligne demande deux clics, une seule fois : voir [« Version web »](#1-version-web-rien-à-installer).

Chaque projet est une case sur la page d'accueil. Un clic l'ouvre, avec :

- **Vue d'ensemble** : des accès rapides vers ton site web, la boîte mail du projet, Facebook, Instagram, le Play Store, GitHub…, plus un résumé du tableau, des derniers chiffres et des fichiers.
- Des **onglets** que tu ouvres selon le besoin :
  - **Tableau** : colonnes et cartes à glisser-déposer (étiquettes, échéances, description).
  - **Dashboard** : un créateur de tableaux de bord. Il propose des chiffres clés, des courbes, des barres, des tableaux et des notes, sur tes propres données (visites du site, revenus pub Play Store, téléchargements…). Ces données se saisissent à la main, s'importent en CSV ou sont envoyées par Claude.
  - **Coffre-fort** : mots de passe et clés d'API, **chiffrés dans ton navigateur** avec un mot de passe maître. Ni le cloud ni Claude ne peuvent les lire.
  - **Fichiers** : images, vidéos, documents, et les créations de Claude (pages HTML, SVG…), avec un aperçu.
  - **Notes** : un bloc-notes libre.
- **Publications** : écrire une fois le texte d'une vidéo, la publier réseau par réseau en quelques clics (YouTube, TikTok, Instagram, Facebook, X, LinkedIn, Threads) ou la **programmer** : rappel à l'heure prévue, ajout à l'agenda du téléphone, et Claude peut aussi programmer. La première fois, l'app donne un petit script à exécuter dans Supabase.
- **Claude**, connecté par un serveur MCP : il peut créer des projets et des cartes, ajouter des liens, remplir les dashboards, écrire dans les notes et déposer ses fichiers. Tout ce qu'il crée est marqué « Claude ».

## Organisation du dépôt

| Dossier | Contenu |
| --- | --- |
| `app/` | L'application web (React + TypeScript + Vite). Elle s'installe comme une application sur l'ordinateur (PWA). |
| `mcp-server/` | Le serveur MCP qui connecte Claude Desktop / Claude Code à tes projets ([son README](mcp-server/README.md)). |
| `supabase/migrations/` | Le schéma de la base de données à exécuter une fois dans Supabase. |

## 1. Version web (rien à installer)

L'app est publiée automatiquement sur **GitHub Pages**, gratuit pour un dépôt public, à l'adresse <https://pepouzeapp.com/Ephicasse/> (ton domaine, relié à GitHub Pages). À chaque mise à jour de la branche `main`, le workflow [`Publier la version web`](.github/workflows/deploy-web.yml) reconstruit le site en une minute environ.

**À faire une seule fois :**

1. Sur GitHub, ouvre **Settings → Pages**. Dans *Build and deployment → Source*, choisis **GitHub Actions** (et pas *Deploy from a branch* : cette option publie seulement le README).
2. Fusionne le code dans `main` (pull request). Dans l'onglet **Actions**, le workflow « Publier la version web » se lance. Quand il est vert, le site est en ligne.
3. Si tu as fusionné avant de changer la source, relance la publication : *Actions → Publier la version web → Run workflow*.

En ouvrant le site pour la première fois, tu choisis entre le **cloud gratuit** (section 2) et l'**essai local** : les données restent alors dans ce navigateur, avec un projet d'exemple.

**Facultatif, pour ne plus jamais saisir l'URL et la clé Supabase :** dans **Settings → Secrets and variables → Actions → Variables**, crée `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis relance le workflow (*Actions → Publier la version web → Run workflow*). L'app ira alors directement à la page de connexion, sur n'importe quel ordinateur. Ces deux valeurs sont publiques par nature : la sécurité repose sur la connexion et la Row Level Security.

**Application de bureau (Windows / Mac)** : [télécharger pour Windows](https://github.com/J0LEAN/Ephicasse/releases/latest/download/Ephicasse-Setup.exe) · [pour Mac](https://github.com/J0LEAN/Ephicasse/releases/latest/download/Ephicasse.dmg). Une vraie application (dossier `desktop/`, Electron) qui s'ouvre sans navigateur et affiche toujours la dernière version en ligne : rien à réinstaller. L'installateur est fabriqué par le workflow [`Application de bureau`](.github/workflows/desktop.yml) à chaque changement de `desktop/`.

**L'installer depuis le navigateur** : clique sur **« Installer l'app »** en bas de la barre latérale (Chrome / Edge sur ordinateur et Android). Sur iPhone : Safari → *Partager* → *Sur l'écran d'accueil*. Ephicasse s'ouvre alors dans sa propre fenêtre, avec son icône.

**Mises à jour automatiques** : à chaque modification publiée, l'app installée le détecte (au démarrage, au retour sur l'app et toutes les 10 minutes). Elle se recharge toute seule dès qu'elle n'est plus au premier plan, ou tout de suite avec le bandeau « Mettre à jour ». Rien à retélécharger.

## 2. Le cloud gratuit : Supabase

Pour retrouver tes projets sur tous tes appareils et laisser Claude travailler dessus, Ephicasse utilise [Supabase](https://supabase.com). Son offre gratuite ne demande pas de carte bancaire et fournit une base de données, des comptes utilisateurs et un stockage de fichiers.

1. Crée un compte sur [supabase.com](https://supabase.com/dashboard), puis **New project**. Choisis une région en Europe et garde le mot de passe de la base dans un coin.
2. Va dans **SQL Editor → New query**, colle tout le contenu de [`supabase/migrations/20261128000000_init.sql`](supabase/migrations/20261128000000_init.sql) et clique sur **Run**. Ce script crée :
   - les tables et la sécurité, chaque utilisateur ne voyant que ses données (Row Level Security) ;
   - la mise à jour en temps réel ;
   - l'espace de stockage des fichiers.
3. Va dans **Project Settings → API** et copie l'**URL du projet** et la clé **anon / publishable**. N'utilise jamais la clé `service_role` / `secret` dans l'app.
4. Dans **Authentication → URL Configuration**, mets `https://pepouzeapp.com/Ephicasse/` dans **Site URL**. Le lien de l'e-mail de confirmation de compte ramènera à cette adresse.
5. Dans Ephicasse, choisis **« Connecter mon cloud gratuit »**, colle l'URL et la clé, puis crée ton compte.

**Limites de l'offre gratuite** (à vérifier sur [supabase.com/pricing](https://supabase.com/pricing), elles peuvent changer) :

- 500 Mo de base de données (largement suffisant pour les projets, cartes et données) ;
- **1 Go de stockage de fichiers**, 50 Mo maximum par fichier. Les vidéos remplissent vite cet espace : l'onglet Fichiers affiche l'espace utilisé ;
- un projet gratuit inutilisé pendant une semaine est mis en pause. Il suffit de le relancer depuis le tableau de bord Supabase.

## 3. Pour développer (facultatif)

Seulement pour modifier le code. Il faut [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
cd app
npm install
npm run dev
```

L'app tourne alors sur <http://localhost:5173>. Un fichier `app/.env` peut pré-remplir le cloud :

```bash
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=ta-cle-anon-ou-publishable
```

Autres hébergeurs gratuits possibles (Vercel, Netlify, Cloudflare Pages) : dossier racine `app`, commande `npm run build`, dossier publié `dist`.

## 4. Connecter Claude

**Méthode recommandée : le connecteur en ligne.** Rien à installer : il tourne sur ton Supabase (Edge Function) et fonctionne sur claude.ai, dans l'app mobile et dans Claude Desktop. L'app te guide pas à pas dans **Paramètres → Connecter Claude** :

1. Dans Supabase, exécute [`supabase/migrations/20261129000000_claude_connector.sql`](supabase/migrations/20261129000000_claude_connector.sql) dans le *SQL Editor*.
2. Dans *Edge Functions → Deploy a new function → Via Editor*, crée la fonction `ephicasse-mcp` avec le contenu de [`supabase/functions/ephicasse-mcp/index.ts`](supabase/functions/ephicasse-mcp/index.ts) (bouton « Copier le code » dans l'app), puis désactive *Verify JWT* dans ses réglages.
3. Dans Ephicasse, clique sur **Créer mon adresse**, puis **Tester**.
4. Sur [claude.ai → Paramètres → Connecteurs](https://claude.ai/settings/connectors), ajoute un connecteur personnalisé nommé *Ephicasse* avec cette adresse.

L'adresse contient un jeton secret (seule son empreinte est stockée). Elle peut être révoquée à tout moment dans les Paramètres. Le connecteur agit avec les droits de ton compte (Row Level Security) et n'a aucun accès au coffre-fort.

**Méthode avancée : serveur local avec Node.js**, pour Claude Desktop ou Claude Code. Voir [`mcp-server/README.md`](mcp-server/README.md) :

```bash
cd mcp-server
npm install
npm run build
```

Exemples de demandes à Claude :

- « Dans le projet *Mon app mobile*, crée les cartes pour préparer la publication sur le Play Store. »
- « Voici mes visites de la semaine : … Ajoute-les au dashboard et fais une courbe. »
- « Crée une landing page HTML pour mon projet et enregistre-la dans ses fichiers. »

## Sécurité

- **Row Level Security** : chaque ligne de la base appartient à un utilisateur, et Supabase refuse tout accès aux données d'un autre compte.
- **Coffre-fort chiffré de bout en bout** :
  - le chiffrement est AES-256-GCM, avec une clé dérivée du mot de passe maître (PBKDF2, 600 000 itérations) ;
  - le mot de passe maître ne quitte jamais l'appareil et **ne peut pas être récupéré** en cas d'oubli ;
  - le coffre se verrouille tout seul après 10 minutes d'inactivité ;
  - un **code PIN** (4 à 8 chiffres, propre à chaque appareil) est demandé en plus pour afficher, copier ou modifier un secret. Il reste valable 1 minute ; après 5 erreurs, le coffre se reverrouille et redemande le mot de passe maître.
- **Usage personnel** : dans Supabase, *Authentication → Sign In / Providers*, désactive *Allow new users to sign up*. Personne d'autre ne peut alors créer de compte, et la page de connexion n'affiche plus « Créer un compte » (Paramètres → Usage personnel vérifie que c'est fait).
- **Claude n'a aucun accès au coffre-fort** : le serveur MCP n'a pas d'outil pour le lire.
- Les créations HTML de Claude s'affichent dans un cadre isolé (`sandbox`), sans accès à l'app ni à tes données.

## Et ensuite ?

Pistes pour les prochaines versions :

- **Version mobile** : l'interface s'adapte déjà aux petits écrans. On pourra en faire une vraie app Android/iOS (Capacitor) ou soigner la version installable.
- **Application de bureau** native (Tauri) si l'app installée depuis le navigateur ne suffit pas.
- **Connexions directes** aux sources de données, pour remplir les dashboards automatiquement : Google Analytics, AdMob / Play Console, Facebook.
- **Connecteur Claude distant**, utilisable depuis claude.ai sans rien installer.
- **Partage** d'un projet avec d'autres personnes.
