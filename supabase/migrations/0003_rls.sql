-- Wymeswold Fitness: row level security.
-- Customers see only their own records. The owner (role = 'admin') sees everything.
-- All changes to bookings and credits go through the functions in 0002, which check permissions.

alter table wymeswold.profiles enable row level security;
alter table wymeswold.sessions enable row level security;
alter table wymeswold.bookings enable row level security;
alter table wymeswold.credit_lots enable row level security;
alter table wymeswold.credit_transactions enable row level security;
alter table wymeswold.packages enable row level security;
alter table wymeswold.purchase_requests enable row level security;
alter table wymeswold.settings enable row level security;

create policy "own profile or admin" on wymeswold.profiles for select to authenticated
  using (user_id = auth.uid() or wymeswold.is_admin());

create policy "sessions visible" on wymeswold.sessions for select to authenticated using (true);
create policy "packages visible" on wymeswold.packages for select using (true);
create policy "settings visible" on wymeswold.settings for select to authenticated using (true);

create policy "own bookings or admin" on wymeswold.bookings for select to authenticated
  using (customer_id = wymeswold.current_profile_id() or wymeswold.is_admin());
create policy "own lots or admin" on wymeswold.credit_lots for select to authenticated
  using (customer_id = wymeswold.current_profile_id() or wymeswold.is_admin());
create policy "own transactions or admin" on wymeswold.credit_transactions for select to authenticated
  using (customer_id = wymeswold.current_profile_id() or wymeswold.is_admin());
create policy "own purchases or admin" on wymeswold.purchase_requests for select to authenticated
  using (customer_id = wymeswold.current_profile_id() or wymeswold.is_admin());

-- The owner edits settings and packages directly.
create policy "admin edits settings" on wymeswold.settings for update to authenticated
  using (wymeswold.is_admin()) with check (wymeswold.is_admin());
create policy "admin edits packages" on wymeswold.packages for all to authenticated
  using (wymeswold.is_admin()) with check (wymeswold.is_admin());

-- Access for the API roles. Row level security above still decides which rows they see.
grant usage on schema wymeswold to anon, authenticated, service_role;
grant select on all tables in schema wymeswold to authenticated;
grant select on wymeswold.packages to anon;
grant update on wymeswold.settings to authenticated;
grant insert, update, delete on wymeswold.packages to authenticated;
grant all on all tables in schema wymeswold to service_role;

-- Functions check permissions themselves; only signed-in users may call them.
revoke execute on all functions in schema wymeswold from public, anon;
grant execute on all functions in schema wymeswold to authenticated, service_role;
revoke execute on function wymeswold.handle_new_user() from authenticated;
