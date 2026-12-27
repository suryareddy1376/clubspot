# ClubSpot (`main`)

ClubSpot is a club management portal for events, attendance, team management, multi-round marks, Excel import/export, member directories, confidential Google Drive files, and restricted audit logs.

> Note: This `main` branch holds the original **Supabase + Vercel + Google Drive** version of ClubSpot. For the latest AWS Amplify Gen 3 deployment with the updated white/orange and dark design system, barcode ID verification, strict session-only member attendance, and super-admin clear activity log, see the `aws-migration-with-updated-design` branch.

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend & Auth:** Supabase (Postgres with RLS, Auth, Storage)
- **Confidential File Storage:** Google Drive API (OAuth 2.0 `drive.file` scope)
- **Data:** ExcelJS (`.xlsx` import/export), Zod (validation)
- **Testing:** Vitest, Testing Library, ESLint, TypeScript

## Roles and Permissions

| Capability | Member | Superior | Super Admin |
| --- | --- | --- | --- |
| View events, roster, teams, directory | Yes | Yes | Yes |
| Edit own profile and photo | Yes | Yes | Yes |
| Mark attendance (when assigned as volunteer) | Yes | Yes | Yes |
| Create/edit/archive/delete events, sessions, rounds | No | Yes | Yes |
| Manage teams, participants, and Excel imports | No | Yes | Yes |
| Enter marks and view event/overall analytics & exports | No | Yes | Yes |
| Access confidential Google Drive Files Vault | No | Yes | Yes |
| Create, edit, and deactivate member accounts | No | Yes | Yes |
| View Activity Log (`/admin/activity`) | No | No | Yes |

## Routes

- Public: `/`, `/login`, `/api/health`
- Member+: `/events`, `/events/[id]`, `/participants`, `/participants/[id]`, `/members`, `/members/[id]`, `/profile`
- Superior+: `/dashboard`, `/files`, `/admin/members`
- Super Admin: `/admin/activity`

## Database Migrations (Supabase)

Run in order in the Supabase SQL Editor (or with `supabase db push`):

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_storage_and_bootstrap.sql`
3. `supabase/migrations/0003_event_archive.sql`
4. `supabase/migrations/0004_super_admin_activity.sql`
5. `supabase/migrations/0005_volunteers_teams_rounds.sql`
6. `supabase/migrations/0006_sessions_attendance.sql`
7. `supabase/migrations/0007_normalize_departments.sql`
8. `supabase/migrations/0008_marks_and_session_guards.sql`

For full setup steps (environment variables, account bootstrapping, and Google Drive OAuth), see [SETUP.md](./SETUP.md).

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

- `NEXT_PUBLIC_APP_URL`, `CLUB_TIMEZONE`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`
- `ENABLE_DRIVE_OAUTH_SETUP` (keep `false` in production)

## Local Development and Checks

Requires Node.js `22.x`.

```bash
npm install
npm run dev
```

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
