// 생성: 2026-11-27 16:39 KST
// 내 답안(공고 2.6.7, DESIGN 7.4.1): my-answers 안에 my-score와 my-answer-row(my-choice, 공개 뒤에만 correct-choice)
// 공개 전 안내는 행 밖에 두고, 행 안에는 맞았는지 알 수 있는 낱말을 두지 않음
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createServerSupabase, getClaims } from '@/lib/supabase/server';
import { formatKst } from '@/lib/time';
import { toBlocked } from '@/lib/result';

type MyResult = {
  score: number;
  elapsed_sec: number;
  is_late: boolean;
  revealed: boolean;
  reveal_at: string;
  rows: { position: number; body: string; my_choice_text: string | null; correct_choice_text: string | null }[];
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MyAnswersPage({ params }: PageProps<'/contests/[id]/my'>) {
  const { id } = await params;
  const sb = await createServerSupabase();
  if (!(await getClaims(sb))) redirect('/login');
  if (!UUID_RE.test(id)) return <p className="text-zinc-600">대회를 찾을 수 없습니다.</p>;

  const { data, error } = await sb.rpc('qz_my_result', { p_contest_id: id });
  if (error || !data) {
    return (
      <p className="text-zinc-600">
        {toBlocked(error)}{' '}
        <Link href={`/contests/${id}`} className="underline">
          대회 화면으로
        </Link>
      </p>
    );
  }
  const r = data as MyResult;

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">내 답안</h1>
      <div data-testid="my-answers" className="space-y-3">
        <p>
          점수 <span data-testid="my-score">{r.score}</span>점 · 걸린 시간 {r.elapsed_sec}초
          {r.is_late && ' · 지각 제출(0점)'}
        </p>
        <ol className="space-y-2">
          {r.rows.map((row) => (
            <li key={row.position} data-testid="my-answer-row" className="rounded border border-zinc-200 p-3 text-sm">
              <p className="font-medium whitespace-pre-wrap">
                {row.position}. {row.body}
              </p>
              <p>
                내 선택: <span data-testid="my-choice">{row.my_choice_text ?? '(고르지 않음)'}</span>
              </p>
              {r.revealed && row.correct_choice_text !== null && (
                <p>
                  정답: <span data-testid="correct-choice">{row.correct_choice_text}</span>
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
      {!r.revealed && (
        <p className="text-sm text-zinc-600">문항별 정답은 {formatKst(r.reveal_at)}(한국 시각)에 공개됩니다.</p>
      )}
      <Link href={`/contests/${id}`} className="text-sm underline">
        대회 화면으로
      </Link>
    </section>
  );
}
