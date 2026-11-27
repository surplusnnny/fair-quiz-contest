// 생성: 2026-11-27 14:13 KST
// 머리말: 로그인 상태, 표시 이름, 로그아웃(공고 2.6.2 logout)
import Link from 'next/link';
import { createServerSupabase, getClaims } from '@/lib/supabase/server';
import { logoutAction } from '@/app/login/actions';

const ROLE_LABEL = { setter: '출제자', player: '응시자' } as const;

export default async function Header() {
  const sb = await createServerSupabase();
  const c = await getClaims(sb);
  type HeaderProfile = { display_name: string; role: 'setter' | 'player' };
  let profile: HeaderProfile | null = null;
  if (c) {
    const { data } = await sb.from('qz_profiles').select('display_name, role').eq('user_id', c.userId).maybeSingle();
    profile = (data as HeaderProfile | null) ?? null;
  }

  return (
    <header className="border-b border-zinc-200 px-4 py-3">
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4">
        <Link href="/" className="font-bold">
          공정한 퀴즈 대회
        </Link>
        <div className="flex items-center gap-3 text-sm">
          {!c && (
            <Link href="/login" className="underline">
              로그인
            </Link>
          )}
          {c && !profile && (
            <Link href="/onboarding" className="underline">
              역할 정하기
            </Link>
          )}
          {profile && (
            <span>
              {profile.display_name}
              <span className="ml-1 text-zinc-500">({ROLE_LABEL[profile.role]})</span>
            </span>
          )}
          {c && (
            <form action={logoutAction}>
              <button data-testid="logout" type="submit" className="rounded border border-zinc-300 px-2 py-0.5">
                로그아웃
              </button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
