-- 생성: 2026-11-27 17:05 KST
-- 0008: AI 호출 기록과 한도(F8, C9, 허점 21, DESIGN 6장, 8장)
-- 호출 전 qz_ai_begin: 그 대회 출제자, 시작 전, 사용자당 분당 3회·하루 30회, 앱 전체 하루 200회
-- 호출 뒤 qz_ai_finish: qz_ai_begin이 만든 자기 행을 한 번만 채움

create function public.qz_ai_begin(p_contest_id uuid)
  returns uuid
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_id  uuid;
begin
  -- 로그인, 출제자, 자기 대회, 시작 전(C9: 시작 뒤 AI 초안도 문항 추가로 봄)
  perform private.qz_lock_own_contest_before_start(p_contest_id);
  -- 같은 사용자의 동시 호출이 한도를 넘지 않게 사용자 단위로 잠금
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('qz_ai_' || v_uid::text));

  if (select count(*) from public.qz_ai_logs
       where setter_id = v_uid and created_at > v_now - interval '1 minute') >= 3 then
    raise exception '막힘: AI 초안은 1분에 3번까지 만들 수 있음';
  end if;
  if (select count(*) from public.qz_ai_logs
       where setter_id = v_uid and created_at > v_now - interval '1 day') >= 30 then
    raise exception '막힘: AI 초안은 하루에 30번까지 만들 수 있음';
  end if;
  if (select count(*) from public.qz_ai_logs where created_at > v_now - interval '1 day') >= 200 then
    raise exception '막힘: 오늘은 앱 전체의 AI 초안 한도를 다 썼음';
  end if;

  insert into public.qz_ai_logs (contest_id, setter_id, created_at)
  values (p_contest_id, v_uid, v_now)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.qz_ai_begin(uuid) from public, anon, authenticated;
grant execute on function public.qz_ai_begin(uuid) to authenticated;

create function public.qz_ai_finish(
  p_log_id uuid, p_model text, p_status text, p_http_status int, p_duration_ms int, p_draft_count int)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if p_status is null or p_status not in ('ok', 'timeout', 'http_error', 'empty', 'bad_format') then
    raise exception '막힘: 기록 상태가 올바르지 않음';
  end if;
  update public.qz_ai_logs
     set model = pg_catalog.left(coalesce(p_model, ''), 500),
         status = p_status,
         http_status = p_http_status,
         duration_ms = greatest(coalesce(p_duration_ms, 0), 0),
         draft_count = greatest(coalesce(p_draft_count, 0), 0)
   where id = p_log_id and setter_id = v_uid and status is null;
  if not found then
    raise exception '막힘: 자기 기록을 한 번만 남길 수 있음';
  end if;
end;
$$;
revoke execute on function public.qz_ai_finish(uuid, text, text, int, int, int) from public, anon, authenticated;
grant execute on function public.qz_ai_finish(uuid, text, text, int, int, int) to authenticated;
