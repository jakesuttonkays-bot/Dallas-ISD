# Ashton High School Website

Ashton High School — Home of the Blue Birds. Royal blue, navy, slate gray, and white school branding with the Ashton Blue Bird seal and campus artwork.

## Included in this package
- Public homepage and campus assets.
- Supabase email/password sign-in for provisioned active accounts.
- SIS dashboard interface for classes, assignments, grades, attendance, and notices.
- Ashton internal mail API and interface (school-account recipients only).
- Employment application form stored in Supabase with Owner/permission-based review.
- Owner-only Website Editor for announcements, pages, categories, and staff invitations.
- Server-side API authorization. The Supabase secret key is never returned to browser code.
- Phase 2 database migration for CMS, employment, SIS mirror tables, and Roblox sync history.
- A token-protected Roblox student mirror and restricted website-to-Roblox staff command queue.

## Roblox SIS integration status
The existing SouthwoodHillsSIS Roblox game remains the source of truth. The website does not access Roblox DataStores or RemoteFunctions from browser code. The bridge mirrors known student grades/attendance (including offline students) and team-filtered classroom/assignment data for online students.

The website staff command panel can queue allowlisted gradebook, attendance, accounting, discipline, student-support, counselor, grade-request, SIS mail, profile, and SIS-settings mutations. Each request requires a linked Roblox staff UserId and a matching website permission. The Roblox server then invokes its existing `Mutate` handler, preserving in-game role, blacklist, rate-limit, and action-specific checks. The linked staff member must be online and authorized as Staff or Admin in the game. Full-grade attendance submissions are checked against the active roster before the existing Roblox method runs.

This is not yet a complete web replacement for the in-game SIS. Staff roster management, calendar administration, automatic student registration/Roblox verification, and some read-only staff pages are not yet bridged. Destructive full-system reset actions are intentionally not exposed. Install and test the updated Roblox scripts in Studio and validate live Supabase integration with dummy accounts before opening SIS access.

## Before deploying
1. Keep existing Vercel variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SECRET_KEY` set for Production, Preview, and Development. The secret must be server-side only.
2. The original `supabase/schema.sql` is included for reference; you already ran it. Do not run it again unnecessarily.
3. Back up Supabase, then run `supabase/phase2_migration.sql` once in Supabase SQL Editor. This creates the new CMS, employment, and SIS mirror tables.
4. Follow `supabase/OWNER-SETUP.md` to migrate the existing permanent Owner identity while preserving its Auth UUID.
5. Deploy the extracted package to the existing Vercel project with `npx vercel --prod`.
6. Test with test accounts and dummy records first. Do not enter real student records until access rules and the Roblox bridge have been reviewed and tested.

## School email formats
- Staff: `firstname.lastname@ashtonhigh.com`
- Students: `firstname.lastname@stu.ashtonhigh.com`

Supabase Auth invitations require email delivery to be configured. If these school addresses are internal-only and cannot receive email, configure a supported account setup method before inviting staff. Ashton Mail itself is internal-only and does not send to external mailboxes.

## Security notes
- The Owner Editor is restricted to `jake.monroe@ashtonhigh.com` with role `owner`.
- Staff invitations are restricted to the Owner endpoint and staff email suffix.
- Per-account permissions are checked on server API requests.
- Student SIS queries are scoped to the authenticated profile ID.
- The Supabase service secret is used only by Vercel serverless functions.
- Run only with dummy/test accounts until Roblox synchronization and all role policies are verified.


## Roblox SIS staff command bridge

The bridge supports read-only student record mirroring plus a restricted website-to-Roblox command queue for gradebook, attendance, accounting, discipline, student-support, counselor, grade-request, SIS mail, profile, and SIS-settings actions. Staff accounts must have a verified Roblox link and the relevant website permissions the matching action permissions (for example `sis_gradebook_write`, `sis_attendance_write`, `sis_accounting_manage`, or `sis_discipline_manage`). The linked staff Roblox account must be online and have the Staff or Admin role in the game. The Roblox repository remains authoritative.

The command queue table is created by `supabase/phase2_migration.sql`. Do not run the migration twice unless the SQL has been reviewed; it uses create-if-not-exists for the new queue table. Install the updated `RobloxBridgePublisher.luau` and `SISServer-Bridge-Patched.luau` from `roblox-bridge/` in Roblox Studio, set the actual deployed HTTPS hostname in the publisher, configure the matching Creator Dashboard Secret and Vercel environment variable, and test with dummy accounts first.

Not yet bridged: staff roster editing, calendar administration, automatic student registration, and some read-only staff pages. Destructive full-system reset actions are intentionally not exposed through the website. These remain available only in the Roblox game until separately implemented and tested. The website must not be treated as a complete replacement for the in-game SIS yet.
