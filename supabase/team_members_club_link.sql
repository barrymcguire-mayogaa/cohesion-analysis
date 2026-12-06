-- COHESION — MY CLUB GAMES: a person's CLUB player link (Admin › Team, admins only).
--
-- Run once in the Supabase SQL editor (safe to run again: every statement is idempotent). It only ADDS five columns to
-- public.team_members (supabase/team_members.sql); nothing is changed or removed, and no one's access changes.
--
-- A county player linked here sees, on his My page, his OWN numbers and clips from his club's games in the Club section
-- — and nothing else of the Club section (netlify/functions/data.js mine:'club', cohesion-own.js). The link is separate
-- from the first one (link_*: his name in the county stats), so his county and club totals are never added together.
-- Until this is run the Team page's "Club player" link answers "run supabase/team_members_club_link.sql" and no one
-- has a "My club games" card.
--
-- Access is unchanged: RLS on, no policies, service_role only (the grants of team_members.sql cover new columns).

alter table public.team_members add column if not exists club_link_team         text        not null default '';   -- the club's team key ('CASTLEBAR MITCHELS')
alter table public.team_members add column if not exists club_link_player_key   text        not null default '';   -- the player key (cohPlayerKey)
alter table public.team_members add column if not exists club_link_player_name  text        not null default '';   -- the name as shown in the club stats
alter table public.team_members add column if not exists club_linked_at         timestamptz;
alter table public.team_members add column if not exists club_linked_by         text        not null default '';
