-- 생성: 2026-11-27 18:38 KST
-- 공정한 온라인 퀴즈 대회: 마감 판의 DB 정의(공고 2.7.2)
-- 2026-11-27에 Supabase MCP의 읽기 전용 SQL(pg_catalog, pg_get_functiondef, pg_policies, role_table_grants)로
-- 실제 DB에서 뽑은 정의를 실행 순서(외래 키 순서)대로 모음. supabase/migrations/0001~0011을 차례로 적용한 결과와 같음
-- 대상: public 스키마의 qz_ 표 7개와 함수, private 스키마의 qz_ 표 1개와 도우미 함수
-- 참고: Before User Created 훅(public.qz_before_user_created)은 Supabase 대시보드 Authentication → Hooks에서 켬

-- ════════════════════════════════════════════════════════════
-- 스키마
-- ════════════════════════════════════════════════════════════
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;

-- ════════════════════════════════════════════════════════════
-- 표(★ = 공고 2.7.3항 목록에 더한 표·열)
-- ════════════════════════════════════════════════════════════
create table public.qz_profiles (
  user_id uuid not null,
  display_name text not null,
  role text not null,
  created_at timestamp with time zone not null default now(),                  -- ★
  constraint qz_profiles_pkey primary key (user_id),
  constraint qz_profiles_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade,
  constraint qz_profiles_display_name_check check (((char_length(btrim(display_name)) >= 1) and (char_length(btrim(display_name)) <= 30))),
  constraint qz_profiles_role_check check ((role = any (array['setter'::text, 'player'::text])))
);

create table public.qz_contests (
  id uuid not null default gen_random_uuid(),
  setter_id uuid not null,
  title text not null,
  starts_at timestamp with time zone not null,
  ends_at timestamp with time zone not null,
  created_at timestamp with time zone not null default now(),                  -- ★
  constraint qz_contests_pkey primary key (id),
  constraint qz_contests_setter_id_fkey foreign key (setter_id) references public.qz_profiles(user_id),
  constraint qz_contests_duration check ((((ends_at - starts_at) >= '00:06:00'::interval) and ((ends_at - starts_at) <= '24:00:00'::interval))),
  constraint qz_contests_title_check check (((char_length(btrim(title)) >= 1) and (char_length(btrim(title)) <= 100)))
);

-- ★ 대회 자료(응시자와 외부인이 볼 수 없게 대회 표와 나눔)
create table public.qz_contest_sources (
  contest_id uuid not null,
  source_text text not null default ''::text,
  updated_at timestamp with time zone not null default now(),
  constraint qz_contest_sources_pkey primary key (contest_id),
  constraint qz_contest_sources_contest_id_fkey foreign key (contest_id) references public.qz_contests(id) on delete cascade
);

create table public.qz_questions (
  id uuid not null default gen_random_uuid(),
  contest_id uuid not null,
  body text not null,
  choices text[] not null,
  correct_choice smallint not null,
  approved boolean not null default false,
  criterion text not null default ''::text,                                    -- ★ 판단 기준
  evidence text not null default ''::text,                                     -- ★ 근거 문장
  evidence_source text not null default ''::text,                              -- ★ 근거의 출처
  origin text not null default 'manual'::text,                                 -- ★ manual / ai
  created_at timestamp with time zone not null default now(),                  -- ★
  approved_at timestamp with time zone,                                        -- ★
  constraint qz_questions_pkey primary key (id),
  constraint qz_questions_contest_id_fkey foreign key (contest_id) references public.qz_contests(id) on delete cascade,
  constraint qz_questions_body_check check ((char_length(btrim(body)) >= 1)),
  constraint qz_questions_choices_check check (((array_ndims(choices) = 1) and (array_length(choices, 1) = 4) and (array_position(choices, null::text) is null))),
  constraint qz_questions_correct_choice_check check (((correct_choice >= 1) and (correct_choice <= 4))),
  constraint qz_questions_origin_check check ((origin = any (array['manual'::text, 'ai'::text])))
);

create table public.qz_attempts (
  id uuid not null default gen_random_uuid(),
  contest_id uuid not null,
  player_id uuid not null,
  started_at timestamp with time zone not null default now(),
  submitted_at timestamp with time zone,
  score integer,
  is_late boolean,                                                             -- ★ 지각 여부
  leave_count integer not null default 0,                                      -- ★ 화면을 벗어난 횟수
  question_order uuid[] not null default '{}'::uuid[],                         -- ★ 섞은 문항 순서
  choice_orders jsonb not null default '{}'::jsonb,                            -- ★ 문항별 선택지 순서
  constraint qz_attempts_pkey primary key (id),
  constraint qz_attempts_once unique (contest_id, player_id),
  constraint qz_attempts_contest_id_fkey foreign key (contest_id) references public.qz_contests(id) on delete cascade,
  constraint qz_attempts_player_id_fkey foreign key (player_id) references public.qz_profiles(user_id) on delete cascade,
  constraint qz_attempts_leave_count_check check ((leave_count >= 0)),
  constraint qz_attempts_score_check check ((score >= 0)),
  constraint qz_attempts_submitted_after check (((submitted_at is null) or (submitted_at >= started_at))),
  constraint qz_attempts_submitted_score check (((submitted_at is null) = (score is null)))
);

create table public.qz_responses (
  attempt_id uuid not null,
  question_id uuid not null,
  choice smallint not null,                                                    -- 섞기 전 번호
  updated_at timestamp with time zone not null default now(),                  -- ★
  constraint qz_responses_pkey primary key (attempt_id, question_id),
  constraint qz_responses_attempt_id_fkey foreign key (attempt_id) references public.qz_attempts(id) on delete cascade,
  constraint qz_responses_question_id_fkey foreign key (question_id) references public.qz_questions(id) on delete cascade,
  constraint qz_responses_choice_check check (((choice >= 1) and (choice <= 4)))
);

-- ★ AI 호출 기록(호출 한도와 보고서 근거)
create table public.qz_ai_logs (
  id uuid not null default gen_random_uuid(),
  contest_id uuid not null,
  setter_id uuid not null,
  model text,
  status text,
  http_status integer,
  duration_ms integer,
  draft_count integer,
  created_at timestamp with time zone not null default now(),
  constraint qz_ai_logs_pkey primary key (id),
  constraint qz_ai_logs_contest_id_fkey foreign key (contest_id) references public.qz_contests(id) on delete cascade,
  constraint qz_ai_logs_setter_id_fkey foreign key (setter_id) references public.qz_profiles(user_id) on delete cascade,
  constraint qz_ai_logs_draft_count_check check ((draft_count >= 0)),
  constraint qz_ai_logs_duration_ms_check check ((duration_ms >= 0)),
  constraint qz_ai_logs_status_check check ((status = any (array['ok'::text, 'timeout'::text, 'http_error'::text, 'empty'::text, 'bad_format'::text])))
);

-- ★ 이메일 가입 허용 목록(공고 4.2절 채점용 주소, API에 노출되지 않는 private 스키마)
create table private.qz_signup_allowlist (
  email text not null,
  constraint signup_allowlist_pkey primary key (email),
  constraint signup_allowlist_email_check check ((email = lower(email)))
);
insert into private.qz_signup_allowlist (email) values
  ('haewoong150+setter1@gmail.com'),
  ('haewoong150+setter2@gmail.com'),
  ('haewoong150+player1@gmail.com'),
  ('haewoong150+player2@gmail.com'),
  ('haewoong150+player3@gmail.com');

-- ════════════════════════════════════════════════════════════
-- 색인
-- ════════════════════════════════════════════════════════════
create index qz_ai_logs_contest_idx on public.qz_ai_logs using btree (contest_id);
create index qz_ai_logs_setter_idx on public.qz_ai_logs using btree (setter_id, created_at);
create index qz_attempts_player_idx on public.qz_attempts using btree (player_id);
create index qz_contests_setter_idx on public.qz_contests using btree (setter_id);
create unique index qz_profiles_display_name_key on public.qz_profiles using btree (lower(btrim(regexp_replace(display_name, '[[:space:]]+'::text, ' '::text, 'g'::text))));
create index qz_questions_contest_idx on public.qz_questions using btree (contest_id);
create index qz_responses_question_idx on public.qz_responses using btree (question_id);

-- ════════════════════════════════════════════════════════════
-- RLS와 표 권한: 쓰기 권한은 모두 회수하고 select만 다시 줌. 쓰기는 security definer 함수만 함
-- ════════════════════════════════════════════════════════════
alter table public.qz_ai_logs enable row level security;
alter table public.qz_attempts enable row level security;
alter table public.qz_contest_sources enable row level security;
alter table public.qz_contests enable row level security;
alter table public.qz_profiles enable row level security;
alter table public.qz_questions enable row level security;
alter table public.qz_responses enable row level security;

revoke all on table public.qz_profiles, public.qz_contests, public.qz_contest_sources, public.qz_questions,
                    public.qz_attempts, public.qz_responses, public.qz_ai_logs
  from public, anon, authenticated;
revoke all on table private.qz_signup_allowlist from public, anon, authenticated;
alter table private.qz_signup_allowlist enable row level security;   -- 0011

grant select on table public.qz_ai_logs to authenticated;
grant select on table public.qz_attempts to authenticated;
grant select on table public.qz_contest_sources to authenticated;
grant select on table public.qz_contests to anon;
grant select on table public.qz_contests to authenticated;
grant select on table public.qz_profiles to authenticated;
grant select on table public.qz_questions to authenticated;
grant select on table public.qz_responses to authenticated;
grant select on table private.qz_signup_allowlist to supabase_auth_admin;

-- 읽기 정책(select만). 응시자용 qz_questions 정책은 두지 않음
create policy qz_ai_logs_select_own on public.qz_ai_logs as permissive for select to authenticated
  using ((setter_id = ( select auth.uid() as uid)));
create policy qz_attempts_select_own on public.qz_attempts as permissive for select to authenticated
  using ((player_id = ( select auth.uid() as uid)));
create policy qz_contest_sources_select_setter on public.qz_contest_sources as permissive for select to authenticated
  using ((exists ( select 1 from public.qz_contests c
                    where ((c.id = qz_contest_sources.contest_id) and (c.setter_id = ( select auth.uid() as uid))))));
create policy qz_contests_select on public.qz_contests as permissive for select to anon, authenticated
  using (true);
create policy qz_profiles_select_own on public.qz_profiles as permissive for select to authenticated
  using ((user_id = ( select auth.uid() as uid)));
create policy qz_questions_select_setter on public.qz_questions as permissive for select to authenticated
  using ((exists ( select 1 from public.qz_contests c
                    where ((c.id = qz_questions.contest_id) and (c.setter_id = ( select auth.uid() as uid))))));
create policy qz_signup_allowlist_select_auth_admin on private.qz_signup_allowlist as permissive for select to supabase_auth_admin
  using (true);   -- 0011: 가입 제한 훅만 읽음
create policy qz_responses_select_own on public.qz_responses as permissive for select to authenticated
  using ((exists ( select 1 from public.qz_attempts a
                    where ((a.id = qz_responses.attempt_id) and (a.player_id = ( select auth.uid() as uid))))));

-- ════════════════════════════════════════════════════════════
-- 도우미 함수(private, API로 부를 수 없음)
-- ════════════════════════════════════════════════════════════
create or replace function private.qz_norm(p text)
 returns text
 language sql
 immutable
 set search_path to ''
as $function$ select pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p, ''), '[[:space:]]+', ' ', 'g')) $function$;

create or replace function private.qz_perm(p_orders jsonb, p_question_id uuid)
 returns smallint[]
 language sql
 immutable
 set search_path to ''
as $function$
  select pg_catalog.array_agg(e::smallint order by o)
    from pg_catalog.jsonb_array_elements_text(p_orders -> p_question_id::text) with ordinality as t(e, o)
$function$;

create or replace function private.qz_require_setter()
 returns uuid
 language plpgsql
 stable
 set search_path to ''
as $function$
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
$function$;

create or replace function private.qz_check_contest_fields(p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone)
 returns void
 language plpgsql
 stable
 set search_path to ''
as $function$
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
$function$;

create or replace function private.qz_lock_own_contest_before_start(p_contest_id uuid)
 returns void
 language plpgsql
 set search_path to ''
as $function$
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
$function$;

create or replace function private.qz_own_question_contest(p_question_id uuid)
 returns uuid
 language plpgsql
 stable
 set search_path to ''
as $function$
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
$function$;

create or replace function private.qz_check_question_input(p_body text, p_choices text[], p_correct smallint)
 returns void
 language plpgsql
 immutable
 set search_path to ''
as $function$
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
$function$;

create or replace function private.qz_check_question_text(p_criterion text, p_evidence text, p_evidence_source text)
 returns void
 language plpgsql
 immutable
 set search_path to ''
as $function$
begin
  if pg_catalog.char_length(coalesce(p_criterion, '')) > 2000
     or pg_catalog.char_length(coalesce(p_evidence, '')) > 2000 then
    raise exception '막힘: 판단 기준과 근거 문장은 2000자 이하여야 함';
  end if;
  if pg_catalog.char_length(coalesce(p_evidence_source, '')) > 500 then
    raise exception '막힘: 근거의 출처는 500자 이하여야 함';
  end if;
end;
$function$;

-- 승인 검사 4가지(공고 2.5-3, PRD C2~C4). 문제가 없으면 null
create or replace function private.qz_approval_problem(p_body text, p_choices text[], p_criterion text, p_evidence text, p_evidence_source text, p_source text)
 returns text
 language plpgsql
 immutable
 set search_path to ''
as $function$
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
$function$;

revoke all on function private.qz_norm(text) from public, anon, authenticated;
revoke all on function private.qz_perm(jsonb, uuid) from public, anon, authenticated;
revoke all on function private.qz_require_setter() from public, anon, authenticated;
revoke all on function private.qz_check_contest_fields(text, timestamp with time zone, timestamp with time zone) from public, anon, authenticated;
revoke all on function private.qz_lock_own_contest_before_start(uuid) from public, anon, authenticated;
revoke all on function private.qz_own_question_contest(uuid) from public, anon, authenticated;
revoke all on function private.qz_check_question_input(text, text[], smallint) from public, anon, authenticated;
revoke all on function private.qz_check_question_text(text, text, text) from public, anon, authenticated;
revoke all on function private.qz_approval_problem(text, text[], text, text, text, text) from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════
-- 가입 제한 훅(Before User Created): 이메일은 허용 목록만, 깃허브는 허용
-- ════════════════════════════════════════════════════════════
create or replace function public.qz_before_user_created(event jsonb)
 returns jsonb
 language plpgsql
 stable
 set search_path to ''
as $function$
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
$function$;
revoke all on function public.qz_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.qz_before_user_created(jsonb) to supabase_auth_admin;

-- ════════════════════════════════════════════════════════════
-- 역할
-- ════════════════════════════════════════════════════════════
create or replace function public.qz_set_role(p_role text, p_display_name text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
  -- 실제 DB에는 아래 \u 범위가 글자(폭 없는 문자 U+200B~U+200F, U+2060, U+FEFF)로 저장되어 있음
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
$function$;

-- ════════════════════════════════════════════════════════════
-- 대회
-- ════════════════════════════════════════════════════════════
create or replace function public.qz_create_contest(p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

create or replace function public.qz_update_contest(p_id uuid, p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform private.qz_lock_own_contest_before_start(p_id);
  perform private.qz_check_contest_fields(p_title, p_starts_at, p_ends_at);
  update public.qz_contests
     set title = pg_catalog.btrim(p_title), starts_at = p_starts_at, ends_at = p_ends_at
   where id = p_id;
end;
$function$;

create or replace function public.qz_contest_info(p_contest_id uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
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
$function$;

-- ════════════════════════════════════════════════════════════
-- 자료와 문항
-- ════════════════════════════════════════════════════════════
create or replace function public.qz_save_source(p_contest_id uuid, p_text text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

create or replace function public.qz_save_question(p_contest_id uuid, p_body text, p_choices text[], p_correct smallint, p_criterion text, p_evidence text, p_evidence_source text, p_origin text default 'manual'::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

create or replace function public.qz_update_question(p_id uuid, p_body text, p_choices text[], p_correct smallint, p_criterion text, p_evidence text, p_evidence_source text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

create or replace function public.qz_delete_question(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_contest uuid := private.qz_own_question_contest(p_id);
begin
  perform private.qz_lock_own_contest_before_start(v_contest);
  delete from public.qz_questions where id = p_id and contest_id = v_contest;
end;
$function$;

create or replace function public.qz_approve_question(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

-- ════════════════════════════════════════════════════════════
-- 응시
-- ════════════════════════════════════════════════════════════
create or replace function public.qz_start_attempt(p_contest_id uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

create or replace function public.qz_get_attempt(p_attempt_id uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_a   public.qz_attempts%rowtype;
  v_qs  jsonb;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id and player_id = v_uid;
  if not found then
    raise exception '막힘: 자기 응시만 볼 수 있음';
  end if;

  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'question_id', q.id,
             'body', q.body,
             'choices', (select pg_catalog.jsonb_agg(q.choices[p] order by k)
                           from pg_catalog.unnest(private.qz_perm(v_a.choice_orders, q.id)) with ordinality as s(p, k)),
             'my_shown_pos', pg_catalog.array_position(private.qz_perm(v_a.choice_orders, q.id), r.choice)
           ) order by o.pos), '[]'::jsonb)
    into v_qs
    from pg_catalog.unnest(v_a.question_order) with ordinality as o(qid, pos)
    join public.qz_questions q on q.id = o.qid
    left join public.qz_responses r on r.attempt_id = v_a.id and r.question_id = q.id;

  return pg_catalog.jsonb_build_object(
    'id', v_a.id,
    'contest_id', v_a.contest_id,
    'started_at', v_a.started_at,
    'server_now', pg_catalog.now(),
    'submitted', v_a.submitted_at is not null,
    'leave_count', v_a.leave_count,
    'questions', v_qs
  );
end;
$function$;

create or replace function public.qz_save_answer(p_attempt_id uuid, p_question_id uuid, p_shown_pos smallint)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid  uuid := auth.uid();
  v_a    public.qz_attempts%rowtype;
  v_perm smallint[];
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id and player_id = v_uid for update;
  if not found then
    raise exception '막힘: 자기 응시만 답할 수 있음';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출한 답안은 고칠 수 없음';
  end if;
  if p_question_id is null or not (p_question_id = any (v_a.question_order)) then
    raise exception '막힘: 이 응시의 문항이 아님';
  end if;
  if p_shown_pos is null or p_shown_pos not between 1 and 4 then
    raise exception '막힘: 선택지 위치는 1~4여야 함';
  end if;
  v_perm := private.qz_perm(v_a.choice_orders, p_question_id);

  insert into public.qz_responses (attempt_id, question_id, choice, updated_at)
  values (p_attempt_id, p_question_id, v_perm[p_shown_pos], pg_catalog.now())
  on conflict (attempt_id, question_id) do update set choice = excluded.choice, updated_at = excluded.updated_at;
end;
$function$;

-- 지각 = now() - started_at > 300초(300초 이하는 제한 시간 안). 지각이면 0점
create or replace function public.qz_submit(p_attempt_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid   uuid := auth.uid();
  v_now   timestamptz := pg_catalog.now();
  v_a     public.qz_attempts%rowtype;
  v_late  boolean;
  v_score int;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id and player_id = v_uid for update;
  if not found then
    raise exception '막힘: 자기 응시만 제출할 수 있음';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출함';
  end if;

  v_late := v_now - v_a.started_at > interval '300 seconds';
  if v_late then
    v_score := 0;
  else
    select count(*) into v_score
      from public.qz_responses r
      join public.qz_questions q on q.id = r.question_id
     where r.attempt_id = v_a.id
       and r.question_id = any (v_a.question_order)
       and r.choice = q.correct_choice;
  end if;

  update public.qz_attempts
     set submitted_at = v_now, score = v_score, is_late = v_late
   where id = v_a.id and submitted_at is null;

  return pg_catalog.jsonb_build_object(
    'status', case when v_late then 'late' else 'submitted' end,
    'score', v_score,
    'elapsed_sec', pg_catalog.floor(extract(epoch from v_now - v_a.started_at))::int
  );
end;
$function$;

create or replace function public.qz_record_leave(p_attempt_id uuid)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid   uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  update public.qz_attempts
     set leave_count = leave_count + 1
   where id = p_attempt_id and player_id = v_uid and submitted_at is null
  returning leave_count into v_count;
  if v_count is null then
    raise exception '막힘: 진행 중인 자기 응시만 기록할 수 있음';
  end if;
  return v_count;
end;
$function$;

-- ════════════════════════════════════════════════════════════
-- 결과
-- ════════════════════════════════════════════════════════════
create or replace function public.qz_my_result(p_contest_id uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_uid      uuid := auth.uid();
  v_a        public.qz_attempts%rowtype;
  v_reveal   timestamptz;
  v_revealed boolean;
  v_rows     jsonb;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  select * into v_a from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid;
  if not found then
    raise exception '막힘: 이 대회에 응시하지 않음';
  end if;
  if v_a.submitted_at is null then
    raise exception '막힘: 아직 제출하지 않음';
  end if;
  select ends_at + interval '5 minutes' into v_reveal from public.qz_contests where id = p_contest_id;
  v_revealed := pg_catalog.now() >= v_reveal;

  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'position', o.pos,
             'body', q.body,
             'my_choice_text', case when r.choice is null then null else q.choices[r.choice] end,
             'correct_choice_text', case when v_revealed then q.choices[q.correct_choice] else null end
           ) order by o.pos), '[]'::jsonb)
    into v_rows
    from pg_catalog.unnest(v_a.question_order) with ordinality as o(qid, pos)
    join public.qz_questions q on q.id = o.qid
    left join public.qz_responses r on r.attempt_id = v_a.id and r.question_id = q.id;

  return pg_catalog.jsonb_build_object(
    'score', v_a.score,
    'elapsed_sec', pg_catalog.floor(extract(epoch from v_a.submitted_at - v_a.started_at))::int,
    'is_late', v_a.is_late,
    'revealed', v_revealed,
    'reveal_at', v_reveal,
    'rows', v_rows
  );
end;
$function$;

-- 걸린 시간을 내림한 정수 초로 먼저 구한 뒤 rank()(같은 점수·같은 초는 같은 순위)
create or replace function public.qz_leaderboard(p_contest_id uuid)
 returns table(rank integer, display_name text, score integer, elapsed_sec integer)
 language sql
 stable security definer
 set search_path to ''
as $function$
  with t as (
    select p.display_name,
           a.score,
           pg_catalog.floor(extract(epoch from a.submitted_at - a.started_at))::int as elapsed_sec
      from public.qz_attempts a
      join public.qz_profiles p on p.user_id = a.player_id
     where a.contest_id = p_contest_id
       and a.submitted_at is not null
       and a.is_late is false
  )
  select (rank() over (order by t.score desc, t.elapsed_sec asc))::int as rank,
         t.display_name, t.score, t.elapsed_sec
    from t
   order by 1, t.display_name
$function$;

create or replace function public.qz_attempt_list(p_contest_id uuid)
 returns table(display_name text, status text, score integer, leave_count integer)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if not exists (select 1 from public.qz_contests where id = p_contest_id and setter_id = v_uid) then
    raise exception '막힘: 그 대회의 출제자만 응시 목록을 볼 수 있음';
  end if;
  return query
    select p.display_name,
           case when a.submitted_at is null then 'in_progress'
                when a.is_late then 'late'
                else 'submitted' end,
           a.score,
           a.leave_count
      from public.qz_attempts a
      join public.qz_profiles p on p.user_id = a.player_id
     where a.contest_id = p_contest_id
     order by a.started_at;
end;
$function$;

-- ════════════════════════════════════════════════════════════
-- AI 호출 기록과 한도
-- ════════════════════════════════════════════════════════════
create or replace function public.qz_ai_begin(p_contest_id uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

create or replace function public.qz_ai_finish(p_log_id uuid, p_model text, p_status text, p_http_status integer, p_duration_ms integer, p_draft_count integer)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

-- ════════════════════════════════════════════════════════════
-- 함수 실행 권한: 모두 회수한 뒤 필요한 역할에만 줌
-- ════════════════════════════════════════════════════════════
revoke all on function public.qz_set_role(text, text) from public, anon, authenticated;
revoke all on function public.qz_create_contest(text, timestamp with time zone, timestamp with time zone) from public, anon, authenticated;
revoke all on function public.qz_update_contest(uuid, text, timestamp with time zone, timestamp with time zone) from public, anon, authenticated;
revoke all on function public.qz_contest_info(uuid) from public, anon, authenticated;
revoke all on function public.qz_save_source(uuid, text) from public, anon, authenticated;
revoke all on function public.qz_save_question(uuid, text, text[], smallint, text, text, text, text) from public, anon, authenticated;
revoke all on function public.qz_update_question(uuid, text, text[], smallint, text, text, text) from public, anon, authenticated;
revoke all on function public.qz_delete_question(uuid) from public, anon, authenticated;
revoke all on function public.qz_approve_question(uuid) from public, anon, authenticated;
revoke all on function public.qz_start_attempt(uuid) from public, anon, authenticated;
revoke all on function public.qz_get_attempt(uuid) from public, anon, authenticated;
revoke all on function public.qz_save_answer(uuid, uuid, smallint) from public, anon, authenticated;
revoke all on function public.qz_submit(uuid) from public, anon, authenticated;
revoke all on function public.qz_record_leave(uuid) from public, anon, authenticated;
revoke all on function public.qz_my_result(uuid) from public, anon, authenticated;
revoke all on function public.qz_leaderboard(uuid) from public, anon, authenticated;
revoke all on function public.qz_attempt_list(uuid) from public, anon, authenticated;
revoke all on function public.qz_ai_begin(uuid) from public, anon, authenticated;
revoke all on function public.qz_ai_finish(uuid, text, text, integer, integer, integer) from public, anon, authenticated;

grant execute on function public.qz_contest_info(uuid) to anon, authenticated;
grant execute on function public.qz_leaderboard(uuid) to anon, authenticated;
grant execute on function public.qz_set_role(text, text) to authenticated;
grant execute on function public.qz_create_contest(text, timestamp with time zone, timestamp with time zone) to authenticated;
grant execute on function public.qz_update_contest(uuid, text, timestamp with time zone, timestamp with time zone) to authenticated;
grant execute on function public.qz_save_source(uuid, text) to authenticated;
grant execute on function public.qz_save_question(uuid, text, text[], smallint, text, text, text, text) to authenticated;
grant execute on function public.qz_update_question(uuid, text, text[], smallint, text, text, text) to authenticated;
grant execute on function public.qz_delete_question(uuid) to authenticated;
grant execute on function public.qz_approve_question(uuid) to authenticated;
grant execute on function public.qz_start_attempt(uuid) to authenticated;
grant execute on function public.qz_get_attempt(uuid) to authenticated;
grant execute on function public.qz_save_answer(uuid, uuid, smallint) to authenticated;
grant execute on function public.qz_submit(uuid) to authenticated;
grant execute on function public.qz_record_leave(uuid) to authenticated;
grant execute on function public.qz_my_result(uuid) to authenticated;
grant execute on function public.qz_attempt_list(uuid) to authenticated;
grant execute on function public.qz_ai_begin(uuid) to authenticated;
grant execute on function public.qz_ai_finish(uuid, text, text, integer, integer, integer) to authenticated;
