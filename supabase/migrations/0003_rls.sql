-- Wymeswold Fitness: row level security.
-- Customers see only their own records. The owner (role = 'admin') sees everything.
-- All changes to bookings and credits go through the functions in 0002, which check permissions.

alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.bookings enable row level security;
alter table public.credit_lots enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.packages enable row level security;
alter table public.purchase_requests enable row level security;
alter table public.settings enable row level security;

create policy "own profile or admin" on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "sessions visible" on public.sessions for select to authenticated using (true);
create policy "packages visible" on public.packages for select using (true);
create policy "settings visible" on public.settings for select to authenticated using (true);

create policy "own bookings or admin" on public.bookings for select to authenticated
  using (customer_id = public.current_profile_id() or public.is_admin());
create policy "own lots or admin" on public.credit_lots for select to authenticated
  using (customer_id = public.current_profile_id() or public.is_admin());
create policy "own transactions or admin" on public.credit_transactions for select to authenticated
  using (customer_id = public.current_profile_id() or public.is_admin());
create policy "own purchases or admin" on public.purchase_requests for select to authenticated
  using (customer_id = public.current_profile_id() or public.is_admin());

-- The owner edits settings and packages directly.
create policy "admin edits settings" on public.settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admin edits packages" on public.packages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Internal helpers should not be callable from the app.
revoke execute on function public.expire_lots() from anon, authenticated;
revoke execute on function public.handle_new_user() from anon, authenticated;
