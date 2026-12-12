-- COHESION — COMPARE-ONLY XMLs (Compare › Benchmark; Barry, 12 Dec 2026).
--
-- Run once in the Supabase SQL editor. Until it exists the Benchmark still works from the games in the Library, and the
-- "Compare-only XMLs" box says the store has not been created yet.
--
-- One row = one match's XML that has NO game (and no video) behind it: it is never shown in the Library, and is used
-- only by Compare › Benchmark. The match is known by its two teams + competition + round (match_key, teams in either
-- order): uploading the same match again REPLACES the row, and a Library game for the same match wins over it.
--
--   events   the file's events, in the shape a game's events are stored in (kept so the figures can be re-counted)
--   summary  the benchmark figures of the match (cohesion-benchmark.js gameRow), counted when it was saved
--   engine   the version of the counting that made `summary` (a newer engine re-counts from `events`)
--
-- Access: RLS on with NO policies and no grants for anon/authenticated — only the service role (the Netlify function
-- compareXml.js) can touch it: staff read, admins and analysts write.

create table if not exists public.compare_xml (
  id          uuid        primary key default gen_random_uuid(),
  section     text        not null default 'county',
  match_key   text        not null,
  home_team   text        not null,
  away_team   text        not null,
  competition text        not null default '',
  round       text        not null default '',
  game_date   date,
  file_name   text        not null default '',
  format      text        not null default '',
  events      jsonb       not null,
  summary     jsonb       not null,
  engine      integer     not null default 1,
  uploaded_by text        not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (section, match_key)
);

create index if not exists compare_xml_section_idx on public.compare_xml (section, competition);

alter table public.compare_xml enable row level security;
revoke all on table public.compare_xml from anon, authenticated;
