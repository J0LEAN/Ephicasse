-- Synchronisation quotidienne des stats YouTube (fonction youtube-sync).
-- Avant : créer le secret Vault « youtube_cron_secret » (même valeur que le
-- secret CRON_SECRET de la fonction) : select vault.create_secret('<valeur>', 'youtube_cron_secret');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'youtube-sync-daily',
  '17 5 * * *',
  $$
  select net.http_post(
    url := 'https://rasroxbufkrmpjtdbein.supabase.co/functions/v1/youtube-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'youtube_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
