-- Optional. The app also expires credits each time it loads, so this is only a nightly tidy-up.
-- Needs the pg_cron extension (Database > Extensions). Skipped on shared projects.
create extension if not exists pg_cron with schema extensions;

select cron.schedule('wymeswold-expire-credits', '5 0 * * *', $$ select wymeswold.expire_lots(); $$);
