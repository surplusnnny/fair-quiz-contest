// 생성: 2026-11-27 16:39 KST
// 순위표(공고 2.6.8): 누구나 봄. 순위, 이름, 점수, 걸린 시간(숫자만). 이메일은 없음
import Link from 'next/link';
import { createServerSupabase } from '@/lib/supabase/server';
import type { ContestInfo } from '@/lib/contest';

type Row = { rank: number; display_name: string; score: number; elapsed_sec: number };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LeaderboardPage({ params }: PageProps<'/contests/[id]/leaderboard'>) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return <p className="text-zinc-600">대회를 찾을 수 없습니다.</p>;
  const sb = await createServerSupabase();
  const [{ data: info }, { data: rows }] = await Promise.all([
    sb.rpc('qz_contest_info', { p_contest_id: id }),
    sb.rpc('qz_leaderboard', { p_contest_id: id }),
  ]);
  if (!info) return <p className="text-zinc-600">대회를 찾을 수 없습니다.</p>;
  const list = (rows as Row[] | null) ?? [];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">{(info as ContestInfo).title} 순위표</h1>
      <p className="text-sm text-zinc-600">제한 시간 안에 제출한 응시만 보입니다. 걸린 시간의 단위는 초입니다.</p>
      {list.length === 0 ? (
        <p className="text-zinc-600">아직 순위가 없습니다.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-300 text-zinc-500">
            <tr>
              <th className="py-1">순위</th>
              <th>이름</th>
              <th>점수</th>
              <th>걸린 시간(초)</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={i} data-testid="leaderboard-row" className="border-b border-zinc-100">
                <td data-testid="rank" className="py-1">
                  {r.rank}
                </td>
                <td data-testid="name">{r.display_name}</td>
                <td data-testid="score">{r.score}</td>
                <td data-testid="elapsed">{r.elapsed_sec}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Link href={`/contests/${id}`} className="text-sm underline">
        대회 화면으로
      </Link>
    </section>
  );
}
