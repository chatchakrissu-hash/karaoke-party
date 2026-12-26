-- The queue runs in the order songs were booked, or shuffled if the room owner prefers.
-- Nobody is moved because of how often they have sung; only the owner can bring a song forward.

alter table private.rooms add column play_order text not null default 'booked' check (play_order in ('booked', 'random'));
alter table private.songs
  add column jumped_at timestamptz,                             -- set when the owner brings the song forward
  add column shuffle double precision not null default random(); -- its place when the order is random

-- Songs brought forward come first, the latest press on top. The rest follow the room's order.
-- A shuffled queue is drawn once and then stays put, so people can still see their turn coming;
-- a song booked later lands somewhere among the others without moving them around.
create or replace function private.queue(p_room uuid)
returns table (id bigint, turn bigint) language sql stable security definer set search_path = '' as $$
  select s.id, row_number() over (order by s.jumped_at desc nulls last, case when r.play_order = 'random' then s.shuffle end, s.id) as turn
  from private.songs s join private.rooms r on r.id = s.room_id
  where s.room_id = p_room and s.status = 'waiting'
  order by turn;
$$;

create or replace function private.state(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'v', r.version, 'code', r.code, 'scene', r.scene, 'owner', r.owner_id, 'tv', r.tv_id,
    'order', r.play_order, 'started', r.round > 0, 'paused', r.paused, 'restarts', r.restarts, 'dur', r.dur,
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

-- Owner only. Choosing random draws a new order every time.
create function public.set_order(p_room uuid, p_order text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  if p_order not in ('booked', 'random') then raise exception 'BAD_ORDER'; end if;
  update private.rooms set play_order = p_order
  where id = p_room and scene <> 'closed' and owner_id = v_me and private.is_member(p_room, v_me);
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if p_order = 'random' then update private.songs set shuffle = random() where room_id = p_room and status = 'waiting'; end if;
  perform private.publish(p_room);
end $$;

-- Owner only. `p_now` false = sing it next; true = put it on now, ending the song on screen.
-- `p_after` is the song the owner saw on screen: if that has changed meanwhile, the new one is
-- not cut off and the chosen song simply waits at the front.
create function public.jump_song(p_song bigint, p_now boolean, p_after bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); r private.rooms;
begin
  select x.* into r from private.rooms x join private.songs s on s.room_id = x.id
  where s.id = p_song and x.scene <> 'closed' and x.owner_id = v_me and private.is_member(x.id, v_me)
  for update of x;
  if r.id is null then raise exception 'NOT_ALLOWED'; end if;
  update private.songs set jumped_at = clock_timestamp() where id = p_song and status = 'waiting';
  if not found then raise exception 'SONG_GONE'; end if;
  if p_now and r.current_id is not distinct from p_after then
    perform public.next_song(r.id, p_after);
  else
    perform private.publish(r.id);
  end if;
end $$;

revoke execute on function public.set_order(uuid, text), public.jump_song(bigint, boolean, bigint) from public, anon;
grant execute on function public.set_order(uuid, text), public.jump_song(bigint, boolean, bigint) to authenticated;
