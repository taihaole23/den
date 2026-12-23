-- =====================================================================
-- den. — 0031_approx_locations.sql   (Location page, 2026-12-23)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   create or replace function private.prepare_location()
--   returns trigger language plpgsql set search_path = '' as $$
--   begin
--     new.lat := round(new.lat::numeric, 4)::double precision;
--     new.lng := round(new.lng::numeric, 4)::double precision;
--     new.updated_at := now();
--     return new;
--   end;
--   $$;
--   alter table public.locations drop column approx;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- Settings → Location sharing now offers Precise, Approximate or Off.
-- `approx` says which kind of spot a row holds, so roommates' maps can draw
-- a wide circle instead of a pin that looks exact.
--
--   - approx = true  → rounded to 2 decimal places (about 1 km)
--   - approx = false → rounded to 4 decimal places (about 10 m), as before
--
-- The database does the rounding, whatever the app sends, so an exact spot
-- can never be stored in a row marked approximate.
--
-- Who can read and write is unchanged (0010's rules cover the new column).
-- Existing spots stay as they are: precise.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS.
-- =====================================================================

begin;

alter table public.locations add column approx boolean not null default false;

grant insert (approx), update (approx) on public.locations to authenticated;

create or replace function private.prepare_location()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  places int := case when new.approx then 2 else 4 end;
begin
  new.lat := round(new.lat::numeric, places)::double precision;
  new.lng := round(new.lng::numeric, places)::double precision;
  new.updated_at := now();
  return new;
end;
$$;

commit;
