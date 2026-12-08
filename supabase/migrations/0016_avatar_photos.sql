-- =====================================================================
-- den. — 0016_avatar_photos.sql   (Profile pictures, step 3, 2026-12-08)
--
-- TO UNDO (paste into the SQL Editor and run). Only works while the
-- bucket is empty: delete any photos first (Storage → avatars), because
-- files must be deleted through Storage, not with SQL.
--
--   begin;
--   drop policy "avatars: upload into my own folder"           on storage.objects;
--   drop policy "avatars: see mine and my suitemates'"         on storage.objects;
--   drop policy "avatars: delete only my own"                  on storage.objects;
--   drop function private.my_avatar_file_count();
--   revoke update (avatar_path) on public.profiles from authenticated;
--   alter table public.profiles drop column avatar_path;
--   delete from storage.buckets where id = 'avatars';
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- A place to keep profile photos, with the same "only my suite" rule as
-- everything else. The app doesn't use it yet: taking/choosing a photo
-- is step 4. This step builds (and tests) the locks first.
--
-- 1. The `avatars` bucket (a bucket = a folder in Supabase Storage).
--    - PRIVATE: there's no public link to any photo. Every view is
--      checked against the rules below (decision log: "Private bucket +
--      short-lived links").
--    - At most 1 MB per file (file_size_limit is in bytes:
--      1024 × 1024 = 1,048,576) and JPEG only. Storage itself refuses
--      anything else at upload time. After running this, check in the
--      dashboard (Storage → avatars → Edit bucket) that it says 1 MB.
--
-- 2. Where photos go: avatars/<your user id>/<random name>.jpg
--    Every new photo gets a NEW random name (step 4 makes it). So a
--    phone that saved your old photo never shows it by mistake: a new
--    name = a new file to fetch.
--
-- 3. The rules on storage.objects (Storage's own table: one row per file).
--    Every file action goes through these:
--    - UPLOAD (insert): only into your own folder, only a plain
--      "name.jpg" right inside it (no sub-folders, no other types), and
--      only while you have fewer than 3 files there. 3 = old photo + new
--      photo + one spare, enough to swap; nobody can fill the bucket up.
--      (The count is taken once per upload. Storage uploads one file
--      per request, and the app can't write to storage.objects any
--      other way, so that's enough.)
--    - VIEW (select; also what's needed to make a link to show a photo):
--      your own files, and your CURRENT suitemates' files. Same rule as
--      reading profiles (0001). Leave or get removed → you can't make
--      new links to their photos, and they can't to yours.
--      Note: a link that was already made keeps working until it
--      expires. Step 4 keeps links short-lived for that reason.
--    - DELETE: only files in your own folder.
--    - OVERWRITE / MOVE (update): nobody. No rule = not allowed. A new
--      photo is a new file, then the old one is deleted.
--    Nothing at all for signed-out people (anon): every rule is
--    "to authenticated" only.
--
-- 4. profiles.avatar_path: which of your files is your photo right now
--    (null = no photo: show the emoji, or else the initial). It must
--    point inside YOUR OWN folder and look like "<your id>/<name>.jpg",
--    checked by the database (error 23514 otherwise). Only you can change
--    it (column grant + the existing "edit only my own" policy, 0001).
--    It travels to your roommates live for free: profiles are already
--    shared with Realtime (0012), and the 0012 trigger stamps the time.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 183–206 are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The bucket
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/jpeg']);

-- ---------------------------------------------------------------------
-- 2. Helper: how many files are in MY folder? (for the "fewer than 3" rule)
--    security definer = counts every file in my folder, whatever the
--    view rules say. It only ever counts the signed-in person's folder.
-- ---------------------------------------------------------------------
create function private.my_avatar_file_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
    from storage.objects
   where bucket_id = 'avatars'
     and (storage.foldername(name))[1] = (select auth.uid())::text;
$$;

revoke all on function private.my_avatar_file_count() from public, anon;
grant execute on function private.my_avatar_file_count() to authenticated;

-- ---------------------------------------------------------------------
-- 3. The rules
-- ---------------------------------------------------------------------
create policy "avatars: upload into my own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    -- exactly "<my id>/<letters, digits, - or _>.jpg", nothing else
    and name ~ ('^' || (select auth.uid())::text || '/[A-Za-z0-9_-]{1,64}\.jpg$')
    and (select private.my_avatar_file_count()) < 3
  );

create policy "avatars: see mine and my suitemates'"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (storage.foldername(name))[1] in (
        select user_id::text from public.suite_members
         where suite_id = (select private.my_suite_id())
      )
    )
  );

create policy "avatars: delete only my own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ---------------------------------------------------------------------
-- 4. Which file is my photo
-- ---------------------------------------------------------------------
alter table public.profiles
  add column avatar_path text
  constraint avatar_path_in_my_folder
  check (avatar_path ~ ('^' || id::text || '/[A-Za-z0-9_-]{1,64}\.jpg$'));

grant update (avatar_path) on public.profiles to authenticated;

commit;
