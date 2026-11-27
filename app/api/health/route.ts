// 생성: 2026-11-27 17:36 KST
// GET /api/health: publishable 키로 qz_contests를 1건 읽고 ok를 돌려줌. Vercel Cron이 하루 1번 부름(DB 일시정지 막기)
import { createClient } from '@supabase/supabase-js';
import { checkHealth } from '@/lib/health';

export const dynamic = 'force-dynamic';

export async function GET() {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const r = await checkHealth(client);
  return new Response(r.body, {
    status: r.status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
