-- Daily credit expiry at 00:05 UTC. Needs the pg_cron extension (Database > Extensions in Supabase).
create extension if not exists pg_cron with schema extensions;

select cron.schedule('expire-credits', '5 0 * * *', $$ select public.expire_lots(); $$);
