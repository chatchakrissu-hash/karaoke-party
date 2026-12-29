-- Wider friend voting (0..100 in steps of 10), higher default search limits (Innertube search
-- does not hit YouTube Data API's 100/day cap), and live version/key switching for the current song.

alter table private.votes drop constraint if exists votes_points_check;
alter table private.votes add constraint votes_points_check
  check (points in (0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100));

alter table private.settings
  alter column searches_day set default 5000,
  alter column searches_user set default 500;
update private.settings
  set searches_day = greatest(searches_day, 5000),
      searches_user = greatest(searches_user, 500);

-- Swap the YouTube video of the song currently on stage (e.g., male key, female key, or vocal version).
-- Only those who may control the room (TV, owner, or current singer) may call it while the song is up.
create function public.swap_song(
  p_room uuid,
  p_song bigint,
  p_video text,
  p_title text,
  p_artist text default '',
  p_lead numeric default 0
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  if not private.may_control(p_room, v_me) then raise exception 'NOT_ALLOWED'; end if;
  if not exists (
    select 1 from private.rooms
    where id = p_room and current_id = p_song and scene in ('next', 'sing')
  ) then
    raise exception 'SONG_GONE';
  end if;
  update private.songs
    set video_id = p_video,
        title = left(btrim(p_title), 120),
        artist = left(btrim(coalesce(p_artist, '')), 120),
        lead = greatest(0, least(60, coalesce(p_lead, 0))),
        fix = 0
    where id = p_song and room_id = p_room;
  update private.rooms
    set pos = 0,
        pos_at = now(),
        dur = 0,
        paused = false
    where id = p_room and current_id = p_song;
  perform private.publish(p_room);
end $$;

revoke execute on function public.swap_song(uuid, bigint, text, text, text, numeric) from public, anon;
grant execute on function public.swap_song(uuid, bigint, text, text, text, numeric) to authenticated;
