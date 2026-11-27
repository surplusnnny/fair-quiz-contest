-- 생성: 2026-11-27 14:02 KST
-- 0002: 이메일 가입 제한(DESIGN 3.1절 Q1, 1안 = Supabase Auth의 Before User Created 훅)
-- 이메일 가입은 채점용 5개 주소(공고 4.2절 표, 공개된 값)만 허용함. 깃허브 가입은 열어 둠. 그 밖의 가입(익명, 전화 등)은 막음
-- 훅을 켜는 것은 대시보드(Authentication → Hooks → Before User Created → Postgres → public.qz_before_user_created)에서 함

create table private.signup_allowlist (
  email text primary key check (email = lower(email))
);
insert into private.signup_allowlist (email) values
  ('haewoong150+setter1@gmail.com'),
  ('haewoong150+setter2@gmail.com'),
  ('haewoong150+player1@gmail.com'),
  ('haewoong150+player2@gmail.com'),
  ('haewoong150+player3@gmail.com');
revoke all on table private.signup_allowlist from public, anon, authenticated;

create function public.qz_before_user_created(event jsonb) returns jsonb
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
     and exists (select 1 from private.signup_allowlist a where a.email = v_email) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', '막힘: 허용된 이메일만 가입할 수 있음'));
end;
$$;

-- 훅 함수는 Auth(supabase_auth_admin)만 부름. API(anon, authenticated)로는 부를 수 없음
revoke execute on function public.qz_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.qz_before_user_created(jsonb) to supabase_auth_admin;
grant usage on schema private to supabase_auth_admin;
grant select on table private.signup_allowlist to supabase_auth_admin;
