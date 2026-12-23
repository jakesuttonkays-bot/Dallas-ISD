# Quvan Roblox Enrollment Setup

The integration is wired into the SIS, but it remains inactive until the required Supabase and Vercel settings are completed.

## 1. Run the Supabase migration

In the Supabase SQL Editor, select the `postgres` role and run the complete file:

`supabase/automatic-grade-enrollment.sql`

This adds the balanced Grade 9–12 assignment function and the verified Roblox account ID field.

## 2. Register the Roblox sign-in app

Create an OAuth 2.0 app in the Roblox Creator Dashboard.

- App category: Account Linking Tools
- Identity scopes: `openid` and `profile`
- Redirect URL: `https://quvan-high-school-sis.vercel.app/api/roblox-link`

Keep the Client Secret private. Never put it in browser JavaScript or send it in chat.

## 3. Create a Roblox Open Cloud API key

Use a dedicated Roblox account that has permission to manage the Quvan group. Create a user-owned API key with the minimum group permissions needed to read group roles/memberships and assign roles. The key needs group read access and `group:write`. Do not use a group-owned key.

The API key owner must be allowed to assign the Freshmen, Sophomore, Junior, and Senior roles. Roblox will reject role changes above that account's permission level.

## 4. Add these Vercel Production environment variables

- `ROBLOX_OAUTH_CLIENT_ID` = OAuth app Client ID
- `ROBLOX_OAUTH_CLIENT_SECRET` = OAuth app Client Secret
- `ROBLOX_OAUTH_REDIRECT_URI` = `https://quvan-high-school-sis.vercel.app/api/roblox-link`
- `ROBLOX_OAUTH_STATE_SECRET` = a new long random secret (at least 32 characters)
- `ROBLOX_OPEN_CLOUD_API_KEY` = the private Open Cloud API key
- `ROBLOX_GROUP_ID` = `815217788`

Do not share any secret values in ChatGPT or put them in GitHub.

## 5. Enrollment behavior

Students link their Roblox account through Roblox OAuth. The backend checks membership in group 815217788 before creating the student profile. If they are not a member, enrollment is stopped and the SIS displays the group link. If they are a member, Quvan assigns the least-populated grade (ties go to the lower grade), then finds the matching Roblox role by its exact name and assigns it.

The role names must be exactly Freshmen, Sophomore, Junior, and Senior. Roblox group role assignment requires the target user to already be a member.

## Important deployment note

GitHub commits do not mean the changes are live. Vercel has previously returned a build-rate-limit error for this project. Resolve that account build limit before expecting these updates to appear on the live site.
