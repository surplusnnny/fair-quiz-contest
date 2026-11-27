-- 생성: 2026-11-27 15:50 KST
-- 0006: 응시 시작, 이어 풀기, 답 저장, 제출(R2, R6, R8~R14, C5, C6, C8, DESIGN 6장)

-- 도우미: 응시 행의 선택지 순서(보이는 위치 → 섞기 전 번호)
create function private.qz_perm(p_orders jsonb, p_question_id uuid)
  returns smallint[]
  language sql immutable
  set search_path = ''
as $$
  select pg_catalog.array_agg(e::smallint order by o)
    from pg_catalog.jsonb_array_elements_text(p_orders -> p_question_id::text) with ordinality as t(e, o)
$$;
revoke execute on function private.qz_perm(jsonb, uuid) from public, anon, authenticated;

-- 응시 시작: 응시자만, 출제자 본인 불가, starts_at <= now() < ends_at, 승인 문항 5~20개, 한 번만
create function public.qz_start_attempt(p_contest_id uuid)
  returns uuid
  language plpgsql security definer
  set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_now    timestamptz := pg_catalog.now();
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
  select * into v_c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없음';
  end if;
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

  -- 문항 순서와 문항별 선택지 순서를 섞음(R14)
  select pg_catalog.array_agg(id order by pg_catalog.random()) into v_order
    from public.qz_questions where contest_id = p_contest_id and approved;
  select pg_catalog.jsonb_object_agg(
           q::text,
           (select pg_catalog.jsonb_agg(n order by pg_catalog.random()) from pg_catalog.generate_series(1, 4) n))
    into v_orders
    from pg_catalog.unnest(v_order) q;

  -- 동시에 두 번 불러도 (contest_id, player_id) 유일 제약 때문에 하나만 들어감(R8)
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
revoke execute on function public.qz_start_attempt(uuid) from public, anon, authenticated;
grant execute on function public.qz_start_attempt(uuid) to authenticated;

-- 응시 불러오기: 자기 응시만. 섞은 순서의 본문과 선택지, 저장한 답(보이는 위치). 정답·근거는 넣지 않음
create function public.qz_get_attempt(p_attempt_id uuid)
  returns jsonb
  language plpgsql stable security definer
  set search_path = ''
as $$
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
$$;
revoke execute on function public.qz_get_attempt(uuid) from public, anon, authenticated;
grant execute on function public.qz_get_attempt(uuid) to authenticated;

-- 답 저장: 자기 응시, 미제출일 때만. 보이는 위치를 섞기 전 번호로 바꿔 저장(R10, R14)
create function public.qz_save_answer(p_attempt_id uuid, p_question_id uuid, p_shown_pos smallint)
  returns void
  language plpgsql security definer
  set search_path = ''
as $$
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
$$;
revoke execute on function public.qz_save_answer(uuid, uuid, smallint) from public, anon, authenticated;
grant execute on function public.qz_save_answer(uuid, uuid, smallint) to authenticated;

-- 제출: 자기 응시, 한 번만. 지각 = now() - started_at > 300초(C5: 300초 이하는 제한 시간 안). 지각이면 0점(R11~R13)
create function public.qz_submit(p_attempt_id uuid)
  returns jsonb
  language plpgsql security definer
  set search_path = ''
as $$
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
$$;
revoke execute on function public.qz_submit(uuid) from public, anon, authenticated;
grant execute on function public.qz_submit(uuid) to authenticated;
