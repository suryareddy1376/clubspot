# ClubSpot Setup Guide

Follow these steps once you have your **Supabase** project and **Google Drive OAuth** credentials ready.

## 1. Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` (e.g. `http://localhost:3000/api/drive/callback`)
- `GOOGLE_REFRESH_TOKEN` (see Step 4 below if you don't have one yet)
- `GOOGLE_DRIVE_FOLDER_ID` (optional private folder ID; leave empty to store in Drive root created by the app)

## 2. Database & Storage Setup (Supabase)

Run both SQL migrations in order in the **Supabase SQL Editor** (or with Supabase CLI `supabase db push`):

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_storage_and_bootstrap.sql`

### Recommended Supabase Auth Setting

In **Supabase Dashboard → Authentication → Providers → Email**, disable **Confirm email** / **Allow new users to sign up** under **User Signups** so no external users can self-register. Only superiors provision member accounts through the portal.

## 3. Create the First Superior Account

Run the bootstrap script after filling `.env.local`:

```bash
node scripts/bootstrap-superior.mjs "lead@kareclub.edu" "ChooseAStrongPass123" "Club Coordinator"
```

You can now sign in at `/login` and create member and superior accounts from **Accounts**.

## 4. Google Drive OAuth (`drive.file` Scope)

1. In Google Cloud Console, enable **Google Drive API**.
2. Configure OAuth Consent Screen (External in Testing mode with your personal Gmail as a test user, or Internal if approved by college Workspace admin).
3. Create an **OAuth 2.0 Client ID** (Web Application) with authorized redirect URI `http://localhost:3000/api/drive/callback` (and your production URL callback).
4. Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to `.env.local`.
5. Sign in as a Superior, open **Files → Connect Google Drive**, authorize access, and paste the generated `GOOGLE_REFRESH_TOKEN` into `.env.local` (and restart the server).
6. To switch from a personal Gmail account to the college Workspace account later, swap the Google credentials in `.env.local` without changing application code.

## 5. Free-Tier Keep-Alive

Supabase free-tier projects pause after 7 days of inactivity. A lightweight authenticated health endpoint `/api/health` is provided (returns DB connectivity status without exposing data). You can ping `/api/health` weekly from a free cron monitor if desired.

## 6. Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
