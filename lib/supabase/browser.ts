// 생성: 2026-11-27 14:13 KST
// 브라우저 쪽 Supabase 클라이언트. 깃허브 OAuth 시작에만 씀(DESIGN 2장)
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

export function createBrowserSupabase(): SupabaseClient {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
