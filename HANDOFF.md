# IndoorNavi handoff

Updated: 2027-01-01

## Current state

IndoorNavi is a Next.js App Router application using TypeScript, Tailwind CSS, and Supabase, deployed on Vercel (with Git integration and Production/Preview environment variables configured). All five core FDD modules are now implemented: authentication (`1.0`), public bilingual room search and details with seeded Semester I timetables (`2.0`), interactive 2D SVG floor-plan maps, multi-floor/cross-block routing, guided step-by-step navigation, and QR checkpoints (`3.0`), room booking availability, reservations, cancellation, and history (`4.0`), and the complete Admin suite (`5.1` rooms, `5.2` floor maps/graph/QR anchors, `5.3` bookings/blocks, `5.4` utilization).

## Implemented

- **Authentication:** Supabase email/password signup, sign-in, and sign-out; only `@siswa.um.edu.my` and `@um.edu.my` addresses are accepted. New accounts receive the `student` role. Elevated roles require trusted manual assignment.
- **Access control:** Public room discovery is separate from authenticated `/account` and `/bookings` routes; `/admin` additionally checks the database admin role. Supabase migrations define profile creation, RLS policies, and the admin helper.
- **Room search:** Public search by room code and Malay/English names, including live suggestions. Mixed-language terms are matched across fields.
- **Directory and room details:** Seed data covers 45 confirmed rooms across six floors. Room detail pages show directory facts and a weekly timetable. The timetable display handles multi-hour and overlapping entries, and adds weekend columns when records exist.
- **Timetable source:** Semester I 2026/2027 data is based on the supplied room timetable PDF and is seeded for matching confirmed rooms. The migration and repeatable seed are in `supabase/migrations/` and `supabase/seed.sql`.
- **Bookings (4.0):** Public read-only availability by date on `/rooms/[code]` and `GET /api/bookings/availability` (uses `booking_availability` view without exposing user identity), authenticated `/bookings` workbench (`createBooking`), `/bookings/history` (`cancelBooking`), and Supabase Realtime subscription. Migration `supabase/migrations/202612210001_bookings_rules_and_rls.sql` marks all rooms bookable by default, tightens `bookings` RLS + triggers to enforce cancellation-only updates for non-admins, enforces `08:00`–`22:00` operating hours and 1-day lead time (`Asia/Kuala_Lumpur`) with no slot length limit, and adds `public.bookings` to `supabase_realtime`.
- **Maps and navigation (3.0):** Six semantic 2D SVG floor plans in `public/maps/` (`Blok A` and `Blok B` across `Aras Bawah`, `Aras Dua`, `Aras Tiga`), seeded walkable navigation graph (`142` nodes, `157` bidirectional edges in meters across corridors, 6 stair shafts, Lift B, Upper Bridge `LINK-A-TO-B` ↔ `LINK-B-TO-A`, and ground inter-block walkway), `7` physical QR checkpoints, and all `45` confirmed rooms bound (`svg_element_id` + `graph_node_id`) via `supabase/migrations/202612310001_seed_navigation_graph.sql` and `supabase/seed.sql`. `/navigate` features a zoom/pan interactive 2D SVG viewer (`react-zoom-pan-pinch`), clickable rooms, animated route overlays, step-by-step click-to-focus beacon guidance, ranked fastest faculty entrances, step-free routing (`accessibleOnly`), QR deep links + camera scanner (`html5-qrcode`), and shareable route links.
- **Admin suite (5.0):** `/admin` overview, `/admin/rooms` (`5.1`), `/admin/floors` (`5.2` visual SVG/graph inspector, node landmark editor, room SVG/node binding editor, and QR checkpoint CRUD with deep-link copy), `/admin/bookings` (`5.3`), and `/admin/utilization` (`5.4`).
- **Database foundation:** Migrations define profiles, rooms, floors, map/navigation tables with FK indexes, seeded FCSIT navigation graph, bookings (including overlap exclusion constraint and cancellation-only triggers), timetables, and related RLS/schema rules.

## Not implemented yet

- **Live occupancy sensors:** A timetable is not live occupancy. Do not infer availability from an empty timetable or present timetable data as current room status.
- **Room facts:** Capacity and facilities remain unpopulated unless verified from a trusted faculty source (admins can update them in `/admin/rooms`).
- **Automated timetable refresh:** There is no live university timetable API or import workflow. The current schedule is a fixed Semester I 2026/2027 seed.

## Known issues and follow-ups

1. Sprint 1 (`1.0`, `2.0`) and Sprint 3 `4.0` (Bookings) are verified as of 2026-12-22: automated checks (`test`, `typecheck`, `lint`, `build`) and live Vercel + Supabase smoke tests passed. Vercel Git integration and Production/Preview Supabase environment variables are configured.
2. A placeholder-only `.env.example` is supplied, and `.gitignore` preserves its exception (`!.env.example`) while ignoring local environment files. Note: running `vercel link` may append `.env*` to `.gitignore` — do not commit a trailing `.env*` after `!.env.example`. Never commit real environment values.
3. Currently all 45 rooms default to `is_bookable = true` per team decision for `4.0`. When implementing Admin `5.1` / `5.3`, admins will be able to toggle `is_bookable` and `is_blocked` (`block_reason`) per room.
4. The timetable is a manually supplied semester snapshot. Verify it against the current source before relying on it; rooms absent from the source remain unknown, not available. Do not add PDF-only rooms such as MM7, MM8, or MS1 to the confirmed directory without confirmation.
5. The bridge directory entries (`LINK-A-TO-B` and `LINK-B-TO-A`) are landmarks only; the physical connection still needs to be represented correctly in future graph data.
6. `.env.local` is a local ignored file. Do not inspect, copy, or commit its values.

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

On 2026-12-22 (Node.js `v24.17.0`, npm `11.13.0`, `node_modules` present):

- `npm.cmd test` — passed, 14 tests (0 failed; auth, bilingual search, timetable matrix, booking validation, and slot-conflict tests).
- `npm.cmd run typecheck` (`tsc --noEmit`) — passed.
- `npm.cmd run lint` (`eslint .`) — passed (0 errors, 0 warnings).
- `npm.cmd run build` (`next build`, Next.js 16.5.1 Turbopack) — passed (13/13 static pages generated).
- Sprint 1 clean DB setup, PDF comparison, and browser/Supabase smoke tests — confirmed working by the user.
- Sprint 3 (`4.0`) migration `202612210001_bookings_rules_and_rls.sql` and Vercel Preview + Supabase smoke tests (guest availability on `/rooms/[code]`, auth redirect, booking creation/lead-time/hours/overlap enforcement, Realtime updates, cancellation, history, and mobile viewport) — confirmed working by the user. No `.env.local` values were inspected.

## What to do next

Complete manual 2D/3D, QR camera and step-free navigation smoke checks; review this integration and commit only with explicit user approval.

## Routing branch integration ? 2027-01-01

Main (20a3cdf) is the foundation. Original committed work remains at d3e801a; merge/worktree/index backup: C:/Users/Lenovo/AppData/Local/Temp/IndoorNavi-integration-20270101-210017, including history.bundle. Environment files were excluded from the backup and left untouched.

The duplicate planner has been consolidated behind engine.ts, preserving main interfaces, default costs, landmark instructions, campus connections, accessibility rules, and entrance ranking. See docs/routing.md. Original useful tests were adapted to the actual engine; orientation-specific tests were excluded as requested. Baseline: 55 tests, type-check, lint and build passed. Representative full results are captured in tests/fixtures/routing-baseline.json.

The navigation deep link returned HTTP 200. Browser-host unavailability prevented visual interaction/camera checks. Existing frontend, 2D/3D assets, QR implementation, Supabase queries, migrations and seed remain unchanged from main. No commit or push.

Final integration checks: 47 tests passed, including independent shortest-path verification and exact main route/direction/ranking baselines. Final type-check, lint (zero warnings), and production build all passed. Full staged diff whitespace checking reports two pre-existing Markdown hard-break lines in main?s UI redesign spec; the integration changes have no whitespace errors. All three merge conflicts are resolved; merge completion/commit remains intentionally pending.
