# Beyond Expectations English Placement Test

A TanStack-requested direction was originally discussed, but this runnable starter uses React + Vite for a compact client and Supabase Edge Function backend. It is a working full-stack foundation, not a hosted production service.

## What's included
- Student email/password registration and sign-in (Supabase Auth)
- Responsive student-facing assessment UI
- Server-side question retrieval, answer checking, and scoring
- Private answer-key schema (not readable by browser clients)
- Owner-only results endpoint and CSV export
- SQL schema and 50 original A1–C1 sample items (10 per band)

## Important assessment limitation
The supplied seed set is a starter item bank. It is **not a validated CEFR exam**. The adaptive routine begins at A2 and shifts difficulty based on cumulative accuracy. The student app requests the next question until 50 questions have been answered or the bank has no unused question at the selected level. Before real student placement, calibrate the item bank, add enough parallel items at each level, validate difficulty and discrimination, and include speaking/writing assessment or label the outcome as an estimated receptive-language placement.

## 1. Create Supabase project
1. Create a project at https://supabase.com.
2. In Project Settings → API, copy the Project URL and anon/public key.
3. Copy `.env.example` to `.env` and fill the two values. Never put the service-role key in the frontend.
4. In SQL Editor, run `supabase/schema.sql`, then `supabase/seed.sql`.

## 2. Configure owner account
1. Register your own account through the app after configuring Supabase.
2. In SQL Editor, promote your account:
   ```sql
   update public.profiles
   set role='owner'
   where id=(select id from auth.users where email='YOUR_EMAIL');
   ```
3. Sign out and sign in again. Owner role is checked server-side for the dashboard endpoint.

## 3. Deploy the Edge Function
Install Supabase CLI, log in, link your project, then:
```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy placement-api
supabase secrets set APP_ORIGIN=https://YOUR_SITE_DOMAIN
```
The Supabase runtime supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. The service-role key must never be placed in `.env` or client code.

## 4. Run locally
```bash
npm install
npm run dev
```
Build:
```bash
npm run build
```
Deploy the Vite `dist` folder to Vercel. Add the two `VITE_SUPABASE_*` variables in Vercel project environment settings.

## Production hardening required before public launch
- Configure Supabase Auth email confirmation and password policies.
- Set `APP_ORIGIN` to the exact production origin; replace wildcard CORS in the function if needed.
- Add rate limiting, attempt-abuse monitoring, and server-side question selection without repeats.
- Add resumable attempts and server-enforced 60-minute expiry on every endpoint.
- Expand the question bank (at least 10–20 calibrated items per level and skill) and balance skill coverage. The included 50-item seed bank is only a starter pool. Because the prototype selects questions from the currently targeted level without balancing all skill categories, expand and calibrate the bank before using it with real students.
- Make the owner dashboard query robustly via a secured server endpoint; do not grant students access to other profiles.
- Review RLS policies and database grants; keep `private.question_bank` inaccessible via public API.
- Pilot with a representative group. A raw percentage-to-CEFR mapping is only a provisional estimate, not a CEFR certification.

## Current adaptive rule
Starts at A2. On each submitted answer, the backend checks performance to date: >=75% correct moves up one CEFR band; <40% moves down one band; otherwise it holds. This is a prototype heuristic, not a validated psychometric adaptive test.
