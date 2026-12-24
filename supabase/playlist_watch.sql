-- COHESION — "who watched": which clips of a playlist each signed-in person has played (Barry, 24 Dec 2026).
-- Runs AFTER supabase/playlists_share.sql.
--
-- Run once in the Supabase SQL editor (safe to run again: every statement is idempotent). It only ADDS one table;
-- nothing existing is changed or removed.
-- Until it is run the site still works: nothing is recorded per clip, and the 👁 Watched list on a playlist shows only
-- who has opened it (from playlist_seen), with a line saying this script has not been run.
--
-- What is kept: one row per person per clip of a playlist — when they first and last played it and how many times.
-- People who open a playlist through a no-sign-in "Send link" are NOT recorded here (the link keeps only its count).
--
-- Access: RLS on with NO policies; anon / authenticated revoked. Only the service role (netlify/functions/playlists.js,
-- which checks the user's Identity JWT and roles on every call) reads or writes. The list is given only to the
-- playlist's maker, admins, analysts and coaches.

create table if not exists public.playlist_watch (
  id           bigserial   primary key,
  email        text        not null,                 -- who (lower case), as playlist_seen
  playlist_id  bigint      not null,
  clip_id      text        not null,                 -- the clip's own id inside the playlist (cid)
  first_at     timestamptz not null default now(),
  last_at      timestamptz not null default now(),
  plays        integer     not null default 1
);
create unique index if not exists playlist_watch_uq on public.playlist_watch (email, playlist_id, clip_id);
create index if not exists playlist_watch_playlist_ix on public.playlist_watch (playlist_id);

alter table public.playlist_watch enable row level security;
revoke all on table public.playlist_watch from anon, authenticated;
revoke all on sequence public.playlist_watch_id_seq from anon, authenticated;
grant select, insert, update, delete on public.playlist_watch to service_role;
grant usage, select on sequence public.playlist_watch_id_seq to service_role;
