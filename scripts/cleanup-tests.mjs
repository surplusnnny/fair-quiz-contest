// 생성: 2026-11-27 18:20 KST
// 시험이 남긴 대회를 지움(제목이 「[시험]」 또는 「[거절 확인]」으로 시작하는 것). 로컬에서만, secret 키로 실행함.
// 기본은 개수만 보여 줌. 실제로 지우려면: node scripts/cleanup-tests.mjs --yes
// 대회를 지우면 그 대회의 자료, 문항, 응시, 답안, AI 기록이 함께 지워짐(on delete cascade)
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data, error } = await admin
  .from('qz_contests')
  .select('id, title')
  .or('title.like.[시험]*,title.like.[거절 확인]*');
if (error) throw new Error(error.message);
console.log(`시험 대회 ${data.length}개`);
if (!process.argv.includes('--yes')) {
  console.log('지우려면 --yes를 붙여 다시 실행하세요.');
} else {
  const ids = data.map((c) => c.id);
  for (let i = 0; i < ids.length; i += 100) {
    const r = await admin.from('qz_contests').delete().in('id', ids.slice(i, i + 100));
    if (r.error) throw new Error(r.error.message);
  }
  console.log(`${ids.length}개를 지웠습니다.`);
}
