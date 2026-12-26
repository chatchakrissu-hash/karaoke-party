-- Karaoke rooms.
--
-- Shape of the whole thing: every table lives in `private`, which the API does not
-- expose, and the browser can only call the functions at the bottom of this file.
-- Each function checks who is calling, so the rules (who may delete a song, who may
-- press pause) hold no matter what a browser sends.
--
-- Realtime: the database sends every message. Browsers may only listen, and only to
-- their own room. Topics: room:<id> = everyone in the room, tv:<id> = the TV alone
-- (cheers and votes go there, so one tap costs 2 messages instead of 13).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;   -- only so the listen policy can call can_listen()

-- ── limits, editable without a deploy: update private.settings set max_rooms = 20; ──
create table private.settings (
  only_row       boolean primary key default true check (only_row),
  max_rooms      int  not null default 15,          -- 15 rooms x 12 devices = 180 of the free plan's 200 connections
  max_devices    int  not null default 12,          -- the TV counts as one
  max_waiting    int  not null default 5,           -- songs one person may have waiting
  idle_hours     int  not null default 3,           -- a room nobody touches closes itself
  searches_day   int  not null default 90,          -- YouTube gives 100 a day for the whole project
  searches_user  int  not null default 8,           -- per person per day
  host_key       text                               -- open /?key=<this> to create a room even when full
);
insert into private.settings default values;

create table private.rooms (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  tv_id       uuid not null,
  owner_id    uuid,
  claim_token uuid default gen_random_uuid(),       -- one use; null once the owner has scanned
  scene       text not null default 'claim' check (scene in ('claim','lobby','next','sing','score','closed')),
  scene_at    timestamptz not null default now(),
  current_id  bigint,
  round       int not null default 0,
  paused      boolean not null default false,
  restarts    int not null default 0,               -- goes up when someone presses "start again"
  pos         numeric not null default 0,           -- seconds into the clip, as last reported by the TV
  pos_at      timestamptz not null default now(),
  dur         numeric not null default 0,
  version     bigint not null default 0,
  created_at  timestamptz not null default now(),
  seen_at     timestamptz not null default now()
);
create unique index rooms_code_open on private.rooms (code) where scene <> 'closed';
create index rooms_seen on private.rooms (seen_at) where scene <> 'closed';
create index rooms_tv on private.rooms (tv_id);

create table private.members (
  room_id   uuid not null references private.rooms on delete cascade,
  user_id   uuid not null,
  name      text not null check (char_length(name) between 1 and 16),
  here      boolean not null default true,
  joined_at timestamptz not null default now(),
  cheer_at  timestamptz not null default 'epoch',
  primary key (room_id, user_id)
);
create unique index members_name on private.members (room_id, lower(name)) where here;
create index members_user on private.members (user_id);

create table private.songs (
  id           bigint generated always as identity primary key,
  room_id      uuid not null references private.rooms on delete cascade,
  video_id     text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title        text not null check (char_length(title) between 1 and 120),
  artist       text not null default '' check (char_length(artist) <= 120),
  lead         numeric not null default 0 check (lead between 0 and 60),       -- channel intro before the recording
  fix          numeric not null default 0 check (fix between -120 and 120),    -- lyric timing set by someone in the room
  booked_by    uuid not null,
  partner_id   uuid,
  status       text not null default 'waiting' check (status in ('waiting','current','done','removed')),
  removed_by   uuid,
  removed_at   timestamptz,
  malai        int not null default 0,
  score        int,
  created_at   timestamptz not null default now(),
  check (partner_id is distinct from booked_by)
);
create index songs_room on private.songs (room_id, status, id);

create table private.votes (
  song_id  bigint not null references private.songs on delete cascade,
  voter_id uuid not null,
  points   int not null check (points in (70, 80, 90, 100)),
  primary key (song_id, voter_id)
);

create table private.search_cache (
  q          text primary key,
  results    jsonb not null,
  fetched_at timestamptz not null default now()
);
create table private.search_log (
  id      bigint generated always as identity primary key,
  user_id uuid not null,
  day     date not null
);
create index search_log_day on private.search_log (day, user_id);

alter table private.settings     enable row level security;
alter table private.rooms        enable row level security;
alter table private.members      enable row level security;
alter table private.songs        enable row level security;
alter table private.votes        enable row level security;
alter table private.search_cache enable row level security;
alter table private.search_log   enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

-- ── who is asking ──
create function private.me() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'SIGN_IN'; end if;
  return auth.uid();
end $$;

create function private.is_member(p_room uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.members where room_id = p_room and user_id = p_user and here);
$$;

-- The TV, the owner, or whoever is singing the song on screen.
create function private.may_control(p_room uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.rooms r left join private.songs s on s.id = r.current_id
    where r.id = p_room and r.scene <> 'closed' and (
      r.tv_id = p_user
      or (private.is_member(p_room, p_user) and p_user in (r.owner_id, s.booked_by, s.partner_id))
    ));
$$;

create function private.can_listen(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_room uuid;
begin
  if auth.uid() is null or p_topic !~ '^(room|tv):[0-9a-f-]{36}$' then return false; end if;
  v_room := split_part(p_topic, ':', 2)::uuid;
  if exists (select 1 from private.rooms where id = v_room and tv_id = auth.uid() and scene <> 'closed') then return true; end if;
  return p_topic like 'room:%' and private.is_member(v_room, auth.uid());
exception when invalid_text_representation then return false;
end $$;

-- ── the queue, in singing order ──
-- Your nth song waits for everybody else's nth. Someone who has not sung yet goes
-- before someone who has, but arriving late does not buy several turns in a row.
create function private.queue(p_room uuid)
returns table (id bigint, turn bigint) language sql stable security definer set search_path = '' as $$
  with sung as (
    select u, count(*) as n from private.songs s, lateral (values (s.booked_by), (s.partner_id)) as v(u)
    where s.room_id = p_room and s.status in ('current','done') and u is not null group by u
  )
  select s.id,
         greatest(coalesce(sung.n, 0), r.round - 1) + row_number() over (partition by s.booked_by order by s.id) as turn
  from private.songs s
  join private.rooms r on r.id = s.room_id
  left join sung on sung.u = s.booked_by
  where s.room_id = p_room and s.status = 'waiting'
  order by turn, s.id;
$$;

create function private.song_json(s private.songs) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'video', s.video_id, 'title', s.title, 'artist', s.artist, 'lead', s.lead, 'fix', s.fix,
    'malai', s.malai, 'score', s.score,
    'by', s.booked_by, 'partner', s.partner_id,
    'names', (select jsonb_agg(m.name order by (m.user_id = s.booked_by) desc) from private.members m
              where m.room_id = s.room_id and m.user_id in (s.booked_by, s.partner_id)));
$$;

create function private.state(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'v', r.version, 'code', r.code, 'scene', r.scene, 'owner', r.owner_id, 'tv', r.tv_id,
    'started', r.round > 0, 'paused', r.paused, 'restarts', r.restarts, 'dur', r.dur,
    'pos', r.pos + case when r.scene = 'sing' and not r.paused then extract(epoch from now() - r.pos_at) else 0 end,
    'now', extract(epoch from clock_timestamp()),
    'current', (select private.song_json(s) from private.songs s where s.id = r.current_id),
    'votes', (select count(*) from private.votes v where v.song_id = r.current_id),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', m.name) order by m.joined_at)
                         from private.members m where m.room_id = r.id and m.here), '[]'),
    'queue', coalesce((select jsonb_agg(private.song_json(s) order by q.turn, q.id)
                       from private.queue(r.id) q join private.songs s on s.id = q.id), '[]'))
  from private.rooms r where r.id = p_room;
$$;

-- Bump the version and hand the whole state to everyone listening. Sending the state
-- itself, not "something changed", saves each phone a second round trip.
create function private.publish(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.rooms set version = version + 1, seen_at = now() where id = p_room;
  perform realtime.send(private.state(p_room), 'state', 'room:' || p_room, true);
end $$;

create function private.clean_name(p text) returns text language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if v = '' then raise exception 'NAME_EMPTY'; end if;
  if char_length(v) > 16 then raise exception 'NAME_LONG'; end if;
  return v;
end $$;

create function private.enter(p_room uuid, p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.members (room_id, user_id, name) values (p_room, p_user, p_name)
  on conflict (room_id, user_id) do update set name = excluded.name, here = true;
exception when unique_violation then raise exception 'NAME_TAKEN';
end $$;

-- ═══ what the browser may call ═══

create function public.create_room(p_key text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.me(); cfg private.settings; v_code text; v_room private.rooms; v_bytes bytea;
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   -- no 0/O, 1/I/L: people read this off a TV
begin
  select * into cfg from private.settings;
  perform pg_advisory_xact_lock(727001);                      -- two TVs at once must not both take the last place
  delete from private.rooms where created_at < now() - interval '7 days';
  update private.rooms set scene = 'closed', scene_at = now() where scene <> 'closed' and (
    tv_id = v_me or seen_at < now() - make_interval(hours => cfg.idle_hours)
    or (scene = 'claim' and created_at < now() - interval '15 minutes'));
  perform private.publish(id) from private.rooms where tv_id = v_me and scene = 'closed' and scene_at = now();   -- phones left in the old room are told
  if (select count(*) from private.rooms where scene <> 'closed') >= cfg.max_rooms
     and (cfg.host_key is null or p_key is distinct from cfg.host_key) then
    raise exception 'ROOMS_FULL';
  end if;
  loop
    v_bytes := uuid_send(gen_random_uuid()); v_code := '';
    for i in 0..5 loop v_code := v_code || substr(abc, 1 + get_byte(v_bytes, i) % length(abc), 1); end loop;
    exit when not exists (select 1 from private.rooms where code = v_code and scene <> 'closed');
  end loop;
  insert into private.rooms (code, tv_id) values (v_code, v_me) returning * into v_room;
  return jsonb_build_object('id', v_room.id, 'claim', v_room.claim_token);
end $$;

create function public.claim_room(p_token uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); v_name text := private.clean_name(p_name); v_room uuid;
begin
  update private.rooms set owner_id = v_me, claim_token = null, scene = 'lobby', scene_at = now()
  where claim_token = p_token and scene = 'claim' and tv_id <> v_me returning id into v_room;
  if v_room is null then raise exception 'CLAIM_USED'; end if;
  perform private.enter(v_room, v_me, v_name);
  perform private.publish(v_room);
  return v_room;
end $$;

create function public.join_room(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); v_name text := private.clean_name(p_name); r private.rooms; cfg private.settings;
begin
  select * into cfg from private.settings;
  select * into r from private.rooms where code = upper(btrim(p_code)) and scene not in ('claim','closed') for update;
  if r.id is null or r.seen_at < now() - make_interval(hours => cfg.idle_hours) then raise exception 'ROOM_NOT_FOUND'; end if;
  if r.tv_id = v_me then raise exception 'THIS_IS_TV'; end if;
  if not private.is_member(r.id, v_me)
     and (select count(*) from private.members where room_id = r.id and here) >= cfg.max_devices - 1 then
    raise exception 'ROOM_FULL';
  end if;
  perform private.enter(r.id, v_me, v_name);
  perform private.publish(r.id);
  return r.id;
end $$;

-- Name of the room behind a code, for the join page, before a name is typed.
create function public.peek_room(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.me(); v jsonb;
begin
  select jsonb_build_object('id', r.id, 'code', r.code, 'people', (select count(*) from private.members m where m.room_id = r.id and m.here),
                            'mine', private.is_member(r.id, v_me))
  into v from private.rooms r where r.code = upper(btrim(p_code)) and r.scene not in ('claim','closed');
  return v;
end $$;

create function public.room_state(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  if not exists (select 1 from private.rooms where id = p_room and tv_id = v_me) and not private.is_member(p_room, v_me) then
    raise exception 'NOT_IN_ROOM';
  end if;
  return private.state(p_room);
end $$;

create function public.rename_me(p_room uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  if not private.is_member(p_room, v_me) then raise exception 'NOT_IN_ROOM'; end if;
  perform private.enter(p_room, v_me, private.clean_name(p_name));
  perform private.publish(p_room);
end $$;

-- Leaving takes your waiting songs with you. A duet you were invited to stays, as a solo.
create function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  if not private.is_member(p_room, v_me) then return; end if;
  update private.songs set status = 'removed', removed_by = v_me, removed_at = now()
  where room_id = p_room and status = 'waiting' and booked_by = v_me;
  update private.songs set partner_id = null where room_id = p_room and status = 'waiting' and partner_id = v_me;
  update private.members set here = false where room_id = p_room and user_id = v_me;
  perform private.publish(p_room);
end $$;

create function public.close_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  update private.rooms set scene = 'closed', scene_at = now(), claim_token = null
  where id = p_room and scene <> 'closed' and v_me in (tv_id, owner_id);
  if not found then raise exception 'NOT_ALLOWED'; end if;
  perform private.publish(p_room);
end $$;

create function public.book_song(p_room uuid, p_video text, p_title text, p_artist text default '', p_partner uuid default null, p_lead numeric default 0)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); cfg private.settings; v_id bigint; v_fix numeric;
begin
  select * into cfg from private.settings;
  if not private.is_member(p_room, v_me) then raise exception 'NOT_IN_ROOM'; end if;
  perform 1 from private.rooms where id = p_room and scene <> 'closed' for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if p_partner is not null and not private.is_member(p_room, p_partner) then raise exception 'PARTNER_GONE'; end if;
  if (select count(*) from private.songs where room_id = p_room and status = 'waiting' and booked_by = v_me) >= cfg.max_waiting then
    raise exception 'TOO_MANY_SONGS';
  end if;
  -- lyric timing someone already corrected for this clip in this room
  select fix into v_fix from private.songs where room_id = p_room and video_id = p_video and fix <> 0 order by id desc limit 1;
  insert into private.songs (room_id, video_id, title, artist, booked_by, partner_id, lead, fix)
  values (p_room, p_video, left(btrim(p_title), 120), left(btrim(coalesce(p_artist, '')), 120), v_me, nullif(p_partner, v_me), p_lead, coalesce(v_fix, 0))
  returning id into v_id;
  perform private.publish(p_room);
  return v_id;
end $$;

-- The room owner may delete any waiting song; the people singing it may delete their own.
create function public.remove_song(p_song bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); v_room uuid;
begin
  update private.songs s set status = 'removed', removed_by = v_me, removed_at = now()
  from private.rooms r
  where s.id = p_song and r.id = s.room_id and s.status = 'waiting' and private.is_member(r.id, v_me)
    and v_me in (r.owner_id, s.booked_by, s.partner_id)
  returning s.room_id into v_room;
  if v_room is null then raise exception 'NOT_ALLOWED'; end if;
  -- tell the singers when somebody else did it
  perform realtime.send(jsonb_build_object('title', s.title, 'by', v_me, 'for', jsonb_build_array(s.booked_by, s.partner_id)), 'removed', 'room:' || v_room, true)
  from private.songs s where s.id = p_song and v_me <> s.booked_by and v_me is distinct from s.partner_id;
  perform private.publish(v_room);
end $$;

-- Undo, for the person who deleted it, for one minute. It returns to its old place.
create function public.restore_song(p_song bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); v_room uuid;
begin
  update private.songs set status = 'waiting', removed_by = null, removed_at = null
  where id = p_song and status = 'removed' and removed_by = v_me and removed_at > now() - interval '1 minute'
    and private.is_member(room_id, v_me) and private.is_member(room_id, booked_by)
  returning room_id into v_room;
  if v_room is null then raise exception 'TOO_LATE'; end if;
  perform private.publish(v_room);
end $$;

-- Finish the current song and bring up the next. `p_after` is the song the caller
-- believes is on screen, so a double press or a slow retry cannot skip two songs.
create function public.next_song(p_room uuid, p_after bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); r private.rooms; v_next record;
begin
  if not private.may_control(p_room, v_me) then raise exception 'NOT_ALLOWED'; end if;
  select * into r from private.rooms where id = p_room for update;
  if r.current_id is distinct from p_after then return; end if;
  update private.songs s set status = 'done', score = (select round(avg(points)) from private.votes where song_id = s.id) where s.id = r.current_id;
  select q.id, q.turn into v_next from private.queue(p_room) q order by q.turn, q.id limit 1;
  update private.songs set status = 'current' where id = v_next.id;
  update private.rooms set current_id = v_next.id, round = coalesce(v_next.turn, round), scene = case when v_next.id is null then 'lobby' else 'next' end,
    scene_at = now(), paused = false, pos = 0, pos_at = now(), dur = 0 where id = p_room;
  perform private.publish(p_room);
end $$;

-- The TV runs the show: next → sing → score.
create function public.set_scene(p_room uuid, p_song bigint, p_scene text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_scene not in ('sing','score') then raise exception 'BAD_SCENE'; end if;
  update private.rooms set scene = p_scene, scene_at = now(), paused = false,
    pos = case when p_scene = 'sing' then 0 else pos end, pos_at = now()
  where id = p_room and tv_id = private.me() and current_id = p_song and scene = case p_scene when 'sing' then 'next' else 'sing' end;
  if found then perform private.publish(p_room); end if;
end $$;

create function public.control(p_room uuid, p_song bigint, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.may_control(p_room, private.me()) then raise exception 'NOT_ALLOWED'; end if;
  if p_action not in ('pause','play','restart') then raise exception 'BAD_ACTION'; end if;
  update private.rooms set
    pos = case when p_action = 'restart' then 0 when paused then pos else pos + extract(epoch from now() - pos_at) end,
    pos_at = now(), paused = (p_action = 'pause'), restarts = restarts + (p_action = 'restart')::int
  where id = p_room and scene = 'sing' and current_id = p_song;
  if found then perform private.publish(p_room); end if;
end $$;

-- Heartbeat from the TV every 15 seconds. Phones count the seconds in between themselves.
create function public.tick(p_room uuid, p_song bigint, p_pos numeric, p_dur numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.rooms set seen_at = now(),
    pos    = case when scene = 'sing' and current_id = p_song then greatest(p_pos, 0) else pos end,
    pos_at = case when scene = 'sing' and current_id = p_song then now() else pos_at end,
    dur    = case when scene = 'sing' and current_id = p_song then greatest(p_dur, 0) else dur end
  where id = p_room and tv_id = private.me() and scene <> 'closed';
  if found and p_song is not null then
    perform realtime.send(jsonb_build_object('song', p_song, 'pos', p_pos, 'dur', p_dur), 'pos', 'room:' || p_room, true);
  end if;
end $$;

create function public.cheer(p_room uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_song bigint;
begin
  if p_kind not in ('malai','clap','shout','heart','firework') then raise exception 'BAD_CHEER'; end if;
  select current_id into v_song from private.rooms where id = p_room and scene = 'sing';
  if v_song is null then return; end if;
  -- at most two a second each, or one midnight could use up the whole project's message rate
  update private.members set cheer_at = clock_timestamp()
  where room_id = p_room and user_id = private.me() and here and cheer_at < clock_timestamp() - interval '500 milliseconds' returning name into v_name;
  if v_name is null then return; end if;
  if p_kind = 'malai' then update private.songs set malai = malai + 1 where id = v_song; end if;
  perform realtime.send(jsonb_build_object('name', v_name, 'kind', p_kind, 'song', v_song), 'cheer', 'tv:' || p_room, true);
end $$;

create function public.vote(p_song bigint, p_points int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); v_room uuid;
begin
  select r.id into v_room from private.rooms r join private.songs s on s.id = r.current_id
  where s.id = p_song and r.scene = 'score' and private.is_member(r.id, v_me) and v_me is distinct from s.booked_by and v_me is distinct from s.partner_id;
  if v_room is null then raise exception 'VOTE_CLOSED'; end if;
  insert into private.votes (song_id, voter_id, points) values (p_song, v_me, p_points)
  on conflict (song_id, voter_id) do update set points = excluded.points;
  perform realtime.send((select jsonb_build_object('song', p_song, 'avg', round(avg(points)), 'n', count(*)) from private.votes where song_id = p_song),
                        'votes', 'tv:' || v_room, true);
end $$;

-- One person lines the lyrics up, every phone follows.
create function public.fix_lyrics(p_song bigint, p_fix numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  update private.songs set fix = greatest(-120, least(120, p_fix)) where id = p_song and status = 'current' and private.is_member(room_id, private.me()) returning room_id into v_room;
  if v_room is null then raise exception 'NOT_ALLOWED'; end if;
  perform private.publish(v_room);
end $$;

-- ── YouTube search budget ──
-- Called as the visitor: answers from the cache, or takes one search out of today's budget.
-- YouTube's day starts at midnight Pacific time (15:00 in Thailand).
create function public.begin_search(p_room uuid, p_q text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); cfg private.settings; v_day date := (now() at time zone 'America/Los_Angeles')::date; v jsonb;
begin
  if not private.is_member(p_room, v_me) then raise exception 'NOT_IN_ROOM'; end if;
  select results into v from private.search_cache where q = p_q and fetched_at > now() - interval '7 days';
  if v is not null then return jsonb_build_object('results', v); end if;
  select * into cfg from private.settings;
  perform pg_advisory_xact_lock(727002);
  delete from private.search_log where day < v_day - 7;
  if (select count(*) from private.search_log where day = v_day and user_id = v_me) >= cfg.searches_user then raise exception 'SEARCH_USER_LIMIT'; end if;
  if (select count(*) from private.search_log where day = v_day) >= cfg.searches_day then raise exception 'SEARCH_DAY_LIMIT'; end if;
  insert into private.search_log (user_id, day) values (v_me, v_day);
  return jsonb_build_object('go', true);
end $$;

-- Only the web server (secret key) stores results; a browser could otherwise plant fake ones.
create function public.save_search(p_q text, p_results jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into private.search_cache (q, results) values (p_q, p_results)
  on conflict (q) do update set results = excluded.results, fetched_at = now();
$$;

-- ── grants: nothing is callable unless it is listed here ──
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.can_listen(text) to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'create_room(text)', 'claim_room(uuid,text)', 'join_room(text,text)', 'peek_room(text)', 'room_state(uuid)', 'rename_me(uuid,text)',
    'leave_room(uuid)', 'close_room(uuid)', 'book_song(uuid,text,text,text,uuid,numeric)', 'remove_song(bigint)', 'restore_song(bigint)',
    'next_song(uuid,bigint)', 'set_scene(uuid,bigint,text)', 'control(uuid,bigint,text)', 'tick(uuid,bigint,numeric,numeric)', 'cheer(uuid,text)',
    'vote(bigint,integer)', 'fix_lyrics(bigint,numeric)', 'begin_search(uuid,text)'] loop
    execute format('revoke execute on function public.%s from public, anon; grant execute on function public.%s to authenticated;', f, f);
  end loop;
end $$;
revoke execute on function public.save_search(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_search(text, jsonb) to service_role;

-- Listening only. There is no insert policy, so a browser cannot send to anyone.
create policy karaoke_listen on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select private.can_listen((select realtime.topic()))));
