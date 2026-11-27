-- 생성: 2026-11-27 15:08 KST
-- 0005: 자료, 문항, 승인 검사(R3, R4, R7, R21, C2~C4, DESIGN 6장)

-- 도우미: 호출자가 그 대회의 출제자이고 대회가 아직 시작 전인지 보고, 대회 행을 잠금
create function private.qz_lock_own_contest_before_start(p_contest_id uuid)
  returns void
  language plpgsql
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
    raise exception '막힘: 출제자만 할 수 있음';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id for update;
  if not found then
    raise exception '막힘: 대회가 없음';
  end if;
  if v_c.setter_id <> v_uid then
    raise exception '막힘: 자기 대회만 고칠 수 있음';
  end if;
  if v_c.starts_at <= pg_catalog.now() then
    raise exception '막힘: 대회가 시작되어 고칠 수 없음';
  end if;
end;
$$;
revoke execute on function private.qz_lock_own_contest_before_start(uuid) from public, anon, authenticated;

-- 도우미: 저장할 때의 입력 형식 검사(R4). 승인 검사와 따로 둠
create function private.qz_check_question_input(p_body text, p_choices text[], p_correct smallint)
  returns void
  language plpgsql immutable
  set search_path = ''
as $$
begin
  if pg_catalog.char_length(pg_catalog.btrim(coalesce(p_body, ''))) < 1 then
    raise exception '막힘: 본문을 적어야 함';
  end if;
  if pg_catalog.char_length(p_body) > 2000 then
    raise exception '막힘: 본문은 2000자 이하여야 함';
  end if;
  if p_choices is null or pg_catalog.array_ndims(p_choices) <> 1
     or pg_catalog.array_length(p_choices, 1) <> 4
     or pg_catalog.array_position(p_choices, null) is not null then
    raise exception '막힘: 선택지는 4개여야 함';
  end if;
  if exists (select 1 from pg_catalog.unnest(p_choices) c where pg_catalog.char_length(c) > 500) then
    raise exception '막힘: 선택지는 500자 이하여야 함';
  end if;
  if p_correct is null or p_correct not between 1 and 4 then
    raise exception '막힘: 정답은 1~4 가운데 하나여야 함';
  end if;
end;
$$;
revoke execute on function private.qz_check_question_input(text, text[], smallint) from public, anon, authenticated;

-- 도우미: 승인 검사 4가지(C2~C4). 문제가 없으면 null, 있으면 이유
create function private.qz_approval_problem(
  p_body text, p_choices text[], p_criterion text, p_evidence text, p_evidence_source text, p_source text)
  returns text
  language plpgsql immutable
  set search_path = ''
as $$
declare
  v_words  text[] := array['가장', '최초', '최고', '제일', '최대', '최소'];
  v_all    text := coalesce(p_body, '') || ' ' || pg_catalog.array_to_string(coalesce(p_choices, '{}'), ' ');
  v_ev     text := private.qz_norm(p_evidence);
  v_src    text := private.qz_norm(p_source);
  v_norm   text[];
begin
  if exists (select 1 from pg_catalog.unnest(v_words) w where pg_catalog.strpos(v_all, w) > 0)
     and private.qz_norm(p_criterion) = '' then
    return '최상급 표현(가장·최초·최고·제일·최대·최소)이 있으면 판단 기준을 적어야 함';
  end if;
  if v_ev = '' then
    return '근거 문장을 적어야 함';
  end if;
  if v_src = '' then
    return '대회 자료가 비어 있음';
  end if;
  if pg_catalog.strpos(v_src, v_ev) = 0 then
    return '근거 문장이 대회 자료에 그대로 있지 않음';
  end if;
  if private.qz_norm(p_evidence_source) = '' then
    return '근거의 출처를 적어야 함';
  end if;
  select pg_catalog.array_agg(pg_catalog.lower(private.qz_norm(c))) into v_norm from pg_catalog.unnest(p_choices) c;
  if pg_catalog.array_length(v_norm, 1) is distinct from 4
     or '' = any (v_norm)
     or (select count(distinct x) from pg_catalog.unnest(v_norm) x) <> 4 then
    return '선택지 4개는 비어 있지 않고 서로 달라야 함';
  end if;
  return null;
end;
$$;
revoke execute on function private.qz_approval_problem(text, text[], text, text, text, text) from public, anon, authenticated;

-- 자료 저장: 시작 전, 그 대회 출제자만. 저장 뒤 승인 검사를 통과하지 못하는 승인 문항은 초안으로 돌림
create function public.qz_save_source(p_contest_id uuid, p_text text)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_text text := coalesce(p_text, '');
begin
  perform private.qz_lock_own_contest_before_start(p_contest_id);
  if pg_catalog.char_length(v_text) > 50000 then
    raise exception '막힘: 자료는 50000자 이하여야 함';
  end if;
  insert into public.qz_contest_sources (contest_id, source_text, updated_at)
  values (p_contest_id, v_text, pg_catalog.now())
  on conflict (contest_id) do update set source_text = excluded.source_text, updated_at = excluded.updated_at;

  update public.qz_questions q
     set approved = false, approved_at = null
   where q.contest_id = p_contest_id
     and q.approved
     and private.qz_approval_problem(q.body, q.choices, q.criterion, q.evidence, q.evidence_source, v_text) is not null;
end;
$$;
revoke execute on function public.qz_save_source(uuid, text) from public, anon, authenticated;
grant execute on function public.qz_save_source(uuid, text) to authenticated;

-- 문항 저장: 초안으로 넣음
create function public.qz_save_question(
  p_contest_id uuid, p_body text, p_choices text[], p_correct smallint,
  p_criterion text, p_evidence text, p_evidence_source text, p_origin text default 'manual')
  returns uuid
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.qz_lock_own_contest_before_start(p_contest_id);
  perform private.qz_check_question_input(p_body, p_choices, p_correct);
  if p_origin is null or p_origin not in ('manual', 'ai') then
    raise exception '막힘: 문항 출처 구분이 올바르지 않음';
  end if;
  if (select count(*) from public.qz_questions where contest_id = p_contest_id) >= 100 then
    raise exception '막힘: 한 대회의 문항은 100개까지 넣을 수 있음';
  end if;
  insert into public.qz_questions
    (contest_id, body, choices, correct_choice, approved, criterion, evidence, evidence_source, origin)
  values
    (p_contest_id, pg_catalog.btrim(p_body), p_choices, p_correct, false,
     coalesce(p_criterion, ''), coalesce(p_evidence, ''), coalesce(p_evidence_source, ''), p_origin)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.qz_save_question(uuid, text, text[], smallint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.qz_save_question(uuid, text, text[], smallint, text, text, text, text) to authenticated;

-- 문항 고치기: contest_id는 받지 않음(다른 대회로 옮길 수 없음). 고치면 초안으로 돌림
create function public.qz_update_question(
  p_id uuid, p_body text, p_choices text[], p_correct smallint,
  p_criterion text, p_evidence text, p_evidence_source text)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_contest uuid;
begin
  select contest_id into v_contest from public.qz_questions where id = p_id;
  if not found then
    raise exception '막힘: 문항이 없음';
  end if;
  perform private.qz_lock_own_contest_before_start(v_contest);
  perform private.qz_check_question_input(p_body, p_choices, p_correct);
  update public.qz_questions
     set body = pg_catalog.btrim(p_body), choices = p_choices, correct_choice = p_correct,
         criterion = coalesce(p_criterion, ''), evidence = coalesce(p_evidence, ''),
         evidence_source = coalesce(p_evidence_source, ''),
         approved = false, approved_at = null
   where id = p_id and contest_id = v_contest;
end;
$$;
revoke execute on function public.qz_update_question(uuid, text, text[], smallint, text, text, text) from public, anon, authenticated;
grant execute on function public.qz_update_question(uuid, text, text[], smallint, text, text, text) to authenticated;

-- 문항 지우기
create function public.qz_delete_question(p_id uuid)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_contest uuid;
begin
  select contest_id into v_contest from public.qz_questions where id = p_id;
  if not found then
    raise exception '막힘: 문항이 없음';
  end if;
  perform private.qz_lock_own_contest_before_start(v_contest);
  delete from public.qz_questions where id = p_id and contest_id = v_contest;
end;
$$;
revoke execute on function public.qz_delete_question(uuid) from public, anon, authenticated;
grant execute on function public.qz_delete_question(uuid) to authenticated;

-- 승인: 시작 전, 그 대회 출제자만, 승인 검사 4가지를 모두 통과해야 함
create function public.qz_approve_question(p_id uuid)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_contest uuid;
  v_q       public.qz_questions%rowtype;
  v_source  text;
  v_problem text;
begin
  select contest_id into v_contest from public.qz_questions where id = p_id;
  if not found then
    raise exception '막힘: 문항이 없음';
  end if;
  -- 대회 행을 먼저 잠근 뒤 문항 행을 잠금(자료 저장과 잠금 순서를 맞춤)
  perform private.qz_lock_own_contest_before_start(v_contest);
  select * into v_q from public.qz_questions where id = p_id and contest_id = v_contest for update;
  if not found then
    raise exception '막힘: 문항이 없음';
  end if;
  if v_q.approved then
    raise exception '막힘: 이미 승인한 문항임';
  end if;
  select source_text into v_source from public.qz_contest_sources where contest_id = v_contest;
  v_problem := private.qz_approval_problem(
    v_q.body, v_q.choices, v_q.criterion, v_q.evidence, v_q.evidence_source, coalesce(v_source, ''));
  if v_problem is not null then
    raise exception '막힘: %', v_problem;
  end if;
  update public.qz_questions set approved = true, approved_at = pg_catalog.now() where id = p_id;
end;
$$;
revoke execute on function public.qz_approve_question(uuid) from public, anon, authenticated;
grant execute on function public.qz_approve_question(uuid) to authenticated;
