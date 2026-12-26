-- The rooms this visitor is already in and that are still open, for the home page: someone who
-- pressed back by accident returns with one tap. Only their own; there is still no list of rooms.
create function public.my_rooms() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('code', r.code, 'owner', r.owner_id is not distinct from v_me,
                                        'people', (select count(*) from private.members p where p.room_id = r.id and p.here))
                     order by m.joined_at desc)
    from private.members m join private.rooms r on r.id = m.room_id
    where m.user_id = v_me and m.here and r.scene not in ('claim', 'closed')), '[]');
end $$;

revoke execute on function public.my_rooms() from public, anon;
grant execute on function public.my_rooms() to authenticated;
