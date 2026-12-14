# Ashton Roblox SIS integration status

## Implemented in the local project
- Student mirror endpoint accepts only valid Roblox UserIds linked to active student profiles.
- Grades and attendance are assembled from known student records in the Roblox repository cache, including students who are offline.
- Classroom enrollment and assignment details are collected through the existing team-filtered classroom bootstrap for online students.
- Snapshot rows use student-scoped stable source IDs and batches stay within the API row limit.
- Website staff command queue is protected by the bridge token. Staff requests require a linked Roblox UserId and an explicit per-account website permission.
- The Roblox server invokes the existing `Mutate` RemoteFunction handler for queued actions, preserving the game’s current blacklist, role, rate-limit, and action-specific checks.
- The website action panel supports allowlisted gradebook, attendance, accounting, discipline, student-support, counselor, grade-request, SIS mail, profile, and SIS-settings actions.
- Full-grade attendance requests are rejected unless every active student in the selected grade is included.

## Still required before production
- Apply `supabase/phase2_migration.sql` after backing up the database.
- Migrate the permanent Owner identity according to `supabase/OWNER-SETUP.md`.
- Set the real Vercel HTTPS hostname in `RobloxBridgePublisher.luau`.
- Configure the same private bridge token in Vercel and Roblox Creator Dashboard; enable HTTP Requests.
- Install the updated ModuleScript and patched server script in Roblox Studio, keeping a backup of the original.
- Link staff Roblox accounts only after verifying the immutable Roblox UserId through a trusted process.
- Test with dummy student/staff accounts in the live game and Supabase, then confirm student data isolation and staff permissions.

## Not yet bridged
Staff roster management, calendar administration, automatic student registration/Roblox verification, some read-only staff pages, and destructive full-system reset actions. Roblox DataStores remain authoritative. Local syntax and smoke checks do not prove live integration.
