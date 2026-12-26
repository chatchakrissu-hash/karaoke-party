-- More ways to cheer, every tap counted, and short messages to the TV.
-- One person still sends at most two messages a second; quick taps travel together as a number.

alter table private.members add column say_at timestamptz not null default 'epoch';

-- Answers how many were taken: 0 = too soon, try again; -1 = nobody is singing, let it go.
drop function public.cheer(uuid, text);
create function public.cheer(p_room uuid, p_kind text, p_n int default 1) returns int
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_song bigint; v_n int := least(greatest(coalesce(p_n, 1), 1), 10);
begin
  if p_kind not in ('malai','clap','shout','heart','firework','rose','glow','toast','crown','laugh','drum','gold','encore') then raise exception 'BAD_CHEER'; end if;
  if not private.is_member(p_room, private.me()) then return -1; end if;
  select current_id into v_song from private.rooms where id = p_room and scene = 'sing';
  if v_song is null then return -1; end if;
  update private.members set cheer_at = clock_timestamp()
  where room_id = p_room and user_id = private.me() and here and cheer_at < clock_timestamp() - interval '500 milliseconds' returning name into v_name;
  if v_name is null then return 0; end if;
  if p_kind = 'malai' then update private.songs set malai = malai + v_n where id = v_song; end if;
  perform realtime.send(jsonb_build_object('name', v_name, 'kind', p_kind, 'song', v_song, 'n', v_n), 'cheer', 'tv:' || p_room, true);
  return v_n;
end $$;

-- A line of text on the TV, with the sender's name on it. Not kept anywhere.
create function public.say(p_room uuid, p_text text) returns void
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
end $$;

revoke execute on function public.cheer(uuid, text, int), public.say(uuid, text) from public, anon;
grant execute on function public.cheer(uuid, text, int), public.say(uuid, text) to authenticated;
