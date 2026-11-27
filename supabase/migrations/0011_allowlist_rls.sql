-- 생성: 2026-11-27 20:08 KST
-- 0011: private.qz_signup_allowlist에도 RLS를 켬(CLAUDE.md 1장 「모든 qz_ 테이블에 RLS를 켬」, 최종 검토 Minor 1)
-- 이 표를 읽는 것은 가입 제한 훅(public.qz_before_user_created, supabase_auth_admin 권한으로 실행)뿐이므로,
-- supabase_auth_admin에게만 읽기 정책을 둠. anon·authenticated는 권한도 정책도 없음

alter table private.qz_signup_allowlist enable row level security;

create policy qz_signup_allowlist_select_auth_admin on private.qz_signup_allowlist
  for select to supabase_auth_admin using (true);
