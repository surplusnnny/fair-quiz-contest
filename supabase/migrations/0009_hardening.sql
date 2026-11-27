-- 생성: 2026-11-27 18:20 KST
-- 0009: 검토 반영(security-reviewer M1·L1~L5, rule-checker L1)
--  1) 허용 목록 표 이름에 qz_ 접두어(공고 2.7.2)
--  2) 문항 함수는 로그인·역할을 먼저 보고, 없는 문항과 남의 문항에 같은 답(L1)
--  3) 잠금을 얻은 뒤의 시각 비교는 clock_timestamp(), 응시 시작은 대회 행을 for share로 읽음(L2)
--  4) 근거 문장 최소 5자(L3), 판단 기준·근거·출처 길이 상한(L4)
--  5) 표시 이름: 같은 이름 금지(대소문자·공백 무시), 보이지 않는 문자·제어 문자·@ 금지(L5)
--  6) 출제자당 시작 전 대회 50개까지(M1)

-- ── 1) 허용 목록 표 이름 ──
alter table private.signup_allowlist rename to qz_signup_allowlist;

create or replace function public.qz_before_user_created(event jsonb) returns jsonb
  language plpgsql stable
  set search_path = ''
as $$
declare
  v_provider text := event -> 'user' -> 'app_metadata' ->> 'provider';
  v_email    text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if v_provider = 'github' then
    return '{}'::jsonb;
  end if;
  if v_provider = 'email'
     and exists (select 1 from private.qz_signup_allowlist a where a.email = v_email) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', '막힘: 허용된 이메일만 가입할 수 있음'));
end;
$$;

-- ── 2), 3) 도우미 ──
create function private.qz_require_setter()
  returns uuid
  language plpgsql stable
  set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if not exists (select 1 from public.qz_profiles where user_id = v_uid and role = 'setter') then
    raise exception '막힘: 출제자만 할 수 있음';
  end if;
  return v_uid;
end;
$$;
revoke execute on function private.qz_require_setter() from public, anon, authenticated;

-- 잠금을 얻은 뒤 다시 잰 시각(clock_timestamp)으로 시작 여부를 봄(기다리는 동안 시작 시각이 지날 수 있음)
create or replace function private.qz_lock_own_contest_before_start(p_contest_id uuid)
  returns void
  language plpgsql
  set search_path = ''
as $$
declare
  v_uid uuid := private.qz_require_setter();
  v_c   public.qz_contests%rowtype;
begin
  select * into v_c from public.qz_contests where id = p_contest_id for update;
  if not found or v_c.setter_id <> v_uid then
    raise exception '막힘: 자기 대회만 고칠 수 있음';
  end if;
  if v_c.starts_at <= pg_catalog.clock_timestamp() then
    raise exception '막힘: 대회가 시작되어 고칠 수 없음';
  end if;
end;
$$;

-- 문항 id로 그 문항의 대회를 찾음. 없는 문항과 남의 대회 문항은 같은 문구로 거절
create function private.qz_own_question_contest(p_question_id uuid)
  returns uuid
  language plpgsql stable
  set search_path = ''
as $$
declare
  v_uid     uuid := private.qz_require_setter();
  v_contest uuid;
begin
  select q.contest_id into v_contest
    from public.qz_questions q
    join public.qz_contests c on c.id = q.contest_id
   where q.id = p_question_id and c.setter_id = v_uid;
  if v_contest is null then
    raise exception '막힘: 자기 대회의 문항만 고칠 수 있음';
  end if;
  return v_contest;
end;
$$;
revoke execute on function private.qz_own_question_contest(uuid) from public, anon, authenticated;

-- ── 4) 입력 길이와 근거 최소 길이 ──
create function private.qz_check_question_text(p_criterion text, p_evidence text, p_evidence_source text)
  returns void
  language plpgsql immutable
  set search_path = ''
as $$
begin
  if pg_catalog.char_length(coalesce(p_criterion, '')) > 2000
     or pg_catalog.char_length(coalesce(p_evidence, '')) > 2000 then
    raise exception '막힘: 판단 기준과 근거 문장은 2000자 이하여야 함';
  end if;
  if pg_catalog.char_length(coalesce(p_evidence_source, '')) > 500 then
    raise exception '막힘: 근거의 출처는 500자 이하여야 함';
  end if;
end;
$$;
revoke execute on function private.qz_check_question_text(text, text, text) from public, anon, authenticated;

create or replace function private.qz_approval_problem(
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
  if pg_catalog.char_length(v_ev) < 5 then
    return '근거 문장은 자료에서 따온 5자 이상의 문장이어야 함';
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

-- ── 문항 함수 다시 만들기(시그니처·권한은 그대로) ──
create or replace function public.qz_save_question(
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
  perform private.qz_check_question_text(p_criterion, p_evidence, p_evidence_source);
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

create or replace function public.qz_update_question(
  p_id uuid, p_body text, p_choices text[], p_correct smallint,
  p_criterion text, p_evidence text, p_evidence_source text)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_contest uuid := private.qz_own_question_contest(p_id);
begin
  perform private.qz_lock_own_contest_before_start(v_contest);
  perform private.qz_check_question_input(p_body, p_choices, p_correct);
  perform private.qz_check_question_text(p_criterion, p_evidence, p_evidence_source);
  update public.qz_questions
     set body = pg_catalog.btrim(p_body), choices = p_choices, correct_choice = p_correct,
         criterion = coalesce(p_criterion, ''), evidence = coalesce(p_evidence, ''),
         evidence_source = coalesce(p_evidence_source, ''),
         approved = false, approved_at = null
   where id = p_id and contest_id = v_contest;
end;
$$;

create or replace function public.qz_delete_question(p_id uuid)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_contest uuid := private.qz_own_question_contest(p_id);
begin
  perform private.qz_lock_own_contest_before_start(v_contest);
  delete from public.qz_questions where id = p_id and contest_id = v_contest;
end;
$$;

create or replace function public.qz_approve_question(p_id uuid)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_contest uuid := private.qz_own_question_contest(p_id);
  v_q       public.qz_questions%rowtype;
  v_source  text;
  v_problem text;
begin
  -- 대회 행을 먼저 잠근 뒤 문항 행을 잠금(자료 저장과 잠금 순서를 맞춤)
  perform private.qz_lock_own_contest_before_start(v_contest);
  select * into v_q from public.qz_questions where id = p_id and contest_id = v_contest for update;
  if not found then
    raise exception '막힘: 자기 대회의 문항만 고칠 수 있음';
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

-- ── 3) 대회 고치기도 잠금 뒤 clock_timestamp로 비교 ──
create or replace function public.qz_update_contest(p_id uuid, p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
begin
  perform private.qz_lock_own_contest_before_start(p_id);
  perform private.qz_check_contest_fields(p_title, p_starts_at, p_ends_at);
  update public.qz_contests
     set title = pg_catalog.btrim(p_title), starts_at = p_starts_at, ends_at = p_ends_at
   where id = p_id;
end;
$$;

-- ── 6) 출제자당 시작 전 대회 50개까지 ──
create or replace function public.qz_create_contest(p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
  returns uuid
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid uuid := private.qz_require_setter();
  v_id  uuid;
begin
  perform private.qz_check_contest_fields(p_title, p_starts_at, p_ends_at);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('qz_contest_' || v_uid::text));
  if (select count(*) from public.qz_contests
       where setter_id = v_uid and starts_at > pg_catalog.clock_timestamp()) >= 50 then
    raise exception '막힘: 시작 전 대회는 50개까지 둘 수 있음';
  end if;
  insert into public.qz_contests (setter_id, title, starts_at, ends_at)
  values (v_uid, pg_catalog.btrim(p_title), p_starts_at, p_ends_at)
  returning id into v_id;
  insert into public.qz_contest_sources (contest_id) values (v_id);
  return v_id;
end;
$$;

-- ── 3) 응시 시작: 대회 행을 for share로 읽어 출제자의 변경과 순서를 맞춤 ──
create or replace function public.qz_start_attempt(p_contest_id uuid)
  returns uuid
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_now    timestamptz;
  v_c      public.qz_contests%rowtype;
  v_count  int;
  v_order  uuid[];
  v_orders jsonb;
  v_id     uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if not exists (select 1 from public.qz_profiles where user_id = v_uid and role = 'player') then
    raise exception '막힘: 응시자만 응시할 수 있음';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id for share;
  if not found then
    raise exception '막힘: 대회가 없음';
  end if;
  v_now := pg_catalog.clock_timestamp();
  if v_c.setter_id = v_uid then
    raise exception '막힘: 자기 대회에는 응시할 수 없음';
  end if;
  if v_now < v_c.starts_at then
    raise exception '막힘: 대회가 아직 시작하지 않음';
  end if;
  if v_now >= v_c.ends_at then
    raise exception '막힘: 대회가 끝남';
  end if;
  select count(*) into v_count from public.qz_questions where contest_id = p_contest_id and approved;
  if v_count < 5 or v_count > 20 then
    raise exception '막힘: 승인한 문항이 5개 이상 20개 이하여야 응시할 수 있음(지금 %개)', v_count;
  end if;
  if exists (select 1 from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid) then
    raise exception '막힘: 이 대회에는 이미 응시함';
  end if;

  select pg_catalog.array_agg(id order by pg_catalog.random()) into v_order
    from public.qz_questions where contest_id = p_contest_id and approved;
  select pg_catalog.jsonb_object_agg(
           q::text,
           (select pg_catalog.jsonb_agg(n order by pg_catalog.random()) from pg_catalog.generate_series(1, 4) n))
    into v_orders
    from pg_catalog.unnest(v_order) q;

  insert into public.qz_attempts (contest_id, player_id, started_at, question_order, choice_orders)
  values (p_contest_id, v_uid, v_now, v_order, v_orders)
  on conflict (contest_id, player_id) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception '막힘: 이 대회에는 이미 응시함';
  end if;
  return v_id;
end;
$$;

-- ── 5) 표시 이름 ──
create unique index qz_profiles_display_name_key
  on public.qz_profiles (pg_catalog.lower(private.qz_norm(display_name)));

create or replace function public.qz_set_role(p_role text, p_display_name text) returns void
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
  if v_name ~ '[[:cntrl:]]' or v_name ~ '[​-‏⁠﻿]' or pg_catalog.strpos(v_name, '@') > 0 then
    raise exception '막힘: 표시 이름에 보이지 않는 문자나 @를 쓸 수 없음';
  end if;
  if exists (select 1 from public.qz_profiles
              where pg_catalog.lower(private.qz_norm(display_name)) = pg_catalog.lower(private.qz_norm(v_name))) then
    raise exception '막힘: 이미 쓰는 표시 이름임';
  end if;

  insert into public.qz_profiles (user_id, display_name, role)
  values (v_uid, v_name, p_role)
  on conflict (user_id) do nothing;
  if not found then
    raise exception '막힘: 역할은 바꿀 수 없음';
  end if;
end;
$$;
