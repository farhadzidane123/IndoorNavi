# IndoorNavi handoff

Updated: 2026-12-21

## Current state

IndoorNavi is a Next.js App Router application using TypeScript and Supabase. The current increment covers authentication, public bilingual room search, room details, and a seeded room directory with timetable information.

The latest `sprint-1-room-details` work, including the timetable-grid improvements, has been merged into `main`. Sprint 2 routing foundation is implemented and verified with the user's authorization; real floor-plan and graph data remain pending.

## Implemented

- **Authentication:** Supabase email/password signup, sign-in, and sign-out; only `@siswa.um.edu.my` and `@um.edu.my` addresses are accepted. New accounts receive the `student` role. Elevated roles require trusted manual assignment.
- **Access control:** Public room discovery is separate from authenticated `/account` and `/bookings` routes; `/admin` additionally checks the database admin role. Supabase migrations define profile creation, RLS policies, and the admin helper.
- **Room search:** Public search by room code and Malay/English names, including live suggestions. Mixed-language terms are matched across fields.
- **Directory and room details:** Seed data covers 45 confirmed rooms across six floors. Room detail pages show directory facts and a weekly timetable. The timetable display handles multi-hour and overlapping entries, and adds weekend columns when records exist.
- **Timetable source:** Semester I 2026/2027 data is based on the supplied room timetable PDF and is seeded for matching confirmed rooms. The migration and repeatable seed are in `supabase/migrations/` and `supabase/seed.sql`.
- **Database foundation:** Migrations define profiles, rooms, floors, map/navigation tables, bookings, timetables, and related RLS/schema rules.
- **3.3/3.4/3.6 Routing foundation:** `lib/routing/` validates application graph snapshots, finds directed weighted routes with `ngraph.path`, and returns floor segments, distance, time, and landmark directions. Tests use synthetic graphs only. The planner is not connected to the database or a navigation page. See `docs/routing.md` for the contract and provisional timing values.

## Not implemented yet

- **Maps and navigation:** No supplied floor-plan SVG assets, populated navigation graph, interactive map, routing/directions UI, QR deep-link flow, or QR scanner. The paths in seed data are planned filenames, not proof that the floor plans exist.
- **Bookings:** The database schema includes bookings and an overlap constraint, but booking availability UI, make/cancel actions, booking history, and Realtime updates are not implemented. `/bookings` currently has only its layout.
- **Admin tools:** `/admin` has a protected entry point, but room/floor/graph management, booking administration, and utilization reports are not implemented.
- **Live availability:** A timetable is not live occupancy. Do not infer availability from an empty timetable or present timetable data as current room status.
- **Room facts:** Capacity and facilities are not supplied for the directory and should remain unavailable unless verified from a trusted source.
- **Automated timetable refresh:** There is no live university timetable API or import workflow. The current schedule is a fixed semester seed.

## Known issues and follow-ups

1. `PROJECT_CONTEXT.md` records Sprint 2 routing foundation work in progress. Sprint 1 automated checks, hosted public HTTP checks, and user-reported auth/mobile checks passed; PDF accuracy and a separate fresh-install replay remain deferred follow-ups.
2. A placeholder-only `.env.example` is now supplied, and `.gitignore` preserves its exception while ignoring local environment files. The README uses `npm ci` for locked dependency installation and includes a Sprint 1 smoke-test procedure. Never commit real environment values.
3. Before exposing booking cancellation, review the booking update policy in the initial schema migration: the current own-row update policy does not constrain updates to a cancellation-only transition. Enforce the intended transition in the database or a trusted server-side operation.
4. The timetable is a manually supplied semester snapshot. Verify it against the current source before relying on it; rooms absent from the source remain unknown, not available. Do not add PDF-only rooms such as MM7, MM8, or MS1 to the confirmed directory without confirmation.
5. The bridge directory entries (`LINK-A-TO-B` and `LINK-B-TO-A`) are landmarks only; the physical connection still needs to be represented correctly in future graph data.
6. `.env.local` is a local ignored file. Do not inspect, copy, or commit its values.
7. The production build passes. Hosted HTTP smoke checks and user-reported auth/mobile checks passed; comprehensive browser end-to-end automation and production deployment verification have not been performed.

## Local setup and commands

Follow `README.md` for Supabase configuration. Apply all migrations, then seed the directory and timetable data. Local Supabase Auth is configured with email confirmations disabled; a hosted project must be configured consistently for the current signup flow.

Commands from the repository root:

```powershell
npm.cmd install
npm.cmd run dev
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

Use the `.cmd` shim in Windows PowerShell if execution policy prevents running `npm.ps1`.

## Verification snapshot

Sprint 2 routing foundation verification on 2026-12-21: `npm.cmd test` passed all 33 tests (24 routing tests plus the existing 9); `npm.cmd run typecheck`, `npm.cmd run lint` (no warnings), `npm.cmd run build`, and `git diff --check` passed. No dependencies or database schema/data were changed. TypeScript now permits explicit .ts import extensions under the existing noEmit configuration so the same routing modules run in Next.js and the native Node test runner. The production build regenerated the tracked next-env.d.ts imports from dev type paths to build type paths.

Read-only hosted database checks on 2026-12-21 confirmed six floors with the correct blocks, levels (0, 2, 3), and labels; 45 rooms with both bilingual names and matching floor/block assignments; and 180 timetable entries. MM7, MM8, and MS1 are absent. The existing hosted setup is confirmed; a separate fresh-install migration replay has not been run and is not required to continue development. No database reset or writes were performed.

On 2026-12-21, read-only HTTP smoke checks against the configured Supabase project passed: MM1 was returned for code, Malay, English, and mixed-language queries; its detail page returned HTTP 200 and included a timetable; unmatched search showed an empty state; an unknown room returned HTTP 404; and signed-out requests to /account, /bookings, and /admin redirected to login with return paths. Initial search failures were resolved by restarting the development server with network permission; no application code changed. The user subsequently reported successful signup, sign-out, and sign-in in the browser, successful authenticated account access, and denied admin access for the student account; these are user-verified results. The user also reported successful mobile use on a phone. Timetable PDF comparison and a separate fresh-install migration replay remain unverified; the existing hosted setup has been confirmed separately.

On 2026-12-21, Node.js v26.15.1 LTS and npm 11.21.3 were installed. Locked dependencies were installed successfully with `npm.cmd ci --fetch-retries=0 --fetch-timeout=30000 --no-audit --no-fund`. All 9 tests, type-check, lint, and the production build passed. Setup/documentation changes also passed `git diff --check` and environment-file ignore checks. This initial pass preceded the hosted database and browser smoke checks recorded above. PDF comparison and a separate fresh-install replay remain deferred. npm reported an ESLint 9 deprecation warning; dependency versions were not changed.

On `sprint-1-room-details` immediately before merging into `main`:

- `npm.cmd test` — passed, 9 tests.
- `npm.cmd run typecheck` — passed.
- `npm.cmd run lint` — passed.
- Production build and end-to-end checks against a configured Supabase project were not run.

## Suggested next steps

1. Existing hosted setup, local automated checks, and the production build are verified. A separate fresh-install migration replay is optional follow-up validation, not a prerequisite for continued development.
2. Timetable accuracy against the source PDF remains a deferred check. Existing auth, public search, room detail, and mobile smoke checks are recorded above.
3. Obtain and validate floor-plan assets, graph coordinates, and measured distances before connecting the routing library to real faculty navigation. Generate database types for the adapter and replace cached planners whenever the graph snapshot changes.
4. Before implementing bookings, tighten and test database authorization and cancellation transitions, then build availability, booking, and history flows.
5. Keep the project roadmap and this handoff aligned with future merges.
