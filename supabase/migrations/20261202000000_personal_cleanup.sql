-- Ephicasse personnel : plus de coffre-fort, fichiers rangés sur le PC.
delete from public.project_tabs where kind = 'vault';
alter table public.project_tabs drop constraint if exists project_tabs_kind_check;
alter table public.project_tabs add constraint project_tabs_kind_check check (kind in ('board', 'dashboard', 'files', 'notes'));
drop table if exists public.vault_entries;
drop table if exists public.vault_keys;

-- Ancienne synchro YouTube automatique (abandonnée).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'youtube-sync-daily';
  end if;
end $$;
delete from vault.secrets where name = 'youtube_cron_secret';
