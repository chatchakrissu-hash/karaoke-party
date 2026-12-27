-- A room may also be for listening: friends pick songs from their own phones and they play one after
-- another, with nobody called to the microphone in front of a song and no scores after it.

alter table private.rooms add column listen boolean not null default false;

create or replace function private.state(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'v', r.version, 'code', r.code, 'scene', r.scene, 'owner', r.owner_id, 'tv', r.tv_id,
    'order', r.play_order, 'started', r.round > 0, 'paused', r.paused, 'restarts', r.restarts, 'dur', r.dur, 'wide', r.wide, 'listen', r.listen,
    'pos', r.pos + case when r.scene = 'sing' and not r.paused then extract(epoch from now() - r.pos_at) else 0 end,
    'now', extract(epoch from clock_timestamp()),
    'current', (select private.song_json(s) from private.songs s where s.id = r.current_id),
    'votes', (select count(*) from private.votes v where v.song_id = r.current_id),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', m.name) order by m.joined_at)
                         from private.members m where m.room_id = r.id and m.here), '[]'),
    'queue', coalesce((select jsonb_agg(private.song_json(s) order by q.turn)
                       from private.queue(r.id) q join private.songs s on s.id = q.id), '[]'))
  from private.rooms r where r.id = p_room;
$$;

-- As before, plus: a room for listening goes straight into the next song.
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
  update private.rooms set current_id = v_next.id, round = coalesce(v_next.turn, round),
    scene = case when v_next.id is null then 'lobby' when r.listen then 'sing' else 'next' end,
    scene_at = now(), paused = false, pos = 0, pos_at = now(), dur = 0 where id = p_room;
  perform private.publish(p_room);
end $$;

-- Owner only. The song playing now is left alone; what changes is what happens when it ends.
create function public.set_listen(p_room uuid, p_listen boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  update private.rooms set listen = coalesce(p_listen, false)
  where id = p_room and scene <> 'closed' and owner_id = v_me and private.is_member(p_room, v_me);
  if not found then raise exception 'NOT_ALLOWED'; end if;
  perform private.publish(p_room);
end $$;

revoke execute on function public.set_listen(uuid, boolean) from public, anon;
grant execute on function public.set_listen(uuid, boolean) to authenticated;
