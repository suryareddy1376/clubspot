# ClubSpot (`feat/design-system-rollout`)

ClubSpot is a club management portal for events, session-based attendance, barcode ID verification, team management, multi-round marks, Excel import/export, member directories, confidential files, and restricted audit logs.

> Note: This branch contains the unified white/orange and dark design system rollout on AWS Amplify Gen 3. For the latest version with strict session-only member attendance and super-admin clear activity log, see `aws-migration-with-updated-design`.

**Live site:** https://clubspot.amplify.app

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend & Hosting:** AWS Amplify Gen 3 (managed Postgres, Auth, hosting)
- **File & Photo Storage:** Amazon S3 (private buckets with SSE-S3 AES-256 encryption)
- **Data & Scanning:** ExcelJS (`.xlsx` import/export), `@zxing/browser` (college ID barcode scanning), Zod (validation)
- **UI & Icons:** Space Grotesk + Inter variable fonts, `@phosphor-icons/react`, custom CSS motion tokens (see [DESIGN.md](./DESIGN.md))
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

## Key Features on This Branch

- Unified light and dark design system documented in [DESIGN.md](./DESIGN.md) (Space Grotesk + Inter, 70.6 KB fonts per page, solid opaque mobile menus and modals, 44px touch targets).
- Multi-round marks with `All Rounds` computed as a normalized percentage average across scored rounds (`Base marks` tab removed).
- Session and overall attendance tracking with barcode ID verification.
- Team management, fuzzy duplicate team merge, Excel import/export, and follow-up/OD clearance sheets.
- Private S3-backed Files Vault and member profile photos.
- Restricted Super Admin Activity Log.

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
