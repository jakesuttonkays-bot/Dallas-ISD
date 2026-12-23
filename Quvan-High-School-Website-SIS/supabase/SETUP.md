# Supabase setup — Ashton High School

1. Confirm the existing base `schema.sql` has already been installed.
2. Back up the Supabase project.
3. Run the updated `phase2_migration.sql` once in Supabase SQL Editor. It creates the website SIS modules for discipline, calendar, fees, and support in addition to the existing schedule, assignment, grade, attendance, and announcement tables.
4. Run `auth-email-mapping.sql` once in Supabase SQL Editor. This preserves existing Auth email mappings and UUIDs while adding the private personal-email lookup.
5. Follow `OWNER-SETUP.md` to migrate the existing Owner Auth email to `jake.monroe@ashtonhigh.com` while preserving the existing UUID.
6. Configure Supabase Auth email delivery and URL allow-lists for the production website.
7. Test with non-production student and staff accounts before entering real student data.

This SIS is hosted only on the Ashton High School website. No game integration is required.
