# Supabase setup — Ashton High School

The original `schema.sql` foundation is already installed. Do not run it again.

1. Back up the Supabase project before applying schema changes.
2. Confirm the existing Owner Auth user and profile UUID. Follow `OWNER-SETUP.md` to migrate the existing identity to `jake.monroe@ashtonhigh.com` without creating a duplicate.
3. Review `phase2_migration.sql` and run it once in Supabase SQL Editor. It creates the CMS, employment, SIS mirror, media, navigation, revision, and Roblox sync tables plus Owner protection.
4. Verify the migration completed and inspect the profile email/role before deploying.
5. Keep `SUPABASE_SECRET_KEY` server-only in Vercel. Never put it in browser code or chat.
6. Use dummy accounts and dummy records during acceptance testing. The Roblox bridge is one-way and not yet proven against the live game.

If any migration statement fails, stop and inspect the error before retrying. Do not repeatedly rerun partial SQL blindly.
