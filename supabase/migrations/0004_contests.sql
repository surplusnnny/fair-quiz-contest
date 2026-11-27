-- 생성: 2026-11-27 14:42 KST
-- 0004: 대회 개최·수정·정보(R3, R5, R7, C7, DESIGN 6장)

-- 도우미: 제목, 시작이 미래인지, 길이 6분~24시간(만들 때와 고칠 때 같은 검사)
create function private.qz_check_contest_fields(p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
  returns void
  language plpgsql stable
  set search_path = ''
as $$
begin
  if pg_catalog.char_length(pg_catalog.btrim(coalesce(p_title, ''))) not between 1 and 100 then
    raise exception '막힘: 대회 이름은 1~100자여야 함';
  end if;
  if p_starts_at is null or p_ends_at is null then
    raise exception '막힘: 시작 시각과 종료 시각을 넣어야 함';
  end if;
  if p_starts_at <= pg_catalog.now() then
    raise exception '막힘: 시작 시각은 지금보다 뒤여야 함';
  end if;
  if p_ends_at - p_starts_at < interval '6 minutes' or p_ends_at - p_starts_at > interval '24 hours' then
    raise exception '막힘: 대회 길이는 6분 이상 24시간 이하여야 함';
  end if;
end;
$$;
revoke execute on function private.qz_check_contest_fields(text, timestamptz, timestamptz) from public, anon, authenticated;

-- 대회 만들기: 출제자만. 빈 자료 행도 함께 만듦
create function public.qz_create_contest(p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
  returns uuid
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if not exists (select 1 from public.qz_profiles where user_id = v_uid and role = 'setter') then
    raise exception '막힘: 출제자만 대회를 열 수 있음';
  end if;
  perform private.qz_check_contest_fields(p_title, p_starts_at, p_ends_at);

  insert into public.qz_contests (setter_id, title, starts_at, ends_at)
  values (v_uid, pg_catalog.btrim(p_title), p_starts_at, p_ends_at)
  returning id into v_id;
  insert into public.qz_contest_sources (contest_id) values (v_id);
  return v_id;
end;
$$;
revoke execute on function public.qz_create_contest(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.qz_create_contest(text, timestamptz, timestamptz) to authenticated;

-- 대회 고치기: 그 대회 출제자만, 저장된(옛) 시작 시각이 아직 미래일 때만
create function public.qz_update_contest(p_id uuid, p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c   public.qz_contests%rowtype;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if not exists (select 1 from public.qz_profiles where user_id = v_uid and role = 'setter') then
    raise exception '막힘: 출제자만 대회를 고칠 수 있음';
  end if;
  select * into v_c from public.qz_contests where id = p_id for update;
  if not found then
    raise exception '막힘: 대회가 없음';
  end if;
  if v_c.setter_id <> v_uid then
    raise exception '막힘: 자기 대회만 고칠 수 있음';
  end if;
  if v_c.starts_at <= pg_catalog.now() then
    raise exception '막힘: 대회가 시작되어 고칠 수 없음';
  end if;
  perform private.qz_check_contest_fields(p_title, p_starts_at, p_ends_at);

  update public.qz_contests
     set title = pg_catalog.btrim(p_title), starts_at = p_starts_at, ends_at = p_ends_at
   where id = p_id;
end;
$$;
revoke execute on function public.qz_update_contest(uuid, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.qz_update_contest(uuid, text, timestamptz, timestamptz) to authenticated;

-- 대회 정보: 누구나. 정답·자료·남의 응시는 넣지 않음
create function public.qz_contest_info(p_contest_id uuid)
  returns jsonb
  language plpgsql stable security definer
  set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_now     timestamptz := pg_catalog.now();
  v_c       public.qz_contests%rowtype;
  v_reveal  timestamptz;
  v_status  text;
  v_count   int;
  v_attempt jsonb;
begin
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없음';
  end if;
  v_reveal := v_c.ends_at + interval '5 minutes';
  v_status := case
    when v_now < v_c.starts_at then 'before'
    when v_now < v_c.ends_at   then 'running'
    when v_now < v_reveal      then 'ended'
    else 'revealed'
  end;
  select count(*) into v_count from public.qz_questions where contest_id = p_contest_id and approved;
  if v_uid is not null then
    select jsonb_build_object('id', a.id, 'submitted', a.submitted_at is not null)
      into v_attempt
      from public.qz_attempts a
     where a.contest_id = p_contest_id and a.player_id = v_uid;
  end if;

  return jsonb_build_object(
    'id', v_c.id,
    'title', v_c.title,
    'starts_at', v_c.starts_at,
    'ends_at', v_c.ends_at,
    'reveal_at', v_reveal,
    'status', v_status,
    'approved_count', v_count,
    'is_setter', v_uid is not null and v_c.setter_id = v_uid,
    'my_attempt', v_attempt,
    'server_now', v_now
  );
end;
$$;
revoke execute on function public.qz_contest_info(uuid) from public, anon, authenticated;
grant execute on function public.qz_contest_info(uuid) to anon, authenticated;
