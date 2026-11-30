# Wymeswold Fitness: Booking and Credit App, Design

Date: 2026-11-30
Source brief: "App Development Brief – Wymeswold Fitness" (shared by George, built for his sister, the owner and instructor).

## 1. Intent

Wymeswold Fitness runs outdoor bootcamps (max 14 people per session). Bookings and credits are currently managed by hand through spreadsheets and messages. The app replaces that: customers manage their own bookings and credits, and the owner has full control of customers, credits, sessions and attendance, from her phone.

Success: customers can book a session in a few taps without help; the owner never has to work out anyone's balance by hand.

## 2. Goals (version 1)

From the brief's priority list (section 8):

1. Customer registration and individual profiles.
2. Class timetable and booking.
3. Automatic credit deduction when booking.
4. Admin dashboard showing all customers and their credits.
5. Admin can manually add, remove and assign credits (including bulk, promotional and expiry).
6. Attendance tracking.
7. Booking cancellation with automatic credit refund.

Plus, because they fall out of the above cheaply:

- Customer views: booking history, credit balance, credit transaction history, expiry dates.
- Admin session management: create sessions, repeat weekly, set date/time/location/capacity, see who's booked, add or remove people, remaining spaces.
- Packages listed with prices (PAYG £6/1, 4-block £22/4, 8-block £40/8). Customer can request a package; the app shows bank transfer details; the owner confirms payment and the credits are allocated in one tap.
- On-screen booking confirmation (no email yet).

## 3. Non-goals (later phases)

- Online card payments (Stripe).
- Waiting lists.
- Email/SMS/push notifications and reminders (confirmations, cancellations, low credit, credits added).
- Reporting dashboard (beyond simple counts on the admin home).
- Native App Store / Play Store apps.

The data model must not block any of these.

## 4. Anti-goals

- Confusing for non-technical customers. If booking takes more than about three taps from opening the app, it's wrong.
- Credit balances that can drift or be wrong. Every change to a balance must come from a recorded transaction.
- Locked to one Supabase account. The owner's sister will set up her own Supabase; moving must be a config change, not a rebuild.

## 5. Constraints

- Supabase is not available yet. Version 1 must be fully usable in a **demo mode** with no backend.
- Mobile first (iPhone and Android browsers). Works on desktop too.
- Branding: Wymeswold Fitness logo and colours, not supplied yet. Use placeholders held in one theme file.
- UK English, £, UK date formats, Europe/London time.

## 6. Approaches considered

1. **Build directly on Supabase only.** Simplest code, but nothing can be clicked until Supabase exists. Rejected: the owner needs to try it now.
2. **Demo mode only, add the backend later from scratch.** Fast to start, but the backend work is then a rewrite. Rejected.
3. **One data layer with two implementations (chosen).** All screens talk to a single typed `api` module. A `demo` implementation stores data in the browser (localStorage) with seeded sample data. A `supabase` implementation talks to Supabase. The Supabase schema, security rules and database functions are written now as SQL migration files in the repo. Switching is an environment setting. George chose this: "just add that layer later".

## 7. Design

### Platform

- Mobile-friendly web app (installable to home screen as a PWA). No app download needed; customers open a link.
- Builder's call: Vite + React + TypeScript, Tailwind CSS, React Router. Hosting later on a free static host (Vercel or Netlify). For now the demo build can be previewed from a link.

### Roles

- `customer` (default on sign-up).
- `admin` (the owner). Set by flag on the profile; in demo mode a "switch to admin" option on the login screen.

### Data model (same shape in demo and Supabase)

- `profiles`: id, user_id (nullable, set once the customer has a login), full name, email, phone, emergency contact (optional), role, created_at.
- `sessions`: id, title, starts_at, duration_minutes, location, capacity (default 14), status (scheduled / cancelled), series_id (nullable, for weekly repeats), notes.
- `bookings`: id, session_id, customer_id, status (booked / cancelled / late_cancelled), attendance (unmarked / attended / absent), created_at, cancelled_at.
- `credit_lots`: id, customer_id, quantity, remaining, expires_at (nullable), source (purchase / manual / promo / refund), package_id (nullable), note, created_by, created_at. Each grant of credits is a lot so expiry can be tracked per grant.
- `credit_transactions`: id, customer_id, lot_id, change (+/-), reason (purchase, manual_add, manual_remove, promo, booking, cancellation_refund, correction, expiry), booking_id (nullable), note, created_by, created_at. Append-only ledger; this is the history customers and admin see.
- `packages`: id, name, price_pence, credits, validity_days (nullable), active.
- `purchase_requests`: id, customer_id, package_id, status (pending / paid / rejected), created_at, resolved_at.
- `settings`: cancellation window in hours, bank transfer details, low credit threshold.

**Balance** = sum of `remaining` on lots that are not expired. Never stored separately.

### Credit rules

- Booking uses 1 credit from the lot that expires soonest (no-expiry lots last).
- Can't book with 0 available credits, or if the session is full, cancelled, or already started.
- Cancel before the cancellation window: booking cancelled, credit returned to the same lot (if that lot has expired, a fresh refund lot with no expiry is created). Cancel inside the window: allowed but marked `late_cancelled` and no refund; the customer is warned before confirming. Admin can refund any booking manually.
- Admin cancels a whole session: all bookings refunded automatically.
- Admin removing credits takes them from lots soonest-expiring first; can't go below zero.
- Every one of these writes ledger rows. In Supabase these run as database functions (RPC) inside one transaction so balances can't go wrong under concurrent bookings; in demo mode the same logic runs in the `demo` implementation.

### Customer screens

1. Sign up / log in (email + password).
2. Home: credit balance in large type, next booked session, "Book a session" button.
3. Timetable: list grouped by day, each card shows time, location, spaces left, and a single Book / Cancel button.
4. My bookings: upcoming and past, with attendance.
5. Credits: balance, expiring soon, transaction history, packages with "Buy" (shows bank transfer details and creates a purchase request).
6. Profile: edit details, log out.

### Admin screens

1. Dashboard: today's and upcoming sessions with booked counts, pending purchase requests, active customers count.
2. Sessions: create (one-off or weekly for N weeks), edit, cancel; open a session to see the register, add/remove customers, and mark attended/absent with one tap per person.
3. Customers: searchable list with balances; customer detail shows profile, balance, lots with expiry, full transaction history, upcoming and past bookings, attendance; actions: add credits, remove credits, add promo credits, set expiry, refund a booking.
4. Bulk credits: select several customers, add N credits with optional expiry and note.
4a. Add customer (no login needed) and CSV import of existing customers and balances.
5. Purchase requests: mark paid (allocates the package credits) or reject.
6. Settings: cancellation window, bank details, packages.

### Supabase layer (written now, switched on later)

- SQL migrations in `supabase/migrations/`: tables, Row Level Security (customers see only their own data; admin sees all), and functions for book, cancel, admin credit changes, bulk add, session cancel, mark purchase paid.
- `.env` holds the Supabase URL and anon key; `VITE_DATA_MODE=demo|supabase`.
- A README section explains how the sister's Supabase gets set up: create project, run migrations, set env vars, make her account admin.

## 8. Left to the builder

- Exact component structure, styling details, icons.
- Seed data contents for demo mode.
- Test approach (unit tests on the credit rules are expected, since they are the core of the app).
- PWA manifest details.

## 9. Decisions after review

Answered by George:

- **Customers without a login.** The owner can create customer records herself and book them in and manage their credits. `profiles` has a nullable `user_id`. Customers created this way can sign up later.
- **Package expiry.** The brief gives no expiry periods, so every package defaults to 3 months. The owner can change the period for each package in Settings, or set no expiry.
- **Cancellation window.** 12 hours before the session starts. Configurable in Settings.
- **Existing customers.** There are 40 or more, so version 1 includes a **CSV import**. Columns: name, email, phone, credits, expiry date (optional). Each row creates a customer (no login) and an opening credit lot, with an `import` ledger row.

Builder's calls (George to check):

- **Demo mode is only for trying the app, not for running the business.** Data stays on each device. Real bookings need Supabase. In demo mode the "switch to admin" option is fine, because nothing is shared.
- **Account linking.** When someone signs up with an email that matches a customer the owner created, the account links to that record automatically. In Supabase this happens in a database function on sign-up.
- **Expiry clock** starts when the owner marks the payment as received (or when credits are added manually).
- **Expiry is recorded.** Expired credits write an `expiry` ledger row, so the history always explains the balance. In Supabase a daily scheduled job (pg_cron) does this, and balances also ignore expired lots on read. In demo mode the same sweep runs when the app loads.
- **The owner adds someone to a session.** It works like a normal booking and uses 1 credit. She can override a full session or a zero balance after a confirm prompt. A booking with no credit behind it is marked "owes a credit" on the register and the customer profile.
- **The owner removes someone from a session.** Their credit is always refunded. She can choose "no refund" instead, for a no-show.
- **Ledger reasons** gain `import` and `admin_override`.
