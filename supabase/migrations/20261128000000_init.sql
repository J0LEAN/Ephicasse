-- =============================================================================
-- Ephicasse — schéma initial (Supabase / PostgreSQL)
-- À exécuter une fois dans : Supabase > SQL Editor > New query > Run
-- Chaque ligne appartient à un utilisateur (user_id) et la Row Level Security
-- garantit que personne d'autre ne peut la lire ou la modifier.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Utilitaire : mise à jour automatique de updated_at
-- ---------------------------------------------------------------------------
create or replace function public.ephicasse_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Projets (les "cases" de la page d'accueil)
-- ---------------------------------------------------------------------------
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null,
  description text not null default '',
  color       text not null default '#257de0',
  icon        text not null default '📁',
  position    double precision not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Liens rapides d'un projet : site web, boîte mail, Facebook, Play Store...
create table if not exists public.project_links (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  kind        text not null default 'website',
  label       text not null default '',
  url         text not null default '',
  email       text,
  position    double precision not null default 0,
  created_at  timestamptz not null default now()
);

-- Onglets d'un projet (tableau de cartes, dashboard, coffre-fort, fichiers, notes)
create table if not exists public.project_tabs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  kind        text not null check (kind in ('board', 'dashboard', 'vault', 'files', 'notes')),
  title       text not null,
  position    double precision not null default 0,
  config      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Tableau de cartes (style Trello)
-- ---------------------------------------------------------------------------
create table if not exists public.board_columns (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  tab_id      uuid not null references public.project_tabs (id) on delete cascade,
  title       text not null,
  position    double precision not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.board_cards (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  tab_id      uuid not null references public.project_tabs (id) on delete cascade,
  column_id   uuid not null references public.board_columns (id) on delete cascade,
  title       text not null,
  description text not null default '',
  labels      text[] not null default '{}',
  due_date    date,
  position    double precision not null default 0,
  created_by  text not null default 'user' check (created_by in ('user', 'claude')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Dashboards : métriques (séries de données) + widgets
-- ---------------------------------------------------------------------------
create table if not exists public.metrics (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null,
  unit        text not null default '',
  format      text not null default 'number' check (format in ('number', 'currency', 'percent')),
  source      text not null default 'manual',
  created_at  timestamptz not null default now()
);

create table if not exists public.metric_points (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  metric_id   uuid not null references public.metrics (id) on delete cascade,
  date        date not null,
  value       double precision not null,
  created_at  timestamptz not null default now(),
  unique (metric_id, date)
);

create table if not exists public.dashboard_widgets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  tab_id      uuid not null references public.project_tabs (id) on delete cascade,
  kind        text not null check (kind in ('kpi', 'line', 'bar', 'table', 'note')),
  title       text not null default '',
  metric_ids  uuid[] not null default '{}',
  config      jsonb not null default '{}'::jsonb,
  position    double precision not null default 0,
  width       integer not null default 1 check (width between 1 and 4),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Coffre-fort (mots de passe / clés) — chiffré DANS LE NAVIGATEUR (AES-GCM).
-- Le serveur ne stocke que du texte chiffré : ni Supabase ni Claude ne peuvent
-- lire les mots de passe. Le mot de passe maître n'est jamais envoyé.
-- ---------------------------------------------------------------------------
create table if not exists public.vault_keys (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  salt        text not null,
  iterations  integer not null,
  check_iv    text not null,
  check_ct    text not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.vault_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  iv          text not null,
  ciphertext  text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Fichiers (images, vidéos, artefacts de Claude...) — métadonnées.
-- Le contenu est dans Supabase Storage, bucket "project-files",
-- chemin : <user_id>/<project_id>/<file_id>-<nom>
-- ---------------------------------------------------------------------------
create table if not exists public.files (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null,
  path        text not null unique,
  mime        text not null default 'application/octet-stream',
  size        bigint not null default 0,
  source      text not null default 'user' check (source in ('user', 'claude')),
  description text not null default '',
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Index
-- ---------------------------------------------------------------------------
create index if not exists projects_user_idx          on public.projects (user_id);
create index if not exists project_links_project_idx  on public.project_links (project_id);
create index if not exists project_tabs_project_idx   on public.project_tabs (project_id);
create index if not exists board_columns_tab_idx      on public.board_columns (tab_id);
create index if not exists board_cards_tab_idx        on public.board_cards (tab_id);
create index if not exists board_cards_column_idx     on public.board_cards (column_id);
create index if not exists metrics_project_idx        on public.metrics (project_id);
create index if not exists metric_points_metric_idx   on public.metric_points (metric_id, date);
create index if not exists dashboard_widgets_tab_idx  on public.dashboard_widgets (tab_id);
create index if not exists vault_entries_project_idx  on public.vault_entries (project_id);
create index if not exists files_project_idx          on public.files (project_id);

-- ---------------------------------------------------------------------------
-- Triggers updated_at
-- ---------------------------------------------------------------------------
drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects
  for each row execute function public.ephicasse_touch_updated_at();
drop trigger if exists project_tabs_touch on public.project_tabs;
create trigger project_tabs_touch before update on public.project_tabs
  for each row execute function public.ephicasse_touch_updated_at();
drop trigger if exists board_cards_touch on public.board_cards;
create trigger board_cards_touch before update on public.board_cards
  for each row execute function public.ephicasse_touch_updated_at();
drop trigger if exists vault_entries_touch on public.vault_entries;
create trigger vault_entries_touch before update on public.vault_entries
  for each row execute function public.ephicasse_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security : chaque utilisateur ne voit que ses propres données
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'projects', 'project_links', 'project_tabs', 'board_columns', 'board_cards',
    'metrics', 'metric_points', 'dashboard_widgets', 'vault_keys', 'vault_entries', 'files'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner_all" on public.%I', t);
    execute format(
      'create policy "owner_all" on public.%I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Temps réel : l'app se met à jour toute seule quand Claude ajoute quelque chose
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'projects', 'project_links', 'project_tabs', 'board_columns', 'board_cards',
    'metrics', 'metric_points', 'dashboard_widgets', 'vault_entries', 'files'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then
      null; -- déjà ajoutée
    end;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Stockage des fichiers (bucket privé, 50 Mo max par fichier sur l'offre gratuite)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('project-files', 'project-files', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "ephicasse_files_select" on storage.objects;
create policy "ephicasse_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "ephicasse_files_insert" on storage.objects;
create policy "ephicasse_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "ephicasse_files_update" on storage.objects;
create policy "ephicasse_files_update" on storage.objects for update to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "ephicasse_files_delete" on storage.objects;
create policy "ephicasse_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
