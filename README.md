# ClubSpot (`feat/aws-full-migration`)

ClubSpot is a club management portal for events, attendance, barcode ID verification, team management, multi-round marks, Excel import/export, member directories, confidential files, and restricted audit logs.

> Note: This branch contains the AWS Amplify Gen 3 migration and the redesigned landing page (3D holographic member pass + CSS transitions). For the unified design system across all portal pages, strict session-only member attendance, and super-admin clear activity log, see `aws-migration-with-updated-design`.

**Live site:** https://clubspot.amplify.app

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend & Hosting:** AWS Amplify Gen 3 (managed Postgres, Auth, hosting)
- **File & Photo Storage:** Amazon S3 (private buckets with SSE-S3 AES-256 encryption)
- **Data & Scanning:** ExcelJS (`.xlsx` import/export), `@zxing/browser` (college ID barcode scanning), Zod (validation)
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
| Access confidential Files Vault | No | Yes | Yes |
| Create, edit, and deactivate member accounts | No | Yes | Yes |
| View Activity Log (`/admin/activity`) | No | No | Yes |

## Routes

- Public: `/`, `/login`, `/forgot-password`, `/reset-password`, `/api/health`
- Member+: `/events`, `/events/[id]`, `/participants`, `/participants/[id]`, `/members`, `/members/[id]`, `/profile`
- Superior+: `/dashboard`, `/files`, `/admin/members`
- Super Admin: `/admin/activity`

## Database Migrations

Amplify Gen 3 SQL migrations in `migrations/`:

1. `migrations/20261224182000_clubspot_full_schema.sql`: Core tables, private role helpers, RLS policies, grants, and RPCs.
2. `migrations/20261226163000_import_participants_team_backfill.sql`: Team backfill behavior for participant imports.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `AMPLIFY_BACKEND_URL` | Amplify Gen 3 backend endpoint (injected by Amplify) |
| `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | Publishable client key (injected by Amplify) |
| `NEXT_PUBLIC_APP_URL` | Canonical app URL (e.g. `https://clubspot.amplify.app`) |
| `CLUB_TIMEZONE` | Timezone for same-day attendance undo checks (default: `Asia/Kolkata`) |
| `VAULT_BUCKET_NAME` / `VAULT_BUCKET_REGION` | Private S3 bucket and region for confidential files |
| `PHOTOS_BUCKET_NAME` / `PHOTOS_BUCKET_REGION` | Private S3 bucket and region for member avatars |

> `SETUP.md`, `.env.example`, and `supabase/` are legacy files from before the AWS Amplify Gen 3 migration.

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

## Deploying with AWS Amplify Gen 3

```bash
aws login --profile clubspot
aws amplifygen3 app list --region ap-southeast-2 --profile clubspot
aws amplifygen3 deploy -e production --app clubspot --region ap-southeast-2 --profile clubspot
```
