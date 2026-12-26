-- What people cheer and write shows on every phone, not only on the TV.
--
-- A cheer still goes to the TV alone (2 messages). Sent to a full room it would cost 13 each time, and ten people
-- tapping would pass the free plan's 100 messages a second. So the TV, which hears them all, hands them on gathered:
-- one message for the whole room every second and a half, however many people tap.

create function public.pass_cheers(p_room uuid, p_cheers jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not exists (select 1 from private.rooms where id = p_room and tv_id = private.me() and scene <> 'closed') then raise exception 'NOT_ALLOWED'; end if;
  if jsonb_typeof(p_cheers) is distinct from 'array' then raise exception 'BAD_CHEER'; end if;
  -- only names that are in the room now, so a screen cannot put words or strangers on people's phones
  select jsonb_agg(jsonb_build_object('name', m.name, 'kind', c.kind, 'n', least(greatest(coalesce(c.n, 1), 1), 99))) into v
  from (select * from jsonb_to_recordset(p_cheers) as x(name text, kind text, n int) limit 12) c
  join private.members m on m.room_id = p_room and m.here and m.name = c.name
  where c.kind ~ '^[a-z]{2,12}$';
  if v is not null then perform realtime.send(jsonb_build_object('cheers', v), 'crowd', 'room:' || p_room, true); end if;
end $$;

-- As before, plus the room. Few and slow (one per person every three seconds), so these go straight to everyone.
create or replace function public.say(p_room uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text; v text := btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
begin
  if not private.is_member(p_room, private.me()) then raise exception 'NOT_IN_ROOM'; end if;
  if v = '' then raise exception 'SAY_EMPTY'; end if;
  if not exists (select 1 from private.rooms where id = p_room and scene = 'sing') then raise exception 'NO_SINGER'; end if;
  update private.members set say_at = clock_timestamp()
  where room_id = p_room and user_id = private.me() and here and say_at < clock_timestamp() - interval '3 seconds' returning name into v_name;
  if v_name is null then raise exception 'SAY_SLOW'; end if;
  perform realtime.send(jsonb_build_object('name', v_name, 'text', left(v, 40)), 'say', 'tv:' || p_room, true);
  perform realtime.send(jsonb_build_object('said', jsonb_build_object('name', v_name, 'text', left(v, 40))), 'crowd', 'room:' || p_room, true);
end $$;

revoke execute on function public.pass_cheers(uuid, jsonb) from public, anon;
grant execute on function public.pass_cheers(uuid, jsonb) to authenticated;
