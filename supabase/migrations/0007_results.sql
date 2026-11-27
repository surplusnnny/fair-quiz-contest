-- 생성: 2026-11-27 16:24 KST
-- 0007: 이탈 기록, 내 답안, 순위표, 응시 목록(R15~R19, C11, DESIGN 6장)

-- 이탈 기록: 자기 응시, 미제출일 때만 1 늘림. 늘린 뒤의 횟수를 돌려줌(R15)
create function public.qz_record_leave(p_attempt_id uuid)
  returns int
  language plpgsql security definer
  set search_path = ''
as $$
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
$$;
revoke execute on function public.qz_record_leave(uuid) from public, anon, authenticated;
grant execute on function public.qz_record_leave(uuid) to authenticated;

-- 내 답안: 자기 응시, 제출한 뒤에만. 정답은 공개 시각(종료 + 5분)이 지난 뒤에만 넣음(R16~R18)
create function public.qz_my_result(p_contest_id uuid)
  returns jsonb
  language plpgsql stable security definer
  set search_path = ''
as $$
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
$$;
revoke execute on function public.qz_my_result(uuid) from public, anon, authenticated;
grant execute on function public.qz_my_result(uuid) to authenticated;

-- 순위표: 누구나. 제한 시간 안에 제출한 응시만. 걸린 시간을 내림한 정수 초로 먼저 구한 뒤 rank()(R19, 공고 2.3-4)
create function public.qz_leaderboard(p_contest_id uuid)
  returns table (rank int, display_name text, score int, elapsed_sec int)
  language sql stable security definer
  set search_path = ''
as $$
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
$$;
revoke execute on function public.qz_leaderboard(uuid) from public, anon, authenticated;
grant execute on function public.qz_leaderboard(uuid) to anon, authenticated;

-- 응시 목록: 그 대회 출제자만. 응시마다 이름, 상태, 점수, 이탈 횟수(답안은 없음)(C11, R15)
create function public.qz_attempt_list(p_contest_id uuid)
  returns table (display_name text, status text, score int, leave_count int)
  language plpgsql stable security definer
  set search_path = ''
as $$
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
$$;
revoke execute on function public.qz_attempt_list(uuid) from public, anon, authenticated;
grant execute on function public.qz_attempt_list(uuid) to authenticated;
