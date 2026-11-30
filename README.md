# Wymeswold Fitness

Booking and credit management web app for Wymeswold Fitness outdoor bootcamps.

Customers book sessions with credits, cancel for a refund (up to 12 hours before), buy packages by bank transfer and see their history. The owner manages sessions, registers, attendance, customers and credits from her phone.

It's a mobile-friendly website, so there's nothing to download. Customers can add it to their home screen and it behaves like an app.

## Two modes

| Mode | What it does |
|------|--------------|
| `demo` (default) | Sample data saved in the browser. Use it to try the app. Each device has its own copy, so it can't take real bookings. |
| `supabase` | The real thing. Data lives in Supabase and everyone shares it. |

Set the mode in `.env` (copy `.env.example`).

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # credit rule tests
npm run build    # production build in dist/
```

## Current setup (testing)

The live site uses the **Book1** Supabase project for now. Everything sits in its own `wymeswold` schema, so Book1's tables are never touched, and the sign-up trigger ignores any login that doesn't come from this app. The nightly expiry job (`0004`) is not installed there: the app expires credits when it loads instead.

## Switching on Supabase

1. Create a project at [supabase.com](https://supabase.com) (the free tier is fine to start).
2. In the project, open **SQL Editor** and run each file in `supabase/migrations` in order: `0001`, `0002`, `0003`. `0004` is optional: it needs **pg_cron** (Database > Extensions) and adds a nightly expiry tidy-up.
3. Under **Project Settings > API > Exposed schemas**, add `wymeswold`.
4. Under **Authentication > Sign In / Providers**, keep Email enabled. Decide whether customers must confirm their email. Turning confirmation off makes sign-up one step.
5. Copy the **Project URL** and **anon public key** from **Project Settings > API** into `.env`:
   ```
   VITE_DATA_MODE=supabase
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
6. The owner signs up in the app like any customer. Then, in the SQL Editor, make her the admin:
   ```sql
   update wymeswold.profiles set role = 'admin' where email = 'her@email.com';
   ```
7. Set the bank details and check the packages in the app under **Settings**, then import existing customers under **Settings > Import customers**.

To move to a different Supabase project later, repeat steps 1 to 6 with the new project. Moving existing data needs a database export and import.

## Hosting

`npm run build` produces static files in `dist/`, which can be hosted free on Vercel, Netlify or Cloudflare Pages. Set the three `VITE_` variables in the host's environment settings. On GitHub Pages they're set in `.github/workflows/deploy.yml`.

## How it's built

- **Vite, React, TypeScript, Tailwind.**
- `src/domain/engine.ts` holds every booking and credit rule. It's covered by `engine.test.ts`.
- `supabase/migrations/0002_functions.sql` runs the same rules inside the database, so balances stay correct even when two people book at once.
- `src/api/` contains one interface with two implementations, `demo.ts` and `supabase.ts`. The screens in `src/pages/` only talk to that interface.
- A balance is never stored. It's always the sum of unexpired credit lots, and every change is written to `credit_transactions`.

## Branding

Placeholder colours are set in `tailwind.config.js` (`brand` and `accent`). The name and logo are in `src/brand.ts` and `public/icon.svg`. Swap these when the real logo and colours arrive.

## Later phases

These are not built yet, and the data model already supports them:

- Online card payments (Stripe)
- Waiting lists
- Email and SMS reminders and notifications
- Reporting
