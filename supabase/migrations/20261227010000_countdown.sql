-- The New Year countdown can be put on the room's screen by hand: to stand by until midnight, or to
-- rehearse. The song in progress is held meanwhile, for the whole room, and goes on afterwards.
-- The screen itself does the same for the last minute of the year, so nobody has to press anything.

alter table private.rooms
  add column standby  boolean not null default false,          -- the countdown page is up, waiting for midnight
  add column count_to timestamptz,                             -- a rehearsal: the moment it calls midnight
  add column held     boolean not null default false;          -- the song was playing when the page went up

create or replace function private.state(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'v', r.version, 'code', r.code, 'scene', r.scene, 'owner', r.owner_id, 'tv', r.tv_id,
    'order', r.play_order, 'started', r.round > 0, 'paused', r.paused, 'restarts', r.restarts, 'dur', r.dur, 'wide', r.wide, 'listen', r.listen,
    'standby', r.standby, 'countTo', extract(epoch from r.count_to),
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

-- The owner or the screen. `p_standby` puts the page up or takes it down; `p_test` counts down fifteen
-- seconds from now on top of that. Times are moments, not clock readings: which time zone the server
-- keeps does not matter, and midnight in Thailand is worked out by the app.
create function public.set_countdown(p_room uuid, p_standby boolean, p_test boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); r private.rooms; v_up boolean; v_was boolean;
begin
  select * into r from private.rooms where id = p_room and scene not in ('claim', 'closed')
    and (tv_id = v_me or (owner_id = v_me and private.is_member(p_room, v_me))) for update;
  if r.id is null then raise exception 'NOT_ALLOWED'; end if;
  if r.tv_id is null and (p_standby or p_test) then raise exception 'NO_TV'; end if;
  v_was := r.standby or r.count_to is not null;
  v_up := coalesce(p_standby, false) or coalesce(p_test, false);
  if v_up and not v_was then
    r.held := r.scene = 'sing' and not r.paused;
    if r.held then r.pos := r.pos + extract(epoch from now() - r.pos_at); r.paused := true; end if;
    r.pos_at := now();
  elsif v_was and not v_up then
    if r.held then r.paused := false; end if;
    r.held := false; r.pos_at := now();
  end if;
  update private.rooms set standby = coalesce(p_standby, false), count_to = case when p_test then now() + interval '15 seconds' end,
    held = r.held, paused = r.paused, pos = r.pos, pos_at = r.pos_at
  where id = p_room;
  perform private.publish(p_room);
end $$;

revoke execute on function public.set_countdown(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_countdown(uuid, boolean, boolean) to authenticated;
