-- Ephicasse — droits d'accès aux tables (nouveaux projets Supabase : plus accordés par défaut).
-- La Row Level Security reste active : chaque utilisateur ne voit que ses propres lignes.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
