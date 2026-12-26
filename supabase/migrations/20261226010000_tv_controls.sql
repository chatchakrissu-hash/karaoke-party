-- Two more things the TV, the owner and the singer may do: move to another point in the song, and
-- choose whether the clip fills the TV or shares it with the queue.

alter table private.rooms add column wide boolean not null default true;

create or replace function private.state(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'v', r.version, 'code', r.code, 'scene', r.scene, 'owner', r.owner_id, 'tv', r.tv_id,
    'order', r.play_order, 'started', r.round > 0, 'paused', r.paused, 'restarts', r.restarts, 'dur', r.dur, 'wide', r.wide,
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

-- `restarts` tells the TV "go to pos now", whether that is the beginning or anywhere else. Two seconds
-- before the end is the furthest: past it the clip would finish before anyone saw what happened.
create function public.seek(p_room uuid, p_song bigint, p_pos numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.may_control(p_room, private.me()) then raise exception 'NOT_ALLOWED'; end if;
  if p_pos is null or p_pos = 'NaN' then raise exception 'BAD_POS'; end if;
  update private.rooms set pos = greatest(0, case when dur > 0 then least(p_pos, dur - 2) else p_pos end), pos_at = now(), restarts = restarts + 1
  where id = p_room and scene = 'sing' and current_id = p_song;
  if found then perform private.publish(p_room); end if;
end $$;

create function public.set_wide(p_room uuid, p_wide boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.may_control(p_room, private.me()) then raise exception 'NOT_ALLOWED'; end if;
  update private.rooms set wide = p_wide where id = p_room and wide is distinct from p_wide;
  if found then perform private.publish(p_room); end if;
end $$;

revoke execute on function public.seek(uuid, bigint, numeric), public.set_wide(uuid, boolean) from public, anon;
grant execute on function public.seek(uuid, bigint, numeric), public.set_wide(uuid, boolean) to authenticated;
