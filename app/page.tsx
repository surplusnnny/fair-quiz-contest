// 생성: 2026-11-27 13:02 KST
// 첫 화면: 대회 목록(contest-link, 글자는 대회 제목), 출제자에게 contest-new(공고 2.6.1, DESIGN 7.1)
import Link from 'next/link';
import { createServerSupabase, getProfile } from '@/lib/supabase/server';
import { formatKst } from '@/lib/time';

export default async function Home() {
  const sb = await createServerSupabase();
  const [profile, { data: contests }] = await Promise.all([
    getProfile(),
    // 만든 순서(새것 먼저)로 보임: 먼 미래에 시작하는 대회가 많아도 새로 연 대회가 밀려나지 않음
    sb.from('qz_contests').select('id, title, starts_at, ends_at').order('created_at', { ascending: false }).limit(200),
  ]);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">대회 목록</h1>
        {profile?.role === 'setter' && (
          <Link data-testid="contest-new" href="/contests/new" className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white">
            대회 열기
          </Link>
        )}
      </div>
      {!contests?.length ? (
        <p className="text-zinc-600">아직 열린 대회가 없습니다.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
          {contests.map((c) => (
            <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <Link data-testid="contest-link" href={`/contests/${c.id}`} className="font-medium underline">
                {c.title}
              </Link>
              <span className="text-sm text-zinc-500">
                {formatKst(c.starts_at)} ~ {formatKst(c.ends_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
