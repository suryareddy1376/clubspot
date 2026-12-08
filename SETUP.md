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
3. `supabase/migrations/0003_event_archive.sql`
4. `supabase/migrations/0004_super_admin_activity.sql`

### Recommended Supabase Auth Setting

In **Supabase Dashboard → Authentication → Providers → Email**, disable **Confirm email** / **Allow new users to sign up** under **User Signups** so no external users can self-register. Only superiors provision member accounts through the portal.

## 3. Create the First Superior Account

Run the bootstrap script after filling `.env.local`:

```bash
node scripts/bootstrap-superior.mjs "lead@kareclub.edu" "ChooseAStrongPass123" "Club Coordinator"
```

You can now sign in at `/login` and create member and superior accounts from **Accounts**.

To grant your own account the hidden Super Admin role, promote it manually in
the Supabase SQL Editor after creating the account. Replace the email below
with the account you control; Super Admin promotion is intentionally not
available in the portal:

```sql
UPDATE public.members
SET role = 'super_admin', is_active = true
WHERE email = 'your-super-admin-email@klu.ac.in';
```

The private **Activity Log** is visible only to Super Admins. Members and
superiors cannot see Super Admin accounts in directories, account lists, or
enrollment search, and the audit log is append-only.

To bootstrap an individual member account directly from the command line, run:

```bash
node scripts/bootstrap-member.mjs "member@klu.ac.in" "ChooseAStrongPass123" "Member Name"
```

## 4. Google Drive OAuth (`drive.file` Scope)

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project and enable **Google Drive API**.
2. Open **Google Auth Platform → Branding / Audience (OAuth Consent Screen)**:
   - Choose **External** (Testing mode) for personal Gmail, or **Internal** if using a college Workspace domain.
   - If External in Testing mode, add your Gmail under **Test users**.
   - Under **Data Access (Scopes)**, add `https://www.googleapis.com/auth/drive.file`.
3. Open **Clients → Create Client → Web application**:
   - **Authorized JavaScript origins:**
     - `https://clubspot-824t.vercel.app`
     - `http://localhost:3000`
   - **Authorized redirect URIs:**
     - `https://clubspot-824t.vercel.app/api/drive/callback`
     - `http://localhost:3000/api/drive/callback`
4. Copy the generated **Client ID** and **Client Secret** into `.env.local` and Vercel **Environment Variables** (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), and set `NEXT_PUBLIC_APP_URL=https://clubspot-824t.vercel.app` on Vercel.
5. Sign in as a Superior, open **Files → Connect Google Drive**, complete the Google consent prompt, and copy the returned `GOOGLE_REFRESH_TOKEN` into `.env.local` and Vercel **Environment Variables** (plus optional `GOOGLE_DRIVE_FOLDER_ID`), then redeploy Vercel.
6. To switch from a personal Gmail account to the college Workspace account later, swap the Google credentials in `.env.local` / Vercel without changing application code.

## 5. Free-Tier Keep-Alive

Supabase free-tier projects pause after 7 days of inactivity. A lightweight authenticated health endpoint `/api/health` is provided (returns DB connectivity status without exposing data). You can ping `/api/health` weekly from a free cron monitor if desired.

## 6. Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
