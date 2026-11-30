-- Ephicasse — publications programmées (à exécuter une fois dans le SQL Editor).
create table if not exists public.scheduled_posts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id    uuid not null references public.projects (id) on delete cascade,
  file_id       uuid references public.files (id) on delete set null,
  title         text not null default '',
  description   text not null default '',
  hashtags      text not null default '',
  networks      text[] not null default '{}',
  overrides     jsonb not null default '{}'::jsonb,
  done          text[] not null default '{}',
  scheduled_at  timestamptz not null,
  status        text not null default 'planned' check (status in ('planned', 'published')),
  created_by    text not null default 'user' check (created_by in ('user', 'claude')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists scheduled_posts_user_date on public.scheduled_posts (user_id, scheduled_at);

alter table public.scheduled_posts enable row level security;
drop policy if exists "scheduled_posts_own" on public.scheduled_posts;
create policy "scheduled_posts_own" on public.scheduled_posts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop trigger if exists scheduled_posts_touch on public.scheduled_posts;
create trigger scheduled_posts_touch before update on public.scheduled_posts
  for each row execute function public.ephicasse_touch_updated_at();

do $$
begin
  alter publication supabase_realtime add table public.scheduled_posts;
exception when duplicate_object then
  null;
end;
$$;
