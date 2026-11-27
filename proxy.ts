// 생성: 2026-11-27 14:16 KST
// 요청마다 세션을 갱신하고(getClaims), 역할을 정하지 않은 로그인 사용자를 /onboarding으로 보냄(DESIGN 3.2)
// 화면을 막는 것은 편의일 뿐이고, 실제 거절은 DB 함수와 RLS가 함
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// 역할이 없어도 볼 수 있는 화면
function isPublic(path: string): boolean {
  return (
    path === '/' ||
    path === '/login' ||
    path === '/onboarding' ||
    path.startsWith('/auth/') ||
    path === '/api/health' ||
    /^\/contests\/[^/]+\/leaderboard\/?$/.test(path)
  );
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
          for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const path = request.nextUrl.pathname;

  if (userId && !isPublic(path)) {
    const { data: profile } = await supabase
      .from('qz_profiles')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (!profile) {
      const to = NextResponse.redirect(new URL('/onboarding', request.url));
      for (const c of response.cookies.getAll()) to.cookies.set(c);
      response.headers.forEach((v, k) => {
        if (k !== 'set-cookie') to.headers.set(k, v);
      });
      return to;
    }
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
