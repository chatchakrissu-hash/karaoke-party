-- A room can be opened two ways:
--   on the TV     create_room → the first phone to scan becomes the owner (as before)
--   on a phone    open_room   → that phone is the owner, and a TV joins later with the room code
-- So a room may now have no TV for a while. Booking works without one; singing waits for it.

alter table private.rooms alter column tv_id drop not null;
alter table private.rooms add column tv_seen_at timestamptz;      -- last sign of life from the TV itself

-- Shared by both ways in: one open room per TV and per owner, idle rooms closed, limits kept.
create function private.new_room(p_tv uuid, p_owner uuid, p_key text) returns private.rooms
language plpgsql security definer set search_path = '' as $$
declare
  cfg private.settings; v_code text; v_room private.rooms; v_bytes bytea;
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   -- no 0/O, 1/I/L: people read this off a screen
begin
  select * into cfg from private.settings;
  perform pg_advisory_xact_lock(727001);                      -- two at once must not both take the last place
  delete from private.rooms where created_at < now() - interval '7 days';
  update private.rooms set scene = 'closed', scene_at = now() where scene <> 'closed' and (
    tv_id = p_tv or owner_id = p_owner or seen_at < now() - make_interval(hours => cfg.idle_hours)
    or (scene = 'claim' and created_at < now() - interval '15 minutes'));
  perform private.publish(id) from private.rooms where (tv_id = p_tv or owner_id = p_owner) and scene = 'closed' and scene_at = now();
  if (select count(*) from private.rooms where scene <> 'closed') >= cfg.max_rooms
     and (cfg.host_key is null or p_key is distinct from cfg.host_key) then
    raise exception 'ROOMS_FULL';
  end if;
  loop
    v_bytes := uuid_send(gen_random_uuid()); v_code := '';
    for i in 0..5 loop v_code := v_code || substr(abc, 1 + get_byte(v_bytes, i) % length(abc), 1); end loop;
    exit when not exists (select 1 from private.rooms where code = v_code and scene <> 'closed');
  end loop;
  insert into private.rooms (code, tv_id, tv_seen_at, owner_id, claim_token, scene)
  values (v_code, p_tv, case when p_tv is not null then now() end, p_owner,
          case when p_owner is null then gen_random_uuid() end, case when p_owner is null then 'claim' else 'lobby' end)
  returning * into v_room;
  return v_room;
end $$;

create or replace function public.create_room(p_key text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_room private.rooms := private.new_room(private.me(), null, p_key);
begin
  return jsonb_build_object('id', v_room.id, 'claim', v_room.claim_token);
end $$;

create function public.open_room(p_name text, p_key text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); v_name text := private.clean_name(p_name); v_room private.rooms;
begin
  v_room := private.new_room(null, v_me, p_key);
  perform private.enter(v_room.id, v_me, v_name);
  perform private.publish(v_room.id);
  return v_room.code;
end $$;

-- The TV types the room code. A TV that is still showing the room keeps it: knowing the code is
-- enough to join a party, not to take its screen away. One silent for three minutes is replaced.
create function public.attach_tv(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); r private.rooms; cfg private.settings;
begin
  select * into cfg from private.settings;
  select * into r from private.rooms where code = upper(btrim(p_code)) and scene not in ('claim', 'closed') for update;
  if r.id is null or r.seen_at < now() - make_interval(hours => cfg.idle_hours) then raise exception 'ROOM_NOT_FOUND'; end if;
  if r.tv_id <> v_me and r.tv_seen_at > now() - interval '3 minutes' then raise exception 'TV_TAKEN'; end if;
  update private.rooms set scene = 'closed', scene_at = now() where tv_id = v_me and id <> r.id and scene <> 'closed';
  perform private.publish(id) from private.rooms where tv_id = v_me and id <> r.id and scene = 'closed' and scene_at = now();
  update private.rooms set tv_id = v_me, tv_seen_at = now() where id = r.id;
  perform private.publish(r.id);
  return r.id;
end $$;

-- Owner only: let go of the TV so another one can take over. A song in progress goes back to the front.
create function public.release_tv(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); r private.rooms;
begin
  select * into r from private.rooms where id = p_room and scene not in ('claim', 'closed') and owner_id = v_me and private.is_member(p_room, v_me) for update;
  if r.id is null then raise exception 'NOT_ALLOWED'; end if;
  if r.scene in ('next', 'sing') then
    update private.songs set status = 'waiting', jumped_at = clock_timestamp() where id = r.current_id;
  else
    update private.songs set status = 'done', score = (select round(avg(points)) from private.votes where song_id = r.current_id) where id = r.current_id;
  end if;
  update private.rooms set tv_id = null, tv_seen_at = null, current_id = null, scene = 'lobby', scene_at = now(), paused = false, pos = 0, pos_at = now(), dur = 0 where id = p_room;
  perform private.publish(p_room);
end $$;

-- As before, plus: nothing starts while there is no TV to play it.
create or replace function public.next_song(p_room uuid, p_after bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); r private.rooms; v_next record;
begin
  if not private.may_control(p_room, v_me) then raise exception 'NOT_ALLOWED'; end if;
  select * into r from private.rooms where id = p_room for update;
  if r.tv_id is null then raise exception 'NO_TV'; end if;
  if r.current_id is distinct from p_after then return; end if;
  update private.songs s set status = 'done', score = (select round(avg(points)) from private.votes where song_id = s.id) where s.id = r.current_id;
  select q.id, q.turn into v_next from private.queue(p_room) q order by q.turn, q.id limit 1;
  update private.songs set status = 'current' where id = v_next.id;
  update private.rooms set current_id = v_next.id, round = coalesce(v_next.turn, round), scene = case when v_next.id is null then 'lobby' else 'next' end,
    scene_at = now(), paused = false, pos = 0, pos_at = now(), dur = 0 where id = p_room;
  perform private.publish(p_room);
end $$;

create or replace function public.tick(p_room uuid, p_song bigint, p_pos numeric, p_dur numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.rooms set seen_at = now(), tv_seen_at = now(),
    pos    = case when scene = 'sing' and current_id = p_song then greatest(p_pos, 0) else pos end,
    pos_at = case when scene = 'sing' and current_id = p_song then now() else pos_at end,
    dur    = case when scene = 'sing' and current_id = p_song then greatest(p_dur, 0) else dur end
  where id = p_room and tv_id = private.me() and scene <> 'closed';
  if found and p_song is not null then
    perform realtime.send(jsonb_build_object('song', p_song, 'pos', p_pos, 'dur', p_dur), 'pos', 'room:' || p_room, true);
  end if;
end $$;

revoke execute on function private.new_room(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.open_room(text, text), public.attach_tv(text), public.release_tv(uuid) from public, anon;
grant execute on function public.open_room(text, text), public.attach_tv(text), public.release_tv(uuid) to authenticated;
