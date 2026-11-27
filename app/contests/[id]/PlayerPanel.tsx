// 생성: 2026-11-27 16:08 KST
'use client';
// 응시자 구역(DESIGN 7.2): 응시한 적 없으면 start-attempt, 진행 중이면 「이어 풀기」(표지 없음), 제출했으면 my-answers-link
// 응시를 시작할 수 없는 경우에도 단추는 보이고, 누르면 DB 함수가 거절한 이유를 「막힘: …」으로 보임
import Link from 'next/link';
import { useState, useTransition } from 'react';
import ResultBox from '@/components/ResultBox';
import { startAttempt } from './attempt/actions';

export default function PlayerPanel({
  contestId,
  myAttempt,
}: {
  contestId: string;
  myAttempt: { id: string; submitted: boolean } | null;
}) {
  const [message, setMessage] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <section className="space-y-3 border-t border-zinc-200 pt-4">
      <h2 className="text-lg font-bold">응시</h2>
      {!myAttempt && (
        <>
          <p className="text-sm text-zinc-600">
            응시는 한 번만 할 수 있고, 시작한 때부터 5분 안에 제출해야 합니다. 시작하면 다시 시작할 수 없습니다.
          </p>
          <button
            data-testid="start-attempt"
            type="button"
            disabled={pending}
            className="rounded bg-zinc-900 px-4 py-1.5 text-white disabled:opacity-50"
            onClick={() =>
              startTransition(async () => {
                setMessage(await startAttempt(contestId));
              })
            }
          >
            응시 시작
          </button>
        </>
      )}
      {myAttempt && !myAttempt.submitted && (
        <Link href={`/contests/${contestId}/attempt`} className="inline-block rounded border border-zinc-900 px-4 py-1.5">
          이어 풀기
        </Link>
      )}
      {myAttempt?.submitted && (
        <Link data-testid="my-answers-link" href={`/contests/${contestId}/my`} className="underline">
          내 답안 보기
        </Link>
      )}
      <ResultBox message={message} />
    </section>
  );
}
