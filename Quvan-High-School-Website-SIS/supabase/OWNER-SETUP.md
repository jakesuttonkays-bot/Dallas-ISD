# Permanent Quvan High School Owner account setup

The permanent Owner identity is `jake.monroe@quvan.com`. Preserve the existing Supabase Auth user UUID so account history, permissions, and audit references remain attached to the same account.

1. In Supabase → Authentication → Users, locate the existing Owner user. Do **not** create a second Auth user.
2. Change that existing Auth user's email to `jake.monroe@quvan.com` and complete the email-change confirmation if Supabase requires it. Keep the existing UUID unchanged.
3. In SQL Editor, confirm that the existing profile row still has that same UUID. Then run the following statement, replacing the placeholder with the existing UUID:

```sql
update public.profiles
set school_email = 'jake.monroe@quvan.com',
    auth_email = (select lower(email) from auth.users where id = 'PASTE_EXISTING_AUTH_USER_UUID'),
    account_type = 'staff',
    role = 'owner',
    account_status = 'active',
    display_name = 'Quvan High School Owner'
where id = 'PASTE_EXISTING_AUTH_USER_UUID';
```

4. Verify exactly one profile has the Quvan Owner email and that its role is `owner`. Sign in with the new email and confirm the Website Editor opens.

If the project has a Vercel environment variable named `ASHTON_OWNER_EMAIL`, replace it with `QUVAN_OWNER_EMAIL=jake.monroe@quvan.com` in Production, Preview, and Development, then redeploy.

Never share the Supabase secret key or Owner password. Do not grant Owner to another account. If the existing Auth user cannot be located, stop and resolve that before creating anything new.
