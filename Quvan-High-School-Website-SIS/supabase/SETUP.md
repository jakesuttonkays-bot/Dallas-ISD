# Supabase setup — Ashton High School

1. Confirm the existing base `schema.sql` has already been installed.
2. Back up the Supabase project.
3. Run the updated `phase2_migration.sql` once in Supabase SQL Editor. It creates the website SIS modules for discipline, calendar, fees, and support in addition to the existing schedule, assignment, grade, attendance, and announcement tables.
4. Run `auth-email-mapping.sql` once in Supabase SQL Editor. This preserves existing Auth email mappings and UUIDs while adding the private personal-email lookup.
5. Follow `OWNER-SETUP.md` to migrate the existing Owner Auth email to `jake.monroe@ashtonhigh.com` while preserving the existing UUID.
6. Configure Supabase Auth email delivery and URL allow-lists for the production website.
7. Test with non-production student and staff accounts before entering real student data.

This SIS is hosted only on the Ashton High School website. No game integration is required.


## Roblox sign-in and account linking

1. Run `roblox-account-linking.sql` in the Supabase SQL Editor after the existing schema and `auth-email-mapping.sql` are installed.
2. Register a Roblox OAuth 2.0 app. Enable the `openid` and `profile` scopes and add this exact redirect URL: `https://quvan-high-school-sis.vercel.app/api/roblox-auth/callback`.
3. Add these Vercel environment variables for Production (and Preview if you test previews): `ROBLOX_CLIENT_ID`, `ROBLOX_CLIENT_SECRET`, `ROBLOX_REDIRECT_URI`, and `ROBLOX_OAUTH_STATE_SECRET`.
4. Set `ROBLOX_REDIRECT_URI` to the exact callback URL above. Keep the Roblox client secret and state secret private; never put them in frontend code or commit them to GitHub.
5. Redeploy after adding the variables. Each student or staff member must first sign in with their existing SIS credentials and use **Link Roblox account** once. After linking, **Continue with Roblox** signs into the matching active SIS account automatically.

Roblox login only works for active SIS profiles that have a unique linked Roblox user ID. It does not approve pending accounts or grant extra SIS permissions.
