# Wymeswold Fitness Booking App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build version 1 of the booking and credit app. It runs fully in demo mode now and is ready to switch to Supabase.

**Architecture:** A pure TypeScript credit engine (`src/domain/engine.ts`) holds every booking and credit rule and is unit tested. A typed `Api` interface (`src/api/types.ts`) has two implementations: `demo` (localStorage, runs the engine) and `supabase` (calls the SQL functions in `supabase/migrations`). The React screens only talk to `Api`.

**Tech Stack:** Vite, React 18, TypeScript, Tailwind CSS 3, React Router 6, Vitest, @supabase/supabase-js.

**Spec:** `docs/superpowers/specs/2026-11-30-booking-app-design.md`

## Global Constraints

- UK English copy, £ prices, `en-GB` dates, Europe/London time. No em dashes in copy.
- Mobile first. Tap targets at least 44px. Booking takes 3 taps or fewer from the home screen.
- Capacity default 14. Cancellation window default 12 hours. Package expiry default 90 days. Packages: PAYG £6/1, 4-session block £22/4, 8-session block £40/8.
- A balance is never stored. It is the sum of `remaining` on unexpired lots. Every balance change writes a ledger row.
- Brand colours and logo live only in `tailwind.config.js` and `src/brand.ts` (placeholders for now).
- `VITE_DATA_MODE=demo|supabase`. Defaults to `demo`.

## Review Focus

1. Booking the same session twice: second attempt rejected with "already booked" (engine test).
2. Cancelling a session that has already started: rejected (engine test).
3. Credits expiring between booking and cancelling: refund goes into a new lot with no expiry (engine test).
4. CSV with blank lines, quoted commas, a header in a different case, or a bad date: valid rows imported, bad rows reported by line number (CSV test).
5. Removing more credits than a customer has: rejected, balance unchanged (engine test).

---

### Task 1: Scaffold

**Files:** `package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `src/main.tsx`, `src/index.css`, `src/brand.ts`, `.gitignore`, `.env.example`

- [ ] Create the Vite React TS app, add Tailwind, React Router, Vitest and supabase-js.
- [ ] Run `npm run build` and `npx vitest run`. Expected: both exit 0.
- [ ] Commit.

### Task 2: Domain types and credit engine

**Files:** `src/domain/types.ts`, `src/domain/engine.ts`, `src/domain/engine.test.ts`

**Produces:** `type Db` holding `profiles, sessions, bookings, lots, txns, packages, purchases, settings`. The engine functions are pure: `(db: Db, args, now: Date) => Db`, and they throw `EngineError(message)` when a rule is broken.
- `balance(db, customerId, now): number`
- `bookSession(db, {customerId, sessionId, actorId, override?}, now)`
- `cancelBooking(db, {bookingId, actorId, refund?: boolean}, now)`. When the customer cancels, `refund` is undefined and the window decides. When the admin cancels, it defaults to true.
- `addCredits(db, {customerIds[], quantity, expiresAt|null, source, reason, note, actorId}, now)`
- `removeCredits(db, {customerId, quantity, note, actorId}, now)`
- `cancelSession(db, {sessionId, actorId}, now)`
- `markAttendance(db, {bookingId, attendance})`
- `markPurchasePaid(db, {purchaseId, actorId}, now)`
- `expireLots(db, now)`
- `createSessions(db, {template, weeks}, now)`

Tests: capacity full rejects, zero balance rejects, override books and sets `owesCredit`, soonest-expiry lot is used first, cancel outside 12h refunds the same lot, cancel inside 12h becomes `late_cancelled` with no refund, an expired lot refunds to a new lot, session cancel refunds everyone, removing too many rejects, expiry writes an `expiry` txn, purchase paid creates a lot that expires 90 days after payment, weekly repeat creates N sessions 7 days apart, plus the Review Focus items 1, 2, 3 and 5.

### Task 3: CSV import

**Files:** `src/domain/csv.ts`, `src/domain/csv.test.ts`

**Produces:** `parseCustomerCsv(text): {rows: ImportRow[], errors: {line, message}[]}` and engine `importCustomers(db, rows, actorId, now)`. Headers are matched case-insensitively: name, email, phone, credits, expiry (`dd/mm/yyyy` or `yyyy-mm-dd`). Tests: Review Focus item 4.

### Task 4: Api interface and demo implementation

**Files:** `src/api/types.ts`, `src/api/demo.ts`, `src/api/seed.ts`, `src/api/index.ts`

**Produces:** `interface Api` with async methods covering auth (signUp, signIn, signOut, currentUser), customer reads, and the admin actions that mirror the engine. `api` is exported from `src/api/index.ts`, picked by `VITE_DATA_MODE`. Demo stores `Db` in localStorage under `wf-demo-db`, wrapped in try/catch, and seeds about 12 customers, 3 weeks of sessions and some bookings.

### Task 5: App shell, auth and customer screens

**Files:** `src/App.tsx`, `src/auth.tsx`, `src/components/*`, `src/pages/customer/*`, `src/pages/Login.tsx`

Covers spec section 7, customer screens 1 to 6, with a bottom tab bar. Demo login shows "Try as customer" and "Try as admin".

### Task 6: Admin screens

**Files:** `src/pages/admin/*`

Covers spec section 7, admin screens 1 to 6 plus 4a (add customer, CSV import).

### Task 7: Supabase layer

**Files:** `supabase/migrations/0001_schema.sql`, `0002_functions.sql`, `0003_rls.sql`, `src/api/supabase.ts`

Tables, RLS, and plpgsql functions mirroring the engine (`book_session`, `cancel_booking`, `add_credits`, `remove_credits`, `cancel_session`, `mark_purchase_paid`, `expire_lots`, `import_customers`). The `handle_new_user` trigger links an account to an existing profile by email. pg_cron schedules `expire_lots` daily.

### Task 8: Docs, PWA, preview

**Files:** `README.md`, `public/manifest.webmanifest`, `public/icon.svg`

Covers the README Supabase setup guide, then build and publish the demo preview.
