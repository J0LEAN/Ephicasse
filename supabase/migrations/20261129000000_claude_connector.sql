-- Ephicasse — connecteur Claude en ligne (à exécuter une fois, après le schéma initial).
-- Chaque « adresse de connecteur » contient un jeton secret ; seule son empreinte SHA-256 est stockée ici.
create table if not exists public.mcp_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token_hash    text not null unique,
  label         text not null default 'Claude',
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);

alter table public.mcp_tokens enable row level security;

drop policy if exists "mcp_tokens_select_own" on public.mcp_tokens;
drop policy if exists "mcp_tokens_insert_own" on public.mcp_tokens;
drop policy if exists "mcp_tokens_delete_own" on public.mcp_tokens;
create policy "mcp_tokens_select_own" on public.mcp_tokens for select to authenticated using (user_id = auth.uid());
create policy "mcp_tokens_insert_own" on public.mcp_tokens for insert to authenticated with check (user_id = auth.uid());
create policy "mcp_tokens_delete_own" on public.mcp_tokens for delete to authenticated using (user_id = auth.uid());
