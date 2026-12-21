# Ashton High School Website & SIS

Ashton High School — Home of the Ravens. Royal blue, navy, silver, and white branding using the supplied Ashton High School Raven seal. The Student Information System is hosted on the website only and has no Roblox game connection.

## Included
- Public Ashton High School school website, careers page, CMS pages, and Owner-only website editor.
- Separate staff and student login paths using Supabase Auth.
- Staff invitation creation by the Owner; invited staff set their password through the Supabase invitation flow.
- Student self-registration using a display name, `@stu.ashtonhigh.com` email, and password. New students remain pending until a school administrator approves their account.
- Website SIS views for schedules/classes, assignments, grades, attendance, and published notices.
- Internal Ashton High School Mail for active school accounts only.
- Role and permission checks enforced on the server.

## School email formats
- Staff: `firstname.lastname@ashtonhigh.com`
- Students: `firstname.lastname@stu.ashtonhigh.com`
- Permanent Owner: `jake.monroe@ashtonhigh.com`

## Required configuration
Keep these Vercel environment variables set for Production, Preview, and Development:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY` (server-side only; never put this in browser code)
- `ASHTON_SITE_URL` (the production website origin, used for invitation redirects)

Supabase Auth email delivery must be configured for staff invitation emails and student email confirmation. Set the Supabase Site URL and allowed redirect URL to the production Ashton High School site.

## Database setup
Preserve the existing Supabase project and records. Before applying any migration, export the affected tables and inspect the current schema. The supplied `supabase/phase2_migration.sql` is intended for the Ashton SIS tables; run it only if those tables are not already present and after reviewing it. Review `supabase/OWNER-SETUP.md` before changing the existing Owner email. Preserve the same Auth user UUID; do not create a duplicate Owner account.

## Important limitations
The website SIS includes a traditional left-sidebar management workspace, student and staff sign-in, pending student registration, invited staff password setup, role-aware navigation, student records, staff directory, schedule entries, assignments, grade posting, attendance, discipline, calendar events, announcements, billing records (display only), and support requests. Staff management actions require the matching permission or the Owner role. Student accounts remain locked until an authorized school administrator activates them. Staff email confirmation alone does not activate an account; approval is a separate administrator action. This SIS is hosted entirely on the website and does not connect to, install into, or control a Roblox game. Existing records are not imported automatically; authorized staff must enter or import records after the database migrations are applied.

## Checks
Run `npm run check` and `npm run smoke` before deployment. A passing local check does not prove the production Supabase configuration or email delivery.
