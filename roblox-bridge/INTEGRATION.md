# Ashton ↔ SouthwoodHillsSIS2 bridge

## What this bridge does

- Keeps the student-data mirror one-way (Roblox → website).
- Adds a restricted website → Roblox command queue for gradebook, attendance, accounting, discipline, student-support, counselor, grade-request, SIS mail, profile, and SIS-settings actions.
- Commands are accepted only from active, linked staff accounts with the matching website permission.
- The Roblox server executes a command only when that linked Roblox UserId is online and currently has the in-game Staff or Admin role. Existing repository methods enforce assigned-course rules and persist to Roblox DataStores.
- Command completion or rejection is returned to the website and recorded for the requesting staff member.

- Accepts only authenticated HTTPS requests to `/api/roblox-sync`.
- Matches each `roblox_user_id` against a previously verified `public.roblox_links` record.
- Mirrors enrollments, assignments, grades, and attendance into the website's read-only mirror tables.
- Uses stable `source_record_id` values so repeated syncs update rather than duplicate records.
- Leaves Roblox DataStores as the source of truth. Student records are mirrored Roblox → website; the website can request only the allowlisted staff actions through the server command queue.

## Current limits

The read mirror assembles grades and attendance from known student records (including offline students); class enrollment and classroom assignments are still collected only for online students through the team-filtered classroom bootstrap. Website writes are currently limited to the explicitly allowlisted staff actions shown in the website command panel; staff roster management, calendar administration, automatic student registration, and remaining read-only staff pages are not yet bridged. The command queue requires the linked staff member to be online in the Roblox game when the command is processed. Do not expose raw DataStores, all student records, or other students’ assignment submissions to the browser. Do not add a LocalScript publisher.

## Setup sequence

1. Deploy the website package and run `supabase/phase2_migration.sql`.
2. Generate a long random bridge token privately. Add it to Vercel as `ASHTON_ROBLOX_BRIDGE_TOKEN` for Production, Preview, and Development (or only the environments you actually deploy to).
3. In Roblox Creator Dashboard, configure the matching Secret named `ASHTON_ROBLOX_BRIDGE_TOKEN` for the experience. Enable HTTP Requests in Game Settings → Security.
4. In the `SouthwoodHillsSIS2` folder, add `RobloxBridgePublisher.luau` as a ModuleScript alongside `SISServer.luau`. Replace `YOUR-ASHTON-DOMAIN` in that ModuleScript with the deployed site HTTPS hostname.
5. Review `SISServer-Bridge-Patched.luau`, then use it as the updated server script in place of the existing `SISServer.luau`. It preserves the existing SIS startup/remotes, adds a five-minute student snapshot loop, and polls the restricted staff command queue every 15 seconds. Keep a backup of the original script.
6. For a **dummy test account only**, after verifying the account in the live Roblox game, insert its link in Supabase SQL Editor using its Auth profile UUID and immutable numeric Roblox UserId. Example (replace placeholders privately):

```sql
insert into public.roblox_links (profile_id, roblox_user_id, roblox_username, verified_at, verification_method)
select id, 123456789, 'VerifiedTestUsername', now(), 'owner_verified_test'
from public.profiles
where school_email = 'test.student@stu.ashtonhigh.com';
```

7. Do not enable publishing until the test student sees only its own records and the test staff account can submit a gradebook command that is confirmed in Roblox DataStores. Confirm `/api/health` shows the bridge token configured, then inspect `/api/sis` as test student and authorized staff accounts.

## Snapshot shape

Every row must include `roblox_user_id` (the immutable numeric `Player.UserId`), and a stable `source_record_id` that does not change between syncs. Do not use username as identity.

```lua
local snapshot = {
  enrollments = {{
    roblox_user_id = 123456,
    source_record_id = "course:course-id:student:123456",
    course_name = "English 9", teacher_name = "Teacher Name",
    period = "1", room = "A-101", term = "Fall 2026"
  }},
  assignments = {{
    roblox_user_id = 123456,
    source_record_id = "assignment:assignment-id:student:123456",
    course_name = "English 9", title = "Essay", description = "Instructions",
    due_at = "2026-12-20T23:59:00Z", status = "assigned"
  }},
  grades = {{
    roblox_user_id = 123456,
    source_record_id = "grade:assignment-id:student:123456",
    course_name = "English 9", assignment_title = "Essay",
    score = 18, possible = 20, letter_grade = "A"
  }},
  attendance = {{
    roblox_user_id = 123456,
    source_record_id = "attendance:2026-12-13:period-1:123456",
    school_date = "2026-12-13", status = "Present",
    course_name = "English 9", notes = ""
  }}
}
```

This is a data contract example, not a live extract from your game. The included patched server script assembles grades/attendance from known repository records and classroom/assignment data from the online-student team-filtered classroom service. Review the mapping before using it in production; keep a backup of the original `SISServer.luau`.

## Critical safety rules

- Do not place the bridge token in a LocalScript, HTML, JavaScript, GitHub, or a message.
- Do not use a typed Roblox username to link accounts. A trusted server must observe `Player.UserId` and verify account ownership before creating `roblox_links` rows.
- Do not send private submissions, discipline records, health/student-support data, or full student profiles through this basic mirror.
- Only enable the three allowlisted actions after the dummy staff account has been verified in both systems. Attendance submission replaces the date sheet for the selected grade and defaults omitted students to Present; the bridge checks that every active student in the selected grade is included before allowing the existing repository method to run.
