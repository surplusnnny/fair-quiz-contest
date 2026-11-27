-- 생성: 2026-11-27 14:02 KST
-- 0003: 역할 정하기(R1, DESIGN 3.2절). 프로필이 없을 때 한 번만 만들고, 이미 있으면 「막힘」

create function public.qz_set_role(p_role text, p_display_name text) returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := pg_catalog.btrim(coalesce(p_display_name, ''));
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if exists (select 1 from public.qz_profiles where user_id = v_uid) then
    raise exception '막힘: 역할은 바꿀 수 없음';
  end if;
  if p_role is null or p_role not in ('setter', 'player') then
    raise exception '막힘: 역할은 출제자(setter)나 응시자(player)만 고를 수 있음';
  end if;
  if pg_catalog.char_length(v_name) not between 1 and 30 then
    raise exception '막힘: 표시 이름은 1~30자여야 함';
  end if;

  insert into public.qz_profiles (user_id, display_name, role)
  values (v_uid, v_name, p_role)
  on conflict (user_id) do nothing;
  if not found then
    -- 같은 사용자가 동시에 두 번 부른 경우
    raise exception '막힘: 역할은 바꿀 수 없음';
  end if;
end;
$$;

revoke execute on function public.qz_set_role(text, text) from public, anon, authenticated;
grant execute on function public.qz_set_role(text, text) to authenticated;
