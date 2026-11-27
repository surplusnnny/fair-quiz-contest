// 생성: 2026-11-27 15:28 KST
'use client';
// 출제자 구역(DESIGN 7.1.1): 자료, AI 초안, 문항 양식, 초안 목록(초안마다 승인 단추), 승인 목록, 응시 목록 링크
// 결과 안내(result)는 이 구역에 하나만 둠
import Link from 'next/link';
import { useState, useTransition } from 'react';
import ResultBox from '@/components/ResultBox';
import { useRouter } from 'next/navigation';
import { approveQuestion, deleteQuestion, saveQuestion, saveSource } from './questions/actions';

/** AI 초안은 시간이 오래 걸릴 수 있어 Route Handler(maxDuration 90초)로 부름 */
async function aiDraft(contestId: string, sourceText: string): Promise<string> {
  try {
    const res = await fetch('/api/ai-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contestId, sourceText }),
    });
    const json = (await res.json()) as { message?: string };
    return json.message ?? '실패: AI 초안을 만들지 못했습니다. 아래 칸에 문항을 직접 넣어 주세요.';
  } catch {
    return '실패: AI 초안을 만들지 못했습니다. 아래 칸에 문항을 직접 넣어 주세요.';
  }
}

export type SetterQuestion = {
  id: string;
  body: string;
  choices: string[];
  correct_choice: number;
  approved: boolean;
  criterion: string;
  evidence: string;
  evidence_source: string;
  origin: 'manual' | 'ai';
};

const input = 'mt-1 block w-full rounded border border-zinc-300 px-2 py-1';
const btn = 'rounded border border-zinc-900 px-3 py-1 text-sm disabled:opacity-50';

function QuestionView({ q }: { q: SetterQuestion }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium whitespace-pre-wrap">{q.body}</p>
      <ol className="list-decimal pl-5">
        {q.choices.map((c, i) => (
          <li key={i} className={i + 1 === q.correct_choice ? 'font-semibold' : ''}>
            {c}
            {i + 1 === q.correct_choice && <span className="ml-1 text-xs text-zinc-500">(정답)</span>}
          </li>
        ))}
      </ol>
      <p className="text-xs text-zinc-500">
        기준: {q.criterion || '-'} · 근거: {q.evidence || '-'} · 출처: {q.evidence_source || '-'}
        {q.origin === 'ai' && ' · AI 초안'}
      </p>
    </div>
  );
}

export default function SetterPanel({
  contestId,
  started,
  source,
  questions,
}: {
  contestId: string;
  started: boolean;
  source: string;
  questions: SetterQuestion[];
}) {
  const [message, setMessage] = useState<string>();
  const [sourceText, setSourceText] = useState(source);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const drafts = questions.filter((q) => !q.approved);
  const approved = questions.filter((q) => q.approved);

  const run = (fn: () => Promise<string>) =>
    startTransition(async () => {
      setMessage(await fn());
    });

  return (
    <section className="space-y-6 border-t border-zinc-200 pt-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">출제</h2>
        <Link href={`/contests/${contestId}/attempts`} className="text-sm underline">
          응시 목록
        </Link>
      </div>

      {started ? (
        <p className="text-zinc-600">대회가 시작되어 고칠 수 없음</p>
      ) : (
        <>
          <div className="space-y-2">
            <label className="block">
              <span className="text-sm">대회 자료(근거 문장은 이 자료에서 그대로 따와야 함)</span>
              <textarea
                data-testid="source-text"
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                rows={6}
                className={input}
              />
            </label>
            <div className="flex gap-2">
              <button
                data-testid="source-save"
                type="button"
                disabled={pending}
                className={btn}
                onClick={() => run(() => saveSource(contestId, sourceText))}
              >
                자료 저장
              </button>
              <button
                data-testid="ai-draft"
                type="button"
                disabled={pending}
                className={btn}
                onClick={() =>
                  run(async () => {
                    const m = await aiDraft(contestId, sourceText);
                    router.refresh(); // 새 초안 목록을 다시 그림
                    return m;
                  })
                }
              >
                {pending ? '처리 중…' : 'AI로 초안 만들기'}
              </button>
            </div>
          </div>

          {/* 결과 안내는 문항 양식 바로 위에 둠(「아래 칸에 직접 넣어 주세요」가 양식을 가리키게) */}
          <ResultBox message={message} />

          <form
            onSubmit={(e) => {
              // 막힘이면 넣은 값을 그대로 두고, 저장되었을 때만 칸을 비움
              e.preventDefault();
              const form = e.currentTarget;
              const fd = new FormData(form);
              run(async () => {
                const m = await saveQuestion(contestId, sourceText, fd);
                if (m.startsWith('저장됨')) form.reset();
                return m;
              });
            }}
            className="space-y-2 rounded border border-zinc-200 p-3"
          >
            <h3 className="font-semibold">문항 넣기(저장하면 초안이 됨)</h3>
            <label className="block">
              <span className="text-sm">본문</span>
              <textarea data-testid="question-body" name="body" rows={2} className={input} />
            </label>
            {[1, 2, 3, 4].map((i) => (
              <label key={i} className="block">
                <span className="text-sm">선택지 {i}</span>
                <input data-testid={`question-choice-${i}`} name={`choice${i}`} className={input} />
              </label>
            ))}
            <label className="block">
              <span className="text-sm">정답(선택지 번호 1~4)</span>
              <input data-testid="question-correct" name="correct" type="number" min={1} max={4} className={input} />
            </label>
            <label className="block">
              <span className="text-sm">판단 기준(최상급 표현이 있으면 필수: 무엇으로 잰 것인지, 언제 기준인지)</span>
              <input data-testid="question-criterion" name="criterion" className={input} />
            </label>
            <label className="block">
              <span className="text-sm">근거 문장(자료에서 그대로)</span>
              <textarea data-testid="question-evidence" name="evidence" rows={2} className={input} />
            </label>
            <label className="block">
              <span className="text-sm">근거의 출처(자료를 어디서 가져왔는지)</span>
              <input data-testid="question-evidence-source" name="evidence_source" className={input} />
            </label>
            <button
              data-testid="question-save"
              type="submit"
              disabled={pending}
              className="rounded bg-zinc-900 px-4 py-1.5 text-white disabled:opacity-50"
            >
              저장
            </button>
          </form>
        </>
      )}

      {started && <ResultBox message={message} />}

      <div className="space-y-2">
        <h3 className="font-semibold">초안 {drafts.length}개</h3>
        {drafts.map((q) => (
          <div key={q.id} data-qz="draft-item" className="space-y-2 rounded border border-zinc-200 p-3">
            <QuestionView q={q} />
            {!started && (
              <div className="flex gap-2">
                <button
                  data-testid="question-approve"
                  type="button"
                  disabled={pending}
                  className={btn}
                  onClick={() => run(() => approveQuestion(contestId, q.id))}
                >
                  승인
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className="text-sm text-zinc-500 underline"
                  onClick={() => run(() => deleteQuestion(contestId, q.id))}
                >
                  삭제
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="font-semibold">승인한 문항 {approved.length}개(응시 시작에는 5~20개가 필요함)</h3>
        {approved.map((q) => (
          <div key={q.id} data-qz="approved-item" className="rounded border border-zinc-300 bg-zinc-50 p-3">
            <QuestionView q={q} />
          </div>
        ))}
      </div>
    </section>
  );
}
