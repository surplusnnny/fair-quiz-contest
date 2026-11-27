// 생성: 2026-11-27 16:39 KST
// 응시 목록(공고 2.6.1, 2.2-8): 그 대회 출제자만. 응시마다 이름, 상태, 점수, 화면을 벗어난 횟수(leave-count)
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createServerSupabase, getClaims } from '@/lib/supabase/server';
import { toBlocked } from '@/lib/result';

type Row = { display_name: string; status: 'in_progress' | 'submitted' | 'late'; score: number | null; leave_count: number };
const STATUS: Record<Row['status'], string> = { in_progress: '응시 중', submitted: '제출', late: '지각 제출' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AttemptsPage({ params }: PageProps<'/contests/[id]/attempts'>) {
  const { id } = await params;
  const sb = await createServerSupabase();
  if (!(await getClaims(sb))) redirect('/login');
  if (!UUID_RE.test(id)) return <p className="text-zinc-600">대회를 찾을 수 없습니다.</p>;

  const { data, error } = await sb.rpc('qz_attempt_list', { p_contest_id: id });
  if (error) return <p className="text-zinc-600">{toBlocked(error)}</p>;
  const rows = (data as Row[] | null) ?? [];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">응시 목록</h1>
      <p className="text-sm text-zinc-600">
        화면을 벗어난 횟수는 점수에 영향을 주지 않습니다. 많은 응시자에게는 앱 밖에서 상황을 확인할 수 있습니다.
      </p>
      {rows.length === 0 ? (
        <p className="text-zinc-600">아직 응시가 없습니다.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-300 text-zinc-500">
            <tr>
              <th className="py-1">이름</th>
              <th>상태</th>
              <th>점수</th>
              <th>화면을 벗어난 횟수</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-zinc-100">
                <td className="py-1">{r.display_name}</td>
                <td>{STATUS[r.status]}</td>
                <td>{r.score ?? '-'}</td>
                <td data-testid="leave-count">{r.leave_count}</td>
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
