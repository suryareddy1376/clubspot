# ClubSpot

ClubSpot is a club management portal for events, session-based attendance, barcode ID verification, team management, multi-round marks, Excel import/export, member directories, confidential files, and restricted audit logs.

**Live site:** https://clubspot.amplify.app

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend & Hosting:** AWS Amplify Gen 3 (managed Postgres, Auth, hosting)
- **File & Photo Storage:** Amazon S3 (private buckets with SSE-S3 AES-256 encryption, no public access)
- **Data & Scanning:** ExcelJS (`.xlsx` import/export), `@zxing/browser` (college ID barcode scanning), Zod (validation)
- **UI & Icons:** Space Grotesk + Inter variable fonts, `@phosphor-icons/react`, custom CSS motion tokens (see [DESIGN.md](./DESIGN.md))
- **Testing:** Vitest, Testing Library, ESLint, TypeScript

## Roles and Permissions

| Capability | Member | Superior | Super Admin |
| --- | --- | --- | --- |
| View events, roster, teams, directory | Yes | Yes | Yes |
| Edit own profile and photo | Yes | Yes | Yes |
| Mark session attendance (when assigned as volunteer) | Session only | Yes | Yes |
| Undo session attendance | Own marks, same day | Yes | Yes |
| View / mark / undo Overall event attendance | No | Yes | Yes |
| Create/edit/archive/delete events, sessions, rounds | No | Yes | Yes |
| Manage teams, participants, and Excel imports | No | Yes | Yes |
| Enter marks and view event/overall analytics & exports | No | Yes | Yes |
| Access confidential Files Vault | No | Yes | Yes |
| Create, edit, and deactivate member accounts | No | Yes | Yes |
| View and clear Activity Log (`/admin/activity`) | No | No | Yes |

Permissions are enforced in both Postgres Row Level Security (RLS) policies / RPC functions and Next.js API routes, not only in the UI.

## Key Features

- **Strict session-based attendance:**
  - Members only see and mark attendance inside a session when assigned as an attendance volunteer by a superior.
  - Unallocated members see a dedicated **"Attendance session not allocated"** screen (no Overall tab, roster, scanner, or marking controls).
  - Allocated members when no sessions exist see **"Attendance session not allocated for this current session"**.
  - Re-marking an already-present participant changes nothing and reports `"Already marked by [name]"`.
  - Overall event attendance (`registrations.attended`) is strictly superior-only and is never automatically flipped by session marks.
  - All session attendance writes go through the transactional RPC `public.set_session_attendance(...)` and are recorded in the immutable `public.session_attendance_log` table.
  - Session attendance refreshes every 5 seconds while the tab is visible.
- **Barcode ID verification:** Scan college ID barcodes (`reg_no`) and verify before marking attendance (never auto-marks blindly).
- **Teams and fuzzy cleanup:** Team-wise attendance, participant filtering, and 1-click merge for near-duplicate team names.
- **Multi-round marks:** Add custom rounds, enter individual or team-filtered marks, and aggregate `All Rounds` as a normalized percentage average across scored rounds.
- **Excel import and exports:** Preview and commit participant sheets, download templates, and export overall, marks, and follow-up/OD clearance sheets.
- **Confidential Files Vault:** Private S3-backed storage for superior-only documents and participant spreadsheets.
- **Member profiles:** Static CSS member pass on `/profile` and private proxied avatar delivery via `/api/members/[id]/photo`.
- **Restricted Activity Log:** Super-admin-only audit trail (`/admin/activity`) with filters, 24h summary metrics, and a confirmed **Clear log** action (`DELETE /api/admin/activity` calling the `SECURITY INVOKER` RPC `public.clear_activity_logs()`).

## Routes

| Route | Purpose | Access |
| --- | --- | --- |
| `/` | Public landing page (light/dark themes, 3D member pass) | Public |
| `/login`, `/forgot-password`, `/reset-password` | Authentication flows | Public |
| `/events` | Event list and creation | Member+ |
| `/events/[id]` | Event workspace (Attendance, Teams, Volunteers, Import, Marks, Dashboard, Files, Details) | Member+ (tabs gated by role) |
| `/dashboard` | Overall club analytics | Superior+ |
| `/participants`, `/participants/[id]` | Participant search and profile | Member+ |
| `/members`, `/members/[id]` | Club member directory and profiles | Member+ |
| `/profile` | Own profile, password info, photo, and static pass | Member+ |
| `/files` | Confidential Files Vault | Superior+ |
| `/admin/members` | Provision, edit, and deactivate accounts | Superior+ |
| `/admin/activity` | Restricted audit log and Clear log control | Super Admin |
| `/api/health` | Lightweight backend, storage, and DB reachability check | Public |

## Database Migrations

Amplify Gen 3 SQL migrations live in `migrations/` and are applied in order on deploy:

1. `migrations/20261224182000_clubspot_full_schema.sql`: Core tables, private role helpers, RLS policies, grants, and RPCs.
2. `migrations/20261226163000_import_participants_team_backfill.sql`: Team backfill behavior for participant imports.
3. `migrations/20261227103500_strict_session_attendance.sql`: Same-event composite foreign keys, immutable `session_attendance_log`, transactional `set_session_attendance` RPC, revoked direct member writes on `session_attendance`, and superior-only overall attendance RPCs.
4. `migrations/20261227223000_super_admin_clear_activity_logs.sql`: Active super-admin-only `DELETE` RLS policy and `SECURITY INVOKER` RPC `clear_activity_logs()`.

> Do not edit a migration file after it has been applied. Always create a new file in `migrations/`.

## Project Structure

```text
src/
  app/
    (portal)/          # Authenticated portal pages
    api/               # Next.js API route handlers
    login/             # Sign-in page
    forgot-password/   # Password reset request page
    reset-password/    # Password reset confirmation page
    page.tsx           # Public landing page
  components/
    admin/             # Member admin and Activity Log UI
    auth/              # Auth forms
    dashboard/         # Overall analytics views
    events/            # Event workspace, attendance, teams, marks, scanner
    files/             # Confidential Files Vault UI
    home/              # Landing page sections and 3D member pass
    layout/            # AppShell, navigation, CommandPalette
    members/           # Directory and profile editors
    participants/      # Participant search and detail views
    shared/            # Shared avatars, passes, helpers
    ui/                # Reusable design system primitives
  lib/
    attendance/        # Barcode helpers
    audit/             # Activity logging and formatting
    auth/              # Session guards and role helpers
    aws/               # Amplify Gen 3 client, server, and SigV4 admin clients
    data/              # Shared queries
    domain/            # Analytics, marks, teams, departments
    excel/             # Workbook import/export logic
    storage/           # S3 vault and member photo providers
    types/             # Database and app types
    utils/             # API response, timezone, formatting helpers
    validation/        # Zod schemas
migrations/            # Amplify Gen 3 Postgres migrations
tests/                 # Vitest unit and security tests
DESIGN.md              # Unified light/dark design system rules
amplify.jsonc          # AWS Amplify Gen 3 config
```

## Environment Variables

Production secrets and runtime configuration are managed in AWS Amplify Gen 3:

| Variable | Purpose |
| --- | --- |
| `AMPLIFY_BACKEND_URL` | Amplify Gen 3 backend endpoint (injected by Amplify) |
| `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | Publishable client key (injected by Amplify) |
| `NEXT_PUBLIC_APP_URL` | Canonical app URL (e.g. `https://clubspot.amplify.app`) |
| `CLUB_TIMEZONE` | Timezone for same-day attendance undo checks (default: `Asia/Kolkata`) |
| `VAULT_BUCKET_NAME` | Private S3 bucket for confidential vault files |
| `VAULT_BUCKET_REGION` | Region for the vault S3 bucket (defaults to `ap-southeast-2`) |
| `PHOTOS_BUCKET_NAME` | Private S3 bucket for member avatars |
| `PHOTOS_BUCKET_REGION` | Region for the photos S3 bucket (defaults to `ap-southeast-2`) |

> Note: `SETUP.md`, `.env.example`, and `supabase/` are legacy files from before the AWS Amplify Gen 3 migration. Keep real secrets out of Git and never expose server-only credentials in `NEXT_PUBLIC_*` variables.

## Local Development and Checks

Requires Node.js `22.x`.

```bash
npm install
npm run dev
```

Run verification checks:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Deploying with AWS Amplify Gen 3

1. Authenticate your AWS CLI profile (requires AWS CLI v2.32.0+):

   ```bash
   aws login --profile clubspot
   aws amplifygen3 app list --region ap-southeast-2 --profile clubspot
   ```

2. Verify the local build:

   ```bash
   npm run build
   ```

3. Deploy to production (applies pending files in `migrations/` automatically):

   ```bash
   aws amplifygen3 deploy -e production --app clubspot --region ap-southeast-2 --profile clubspot
   ```

> Create all regional resources in your project's selected Region (`ap-southeast-2`). Check `https://clubspot.amplify.app/api/health` after deploying to confirm backend, storage, and database connectivity.

## Notes on Free-Tier Storage Alternatives

The vault provider interface lives in `src/lib/drive/types.ts` (`ConfidentialStorageProvider`), making it straightforward to swap S3 for Google Drive (OAuth 2.0) and member photos to Cloudinary on deployments that need a fully free storage setup without S3.

## Design System

See [DESIGN.md](./DESIGN.md) for light and dark theme tokens, typography scale (Space Grotesk + Inter + system monospace), spacing, `44px` touch target rules, and shared UI primitives.
