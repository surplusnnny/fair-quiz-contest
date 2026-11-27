// 생성: 2026-11-27 14:16 KST
// 서버 쪽 Supabase 클라이언트(publishable 키 + 로그인 쿠키). secret 키는 앱에서 쓰지 않음(DESIGN A2)
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';

export type Profile = { user_id: string; display_name: string; role: 'setter' | 'player' };

export async function createServerSupabase(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll(list) {
          // Server Component에서는 쿠키를 쓸 수 없음. 세션 갱신은 proxy.ts가 함
          try {
            for (const { name, value, options } of list) store.set(name, value, options);
          } catch {}
        },
      },
    },
  );
}

/** 검증한 JWT의 사용자 id와 user_metadata. getSession()을 믿지 않음(DESIGN 3.1) */
export async function getClaims(sb?: SupabaseClient) {
  const client = sb ?? (await createServerSupabase());
  const { data } = await client.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return {
    userId: claims.sub as string,
    userName: (claims.user_metadata as { user_name?: unknown } | undefined)?.user_name,
  };
}

/** 로그인한 사용자의 프로필. 로그인하지 않았거나 역할을 아직 정하지 않았으면 null */
export async function getProfile(): Promise<Profile | null> {
  const sb = await createServerSupabase();
  const c = await getClaims(sb);
  if (!c) return null;
  const { data } = await sb
    .from('qz_profiles')
    .select('user_id, display_name, role')
    .eq('user_id', c.userId)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}
