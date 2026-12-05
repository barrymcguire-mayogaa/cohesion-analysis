-- COHESION — USAGE LOG (Barry, 5 Dec 2026): which pages a signed-in person had open and for how long, and which games
-- and clips they watched. County section only for now. Written by netlify/functions/usage.js (service role); read by
-- admins only, on Admin Hub › Team › Activity. Safe to run more than once.
--
--   kind 'page'  one row per visit to a page (or an Analysis tab, or a game on the Dashboard); seconds = the time the
--                tab was open AND in front, sent by the page about once a minute
--   kind 'clip'  one row per clip opened (seconds stays 0)

create table if not exists public.usage_log (
  id          bigserial   primary key,
  visit_id    text        not null,                       -- '<user id>:<random id made by the page>'
  user_id     text        not null,                       -- the Netlify Identity id
  email       text        not null default '',
  day         date        not null,                       -- the day in Ireland the visit started
  kind        text        not null default 'page',        -- 'page' | 'clip'
  page        text        not null default '',            -- Dashboard | Analysis | Playlists | My page | Library | Coaches dashboard
  tab         text        not null default '',            -- the Analysis tab, or the playlist's name
  game_id     text        not null default '',
  label       text        not null default '',            -- the game's title, or the clip's label
  seconds     integer     not null default 0,
  started_at  timestamptz not null default now(),
  last_at     timestamptz not null default now()
);
create unique index if not exists usage_log_visit_uq on public.usage_log (visit_id);
create index if not exists usage_log_day_idx on public.usage_log (day);
create index if not exists usage_log_user_idx on public.usage_log (user_id, day);

alter table public.usage_log enable row level security;
revoke all on table public.usage_log from anon, authenticated;
revoke all on sequence public.usage_log_id_seq from anon, authenticated;
grant select, insert, update, delete on public.usage_log to service_role;
grant usage, select on sequence public.usage_log_id_seq to service_role;
