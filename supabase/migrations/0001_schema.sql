-- Wymeswold Fitness: tables.
-- Everything lives in its own "wymeswold" schema so it can share a Supabase project
-- with other apps without touching their tables. Add "wymeswold" to
-- Project Settings > API > Exposed schemas so the app can reach it.

create schema if not exists wymeswold;
comment on schema wymeswold is 'Wymeswold Fitness booking app. Separate from other apps in this project.';
-- Balances are never stored: a customer's balance is the sum of `remaining` on unexpired credit_lots.

create table wymeswold.packages (
  id text primary key,
  name text not null,
  price_pence integer not null check (price_pence >= 0),
  credits integer not null check (credits >= 1),
  validity_days integer check (validity_days is null or validity_days >= 1),
  active boolean not null default true
);

create table wymeswold.settings (
  id integer primary key default 1 check (id = 1),
  cancellation_window_hours integer not null default 12 check (cancellation_window_hours >= 0),
  low_credit_threshold integer not null default 1,
  bank jsonb not null default '{"accountName":"Wymeswold Fitness","sortCode":"","accountNumber":"","referenceHint":"Your full name"}'
);

create table wymeswold.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  full_name text not null check (length(trim(full_name)) > 0),
  email text not null default '',
  phone text not null default '',
  emergency_contact text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now()
);
create unique index profiles_email_unique on wymeswold.profiles (lower(email)) where email <> '';

create table wymeswold.sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz not null,
  duration_minutes integer not null default 45,
  location text not null default '',
  capacity integer not null default 14 check (capacity >= 1),
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  series_id uuid,
  notes text not null default ''
);
create index sessions_starts_at on wymeswold.sessions (starts_at);

create table wymeswold.credit_lots (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references wymeswold.profiles (id) on delete cascade,
  quantity integer not null check (quantity >= 0),
  remaining integer not null check (remaining >= 0),
  expires_at timestamptz,
  source text not null check (source in ('purchase', 'manual', 'promo', 'refund', 'import')),
  package_id text references wymeswold.packages (id),
  note text not null default '',
  created_by uuid references wymeswold.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index credit_lots_customer on wymeswold.credit_lots (customer_id);

create table wymeswold.bookings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references wymeswold.sessions (id) on delete cascade,
  customer_id uuid not null references wymeswold.profiles (id) on delete cascade,
  status text not null default 'booked' check (status in ('booked', 'cancelled', 'late_cancelled')),
  attendance text not null default 'unmarked' check (attendance in ('unmarked', 'attended', 'absent')),
  owes_credit boolean not null default false,
  lot_id uuid references wymeswold.credit_lots (id) on delete set null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create unique index bookings_one_active on wymeswold.bookings (session_id, customer_id) where status = 'booked';
create index bookings_customer on wymeswold.bookings (customer_id);

create table wymeswold.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references wymeswold.profiles (id) on delete cascade,
  lot_id uuid references wymeswold.credit_lots (id) on delete set null,
  change integer not null,
  reason text not null check (reason in ('purchase', 'manual_add', 'manual_remove', 'promo', 'booking', 'cancellation_refund', 'correction', 'expiry', 'import', 'admin_override')),
  booking_id uuid references wymeswold.bookings (id) on delete set null,
  note text not null default '',
  created_by uuid references wymeswold.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index credit_transactions_customer on wymeswold.credit_transactions (customer_id, created_at);

create table wymeswold.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references wymeswold.profiles (id) on delete cascade,
  package_id text not null references wymeswold.packages (id),
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

insert into wymeswold.settings (id) values (1);
insert into wymeswold.packages (id, name, price_pence, credits, validity_days) values
  ('pkg-payg', 'Pay As You Go', 600, 1, 90),
  ('pkg-4', '4-session block', 2200, 4, 90),
  ('pkg-8', '8-session block', 4000, 8, 90);
