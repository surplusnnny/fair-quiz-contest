// 생성: 2026-11-27 14:13 KST
// 깃허브 OAuth 콜백: 세션을 교환한 뒤 언제나 같은 출처의 첫 화면으로 보냄
// next 인자와 x-forwarded-host 헤더는 쓰지 않음(열린 리디렉션 방지, DESIGN 3.1)
import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  if (code) {
    const sb = await createServerSupabase();
    await sb.auth.exchangeCodeForSession(code);
  }
  return NextResponse.redirect(new URL('/', url.origin));
}
