# den. — tech notes

(Placeholder: this file gets written properly when asked. For now it holds the request below.)

## Profile page request (2026-12-08)

Let's build the profile page in Settings to match design/profile-settings.png, in phases. Commit between
phases and update TECH-NOTES.md as you go. Explain each phase before building, and for any database change,
add tests to rls_check.sql first so I can see them fail, then pass.

**Phase 1: page, name and colour.** A "Profile" row in Settings opens the page: "you." title, big avatar, a
live "how your roommates see you" preview row, inline name editing, and 7 colour swatches (including grey).
Changes auto-save with a small "saved" indicator, using the same optimistic save and rollback as statuses.
Add profiles to the Realtime publication (new migration) so roommates see name and colour changes live, and
check it still respects RLS.

**Phase 2: delete account.** Hold-to-confirm, like Leave suite, with a clear warning about what gets
deleted. Check the Supabase docs for the safe way to let a user delete their own account (I don't think the
app can do it directly without the secret key, so explain the options), and never put the secret key in
the app. Decide what happens to their list items (I'd like them to stay, shown as "Someone"). Also note
that Google Play may require a web link for account deletion, and add it to the "before public release" list.

**Phase 3: change email.** The Change button opens a small flow: enter the new email, then confirm with a
code. Check the Supabase docs for how email change confirmation works, and remember our email limits.

**Phase 4: profile photos.** The camera badge opens a sheet: take a photo, choose from photos, use my
initial instead. Store photos in Supabase Storage with security rules (only I can upload or replace mine,
only my suitemates can see it), resize and compress before uploading, and set a size limit. Add Storage
tests too. The initial stays as the default fallback everywhere.
