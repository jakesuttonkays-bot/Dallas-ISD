# Permanent Ashton High School Owner account setup

The permanent Owner identity is `jake.monroe@ashtonhigh.com`. The same existing Supabase Auth user UUID must be preserved so account history, permissions, and audit references remain attached to the same person. The private `auth_email` field stores the deliverable Supabase Auth email; `school_email` remains the Ashton sign-in name.

1. In Supabase → Authentication → Users, locate the existing Owner user currently using the previous school email address. Do **not** create a second Auth user.
2. Edit that existing Auth user's email to `jake.monroe@ashtonhigh.com` and complete Supabase's email-change confirmation if required. Keep the existing UUID unchanged.
3. In SQL Editor, confirm that the existing profile row still has that same UUID. After the Ashton High School phase-two migration is installed, run the following statement, replacing the placeholder with the existing UUID:

```sql
update public.profiles
set school_email = 'jake.monroe@ashtonhigh.com',
    auth_email = (select lower(email) from auth.users where id = 'PASTE_EXISTING_AUTH_USER_UUID'),
    account_type = 'staff',
    role = 'owner',
    account_status = 'active',
    display_name = 'Ashton High School Owner'
where id = 'PASTE_EXISTING_AUTH_USER_UUID';
```

4. Verify exactly one profile has the Ashton High School Owner email and that its role is `owner`. Sign in and confirm the Website Editor opens.

Never share the Supabase secret key or Owner password. Do not grant Owner to another account. If the old Auth account cannot be located, stop and resolve that before creating anything new.
