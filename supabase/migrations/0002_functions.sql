-- Wymeswold Fitness: business rules as database functions.
-- These mirror src/domain/engine.ts. Each runs in one transaction with row locks,
-- so two people booking the last space at once can't both get it.

-- ---------- helpers ----------

create or replace function wymeswold.current_profile_id() returns uuid
language sql stable security definer set search_path = wymeswold as $$
  select id from wymeswold.profiles where user_id = auth.uid()
$$;

create or replace function wymeswold.is_admin() returns boolean
language sql stable security definer set search_path = wymeswold as $$
  select coalesce((select role = 'admin' from wymeswold.profiles where user_id = auth.uid()), false)
$$;

create or replace function wymeswold._require_profile() returns uuid
language plpgsql stable security definer set search_path = wymeswold as $$
declare v uuid := wymeswold.current_profile_id();
begin
  if v is null then raise exception 'Please log in again'; end if;
  return v;
end $$;

create or replace function wymeswold._require_admin() returns uuid
language plpgsql stable security definer set search_path = wymeswold as $$
declare v uuid := wymeswold._require_profile();
begin
  if not wymeswold.is_admin() then raise exception 'Only the owner can do that'; end if;
  return v;
end $$;

create or replace function wymeswold.customer_balance(p_customer uuid) returns integer
language sql stable security definer set search_path = wymeswold as $$
  select coalesce(sum(remaining), 0)::int from wymeswold.credit_lots
  where customer_id = p_customer and remaining > 0 and (expires_at is null or expires_at > now())
$$;

-- Booked places per session, visible to every signed-in user (customers can't read others' bookings).
create or replace function wymeswold.session_counts() returns table (session_id uuid, booked integer)
language sql stable security definer set search_path = wymeswold as $$
  select session_id, count(*)::int from wymeswold.bookings where status = 'booked' group by session_id
$$;

-- ---------- sign-up: link to an existing customer by email, or create one ----------

create or replace function wymeswold.handle_new_user() returns trigger
language plpgsql security definer set search_path = wymeswold as $$
declare v_id uuid;
begin
  if coalesce(new.raw_user_meta_data ->> 'app', '') <> 'wymeswold' then
    return new;
  end if;
  select id into v_id from wymeswold.profiles
  where new.email is not null and lower(email) = lower(new.email) and user_id is null
  limit 1;
  if v_id is not null then
    update wymeswold.profiles set user_id = new.id where id = v_id;
  else
    insert into wymeswold.profiles (user_id, full_name, email, phone)
    values (
      new.id,
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
      lower(coalesce(new.email, '')),
      coalesce(new.raw_user_meta_data ->> 'phone', '')
    );
  end if;
  return new;
end $$;

create trigger wymeswold_on_auth_user_created after insert on auth.users
  for each row execute function wymeswold.handle_new_user();

-- ---------- profiles ----------

create or replace function wymeswold.update_profile(p_id uuid, p_full_name text, p_email text, p_phone text, p_emergency_contact text)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare v_actor uuid := wymeswold._require_profile();
begin
  if v_actor <> p_id and not wymeswold.is_admin() then raise exception 'Not allowed'; end if;
  if trim(coalesce(p_full_name, '')) = '' then raise exception 'Name is required'; end if;
  update wymeswold.profiles set
    full_name = trim(p_full_name),
    email = lower(trim(coalesce(p_email, ''))),
    phone = trim(coalesce(p_phone, '')),
    emergency_contact = trim(coalesce(p_emergency_contact, ''))
  where id = p_id;
exception when unique_violation then
  raise exception 'A customer with that email already exists';
end $$;

create or replace function wymeswold.create_customer(p_full_name text, p_email text, p_phone text)
returns uuid language plpgsql security definer set search_path = wymeswold as $$
declare v_id uuid;
begin
  perform wymeswold._require_admin();
  if trim(coalesce(p_full_name, '')) = '' then raise exception 'Name is required'; end if;
  insert into wymeswold.profiles (full_name, email, phone)
  values (trim(p_full_name), lower(trim(coalesce(p_email, ''))), trim(coalesce(p_phone, '')))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'A customer with that email already exists';
end $$;

-- ---------- bookings ----------

create or replace function wymeswold.book_session(p_session uuid, p_customer uuid, p_override boolean default false)
returns uuid language plpgsql security definer set search_path = wymeswold as $$
declare
  v_actor uuid := wymeswold._require_profile();
  v_admin boolean := wymeswold.is_admin();
  s wymeswold.sessions;
  v_lot wymeswold.credit_lots;
  v_booking uuid;
  v_count int;
begin
  p_override := coalesce(p_override, false);
  if not v_admin and (p_customer <> v_actor or p_override) then raise exception 'Not allowed'; end if;
  select * into s from wymeswold.sessions where id = p_session for update;
  if not found then raise exception 'Session not found'; end if;
  if s.status = 'cancelled' then raise exception 'This session has been cancelled'; end if;
  if s.starts_at <= now() and not p_override then raise exception 'This session has already started'; end if;
  if exists (select 1 from wymeswold.bookings where session_id = p_session and customer_id = p_customer and status = 'booked') then
    raise exception 'Already booked onto this session';
  end if;
  select count(*) into v_count from wymeswold.bookings where session_id = p_session and status = 'booked';
  if v_count >= s.capacity and not p_override then raise exception 'Sorry, this session is full'; end if;

  select * into v_lot from wymeswold.credit_lots
  where customer_id = p_customer and remaining > 0 and (expires_at is null or expires_at > now())
  order by expires_at asc nulls last, created_at asc
  limit 1 for update;

  if v_lot.id is null and not p_override then raise exception 'Not enough credits. Buy a package to book.'; end if;

  insert into wymeswold.bookings (session_id, customer_id, owes_credit, lot_id)
  values (p_session, p_customer, v_lot.id is null, v_lot.id)
  returning id into v_booking;

  if v_lot.id is not null then
    update wymeswold.credit_lots set remaining = remaining - 1 where id = v_lot.id;
    insert into wymeswold.credit_transactions (customer_id, lot_id, change, reason, booking_id, created_by)
    values (p_customer, v_lot.id, -1, 'booking', v_booking, v_actor);
  else
    insert into wymeswold.credit_transactions (customer_id, lot_id, change, reason, booking_id, note, created_by)
    values (p_customer, null, 0, 'admin_override', v_booking, 'Booked without a credit', v_actor);
  end if;
  return v_booking;
end $$;

create or replace function wymeswold.cancel_booking(p_booking uuid, p_by_admin boolean default false, p_refund boolean default null)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare
  v_actor uuid := wymeswold._require_profile();
  b wymeswold.bookings;
  s wymeswold.sessions;
  v_window int;
  v_refund boolean;
  v_lot wymeswold.credit_lots;
  v_target uuid;
begin
  p_by_admin := coalesce(p_by_admin, false);
  select * into b from wymeswold.bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if p_by_admin and not wymeswold.is_admin() then raise exception 'Only the owner can do that'; end if;
  if not wymeswold.is_admin() and b.customer_id <> v_actor then raise exception 'Not allowed'; end if;
  if b.status <> 'booked' then raise exception 'This booking is already cancelled'; end if;
  select * into s from wymeswold.sessions where id = b.session_id;
  if not p_by_admin and s.starts_at <= now() then raise exception 'This session has already started'; end if;

  select cancellation_window_hours into v_window from wymeswold.settings where id = 1;
  if p_by_admin then
    v_refund := coalesce(p_refund, true);
  else
    v_refund := s.starts_at - now() >= make_interval(hours => v_window);
  end if;

  update wymeswold.bookings set
    status = case when v_refund or p_by_admin then 'cancelled' else 'late_cancelled' end,
    cancelled_at = now(),
    owes_credit = false
  where id = p_booking;

  if v_refund and b.lot_id is not null then
    select * into v_lot from wymeswold.credit_lots where id = b.lot_id for update;
    if v_lot.id is not null and (v_lot.expires_at is null or v_lot.expires_at > now()) then
      update wymeswold.credit_lots set remaining = remaining + 1 where id = v_lot.id;
      v_target := v_lot.id;
    else
      insert into wymeswold.credit_lots (customer_id, quantity, remaining, expires_at, source, note, created_by)
      values (b.customer_id, 1, 1, null, 'refund', 'Refund after original credits expired', v_actor)
      returning id into v_target;
    end if;
    insert into wymeswold.credit_transactions (customer_id, lot_id, change, reason, booking_id, created_by)
    values (b.customer_id, v_target, 1, 'cancellation_refund', p_booking, v_actor);
  end if;
end $$;

create or replace function wymeswold.mark_attendance(p_booking uuid, p_attendance text)
returns void language plpgsql security definer set search_path = wymeswold as $$
begin
  perform wymeswold._require_admin();
  update wymeswold.bookings set attendance = p_attendance where id = p_booking and status = 'booked';
  if not found then raise exception 'Only booked customers can be marked'; end if;
end $$;

-- ---------- sessions ----------

create or replace function wymeswold.create_sessions(p_title text, p_starts_at timestamptz, p_duration_minutes int, p_location text, p_capacity int, p_notes text, p_weeks int)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare
  v_weeks int := greatest(1, least(52, coalesce(p_weeks, 1)));
  v_series uuid := case when v_weeks > 1 then gen_random_uuid() end;
  i int;
begin
  perform wymeswold._require_admin();
  if trim(coalesce(p_title, '')) = '' then raise exception 'Title is required'; end if;
  for i in 0 .. v_weeks - 1 loop
    -- Adding in local time keeps 18:30 at 18:30 across the clock change.
    insert into wymeswold.sessions (title, starts_at, duration_minutes, location, capacity, notes, series_id)
    values (
      trim(p_title),
      ((p_starts_at at time zone 'Europe/London') + make_interval(days => 7 * i)) at time zone 'Europe/London',
      p_duration_minutes, trim(coalesce(p_location, '')), p_capacity, coalesce(p_notes, ''), v_series
    );
  end loop;
end $$;

create or replace function wymeswold.update_session(p_id uuid, p_title text, p_starts_at timestamptz, p_duration_minutes int, p_location text, p_capacity int, p_notes text)
returns void language plpgsql security definer set search_path = wymeswold as $$
begin
  perform wymeswold._require_admin();
  if p_capacity < (select count(*) from wymeswold.bookings where session_id = p_id and status = 'booked') then
    raise exception 'Capacity is below the number already booked';
  end if;
  update wymeswold.sessions set title = trim(p_title), starts_at = p_starts_at, duration_minutes = p_duration_minutes,
    location = trim(p_location), capacity = p_capacity, notes = p_notes
  where id = p_id;
end $$;

create or replace function wymeswold.cancel_session(p_session uuid)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare b record;
begin
  perform wymeswold._require_admin();
  if (select status from wymeswold.sessions where id = p_session for update) = 'cancelled' then
    raise exception 'Session is already cancelled';
  end if;
  for b in select id from wymeswold.bookings where session_id = p_session and status = 'booked' loop
    perform wymeswold.cancel_booking(b.id, true, true);
  end loop;
  update wymeswold.sessions set status = 'cancelled' where id = p_session;
end $$;

-- ---------- credits ----------

create or replace function wymeswold.add_credits(p_customer_ids uuid[], p_quantity int, p_expires_at timestamptz, p_reason text, p_note text, p_package_id text default null)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare
  v_actor uuid := wymeswold._require_admin();
  v_source text := case p_reason when 'promo' then 'promo' when 'purchase' then 'purchase' when 'import' then 'import' else 'manual' end;
  v_customer uuid;
  v_lot uuid;
begin
  if p_quantity is null or p_quantity < 1 then raise exception 'Enter a whole number of credits, 1 or more'; end if;
  if p_reason not in ('manual_add', 'promo', 'purchase', 'import', 'correction') then raise exception 'Invalid reason'; end if;
  if coalesce(array_length(p_customer_ids, 1), 0) = 0 then raise exception 'Choose at least one customer'; end if;
  foreach v_customer in array p_customer_ids loop
    insert into wymeswold.credit_lots (customer_id, quantity, remaining, expires_at, source, package_id, note, created_by)
    values (v_customer, p_quantity, p_quantity, p_expires_at, v_source, p_package_id, coalesce(p_note, ''), v_actor)
    returning id into v_lot;
    insert into wymeswold.credit_transactions (customer_id, lot_id, change, reason, note, created_by)
    values (v_customer, v_lot, p_quantity, p_reason, coalesce(p_note, ''), v_actor);
  end loop;
end $$;

create or replace function wymeswold.remove_credits(p_customer uuid, p_quantity int, p_note text)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare
  v_actor uuid := wymeswold._require_admin();
  v_left int := p_quantity;
  v_take int;
  l record;
begin
  if p_quantity is null or p_quantity < 1 then raise exception 'Enter a whole number of credits, 1 or more'; end if;
  perform 1 from wymeswold.credit_lots where customer_id = p_customer for update;
  if wymeswold.customer_balance(p_customer) < p_quantity then raise exception 'They do not have that many credits'; end if;
  for l in
    select id, remaining from wymeswold.credit_lots
    where customer_id = p_customer and remaining > 0 and (expires_at is null or expires_at > now())
    order by expires_at asc nulls last, created_at asc
  loop
    exit when v_left = 0;
    v_take := least(l.remaining, v_left);
    update wymeswold.credit_lots set remaining = remaining - v_take where id = l.id;
    insert into wymeswold.credit_transactions (customer_id, lot_id, change, reason, note, created_by)
    values (p_customer, l.id, -v_take, 'manual_remove', coalesce(p_note, ''), v_actor);
    v_left := v_left - v_take;
  end loop;
end $$;

create or replace function wymeswold.set_lot_expiry(p_lot uuid, p_expires_at timestamptz)
returns void language plpgsql security definer set search_path = wymeswold as $$
begin
  perform wymeswold._require_admin();
  update wymeswold.credit_lots set expires_at = p_expires_at where id = p_lot;
end $$;

-- Writes an expiry transaction for lots past their date. Run daily by pg_cron (0004) and safe to call any time.
create or replace function wymeswold.expire_lots()
returns void language plpgsql security definer set search_path = wymeswold as $$
declare l record;
begin
  for l in select id, customer_id, remaining from wymeswold.credit_lots
           where remaining > 0 and expires_at is not null and expires_at <= now() for update
  loop
    insert into wymeswold.credit_transactions (customer_id, lot_id, change, reason)
    values (l.customer_id, l.id, -l.remaining, 'expiry');
    update wymeswold.credit_lots set remaining = 0 where id = l.id;
  end loop;
end $$;

-- ---------- packages and purchases ----------

create or replace function wymeswold.request_purchase(p_package text)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare v_actor uuid := wymeswold._require_profile();
begin
  if not exists (select 1 from wymeswold.packages where id = p_package and active) then raise exception 'Package not available'; end if;
  insert into wymeswold.purchase_requests (customer_id, package_id) values (v_actor, p_package);
end $$;

create or replace function wymeswold.assign_package(p_customer uuid, p_package text)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare p wymeswold.packages;
begin
  perform wymeswold._require_admin();
  select * into p from wymeswold.packages where id = p_package;
  if not found then raise exception 'Package not found'; end if;
  perform wymeswold.add_credits(array[p_customer], p.credits,
    case when p.validity_days is null then null else now() + make_interval(days => p.validity_days) end,
    'purchase', p.name, p.id);
end $$;

create or replace function wymeswold.mark_purchase_paid(p_purchase uuid)
returns void language plpgsql security definer set search_path = wymeswold as $$
declare r wymeswold.purchase_requests;
begin
  perform wymeswold._require_admin();
  select * into r from wymeswold.purchase_requests where id = p_purchase for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been dealt with'; end if;
  update wymeswold.purchase_requests set status = 'paid', resolved_at = now() where id = p_purchase;
  perform wymeswold.assign_package(r.customer_id, r.package_id);
end $$;

create or replace function wymeswold.reject_purchase(p_purchase uuid)
returns void language plpgsql security definer set search_path = wymeswold as $$
begin
  perform wymeswold._require_admin();
  update wymeswold.purchase_requests set status = 'rejected', resolved_at = now() where id = p_purchase and status = 'pending';
  if not found then raise exception 'This request has already been dealt with'; end if;
end $$;

-- ---------- import ----------

-- p_rows: [{"fullName","email","phone","credits","expiresAt"}]. Matches existing customers by email.
create or replace function wymeswold.import_customers(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = wymeswold as $$
declare
  r jsonb;
  v_id uuid;
  v_email text;
  v_created int := 0;
  v_updated int := 0;
begin
  perform wymeswold._require_admin();
  for r in select * from jsonb_array_elements(p_rows) loop
    v_email := lower(trim(coalesce(r ->> 'email', '')));
    v_id := null;
    if v_email <> '' then select id into v_id from wymeswold.profiles where lower(email) = v_email; end if;
    if v_id is null then
      insert into wymeswold.profiles (full_name, email, phone)
      values (trim(r ->> 'fullName'), v_email, trim(coalesce(r ->> 'phone', '')))
      returning id into v_id;
      v_created := v_created + 1;
    else
      v_updated := v_updated + 1;
    end if;
    if coalesce((r ->> 'credits')::int, 0) > 0 then
      perform wymeswold.add_credits(array[v_id], (r ->> 'credits')::int, (r ->> 'expiresAt')::timestamptz, 'import', 'Imported opening balance');
    end if;
  end loop;
  return jsonb_build_object('created', v_created, 'updated', v_updated);
end $$;
