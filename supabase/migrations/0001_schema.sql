-- 생성: 2026-11-27 13:50 KST
-- 0001: 표 7개, 제약, RLS, 테이블 권한, private 스키마와 qz_norm (DESIGN 4.1, 5.1, 5.2절)
-- 쓰기는 모두 막고(anon, authenticated에 insert/update/delete 없음), 5.2절의 select만 다시 줌

-- ── private 스키마(API에 노출하지 않음) ──
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ── 표 ──
create table public.qz_profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30),
  role         text not null check (role in ('setter', 'player')),
  created_at   timestamptz not null default now()
);

create table public.qz_contests (
  id         uuid primary key default gen_random_uuid(),
  setter_id  uuid not null references public.qz_profiles(user_id),
  title      text not null check (char_length(btrim(title)) between 1 and 100),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  constraint qz_contests_duration check (ends_at - starts_at between interval '6 minutes' and interval '24 hours')
);
create index qz_contests_setter_idx on public.qz_contests (setter_id);

create table public.qz_contest_sources (
  contest_id  uuid primary key references public.qz_contests(id) on delete cascade,
  source_text text not null default '',
  updated_at  timestamptz not null default now()
);

create table public.qz_questions (
  id              uuid primary key default gen_random_uuid(),
  contest_id      uuid not null references public.qz_contests(id) on delete cascade,
  body            text not null check (char_length(btrim(body)) >= 1),
  choices         text[] not null check (array_ndims(choices) = 1 and array_length(choices, 1) = 4
                                         and array_position(choices, null) is null),
  correct_choice  smallint not null check (correct_choice between 1 and 4),
  approved        boolean not null default false,
  criterion       text not null default '',
  evidence        text not null default '',
  evidence_source text not null default '',
  origin          text not null default 'manual' check (origin in ('manual', 'ai')),
  created_at      timestamptz not null default now(),
  approved_at     timestamptz
);
create index qz_questions_contest_idx on public.qz_questions (contest_id);

create table public.qz_attempts (
  id             uuid primary key default gen_random_uuid(),
  contest_id     uuid not null references public.qz_contests(id) on delete cascade,
  player_id      uuid not null references public.qz_profiles(user_id) on delete cascade,
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  score          int check (score >= 0),
  is_late        boolean,
  leave_count    int not null default 0 check (leave_count >= 0),
  question_order uuid[] not null default '{}',
  choice_orders  jsonb not null default '{}'::jsonb,
  constraint qz_attempts_once unique (contest_id, player_id),
  constraint qz_attempts_submitted_score check ((submitted_at is null) = (score is null)),
  constraint qz_attempts_submitted_after check (submitted_at is null or submitted_at >= started_at)
);
create index qz_attempts_player_idx on public.qz_attempts (player_id);

create table public.qz_responses (
  attempt_id  uuid not null references public.qz_attempts(id) on delete cascade,
  question_id uuid not null references public.qz_questions(id) on delete cascade,
  choice      smallint not null check (choice between 1 and 4),
  updated_at  timestamptz not null default now(),
  primary key (attempt_id, question_id)
);
create index qz_responses_question_idx on public.qz_responses (question_id);

create table public.qz_ai_logs (
  id          uuid primary key default gen_random_uuid(),
  contest_id  uuid not null references public.qz_contests(id) on delete cascade,
  setter_id   uuid not null references public.qz_profiles(user_id) on delete cascade,
  model       text,
  status      text check (status in ('ok', 'timeout', 'http_error', 'empty', 'bad_format')),
  http_status int,
  duration_ms int check (duration_ms >= 0),
  draft_count int check (draft_count >= 0),
  created_at  timestamptz not null default now()
);
create index qz_ai_logs_setter_idx on public.qz_ai_logs (setter_id, created_at);
create index qz_ai_logs_contest_idx on public.qz_ai_logs (contest_id);

-- ── RLS 켜기와 권한 회수 ──
alter table public.qz_profiles        enable row level security;
alter table public.qz_contests        enable row level security;
alter table public.qz_contest_sources enable row level security;
alter table public.qz_questions       enable row level security;
alter table public.qz_attempts        enable row level security;
alter table public.qz_responses       enable row level security;
alter table public.qz_ai_logs         enable row level security;

revoke all on table public.qz_profiles, public.qz_contests, public.qz_contest_sources, public.qz_questions,
                    public.qz_attempts, public.qz_responses, public.qz_ai_logs
  from public, anon, authenticated;

-- ── 읽기 권한과 정책(5.2절). 쓰기 정책은 두지 않음 ──
grant select on table public.qz_contests to anon, authenticated;
create policy qz_contests_select on public.qz_contests
  for select to anon, authenticated using (true);

grant select on table public.qz_profiles to authenticated;
create policy qz_profiles_select_own on public.qz_profiles
  for select to authenticated using (user_id = (select auth.uid()));

grant select on table public.qz_contest_sources to authenticated;
create policy qz_contest_sources_select_setter on public.qz_contest_sources
  for select to authenticated using (
    exists (select 1 from public.qz_contests c
            where c.id = qz_contest_sources.contest_id and c.setter_id = (select auth.uid())));

-- 응시자용 정책은 절대 두지 않음(정답·근거가 REST로 읽히지 않게. 5.2절)
grant select on table public.qz_questions to authenticated;
create policy qz_questions_select_setter on public.qz_questions
  for select to authenticated using (
    exists (select 1 from public.qz_contests c
            where c.id = qz_questions.contest_id and c.setter_id = (select auth.uid())));

grant select on table public.qz_attempts to authenticated;
create policy qz_attempts_select_own on public.qz_attempts
  for select to authenticated using (player_id = (select auth.uid()));

grant select on table public.qz_responses to authenticated;
create policy qz_responses_select_own on public.qz_responses
  for select to authenticated using (
    exists (select 1 from public.qz_attempts a
            where a.id = qz_responses.attempt_id and a.player_id = (select auth.uid())));

grant select on table public.qz_ai_logs to authenticated;
create policy qz_ai_logs_select_own on public.qz_ai_logs
  for select to authenticated using (setter_id = (select auth.uid()));

-- ── 도우미: 앞뒤 공백 제거, 연속 공백을 공백 1개로(승인 검사 C2~C4에서 씀) ──
create function private.qz_norm(p text) returns text
  language sql immutable
  set search_path = ''
as $$ select pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p, ''), '[[:space:]]+', ' ', 'g')) $$;
revoke execute on function private.qz_norm(text) from public, anon, authenticated;
