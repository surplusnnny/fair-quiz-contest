// 생성: 2026-11-27 16:08 KST
'use client';
// 응시 화면(DESIGN 7.3): 한 화면에 모든 문항, 고르면 바로 저장, 남은 시간은 서버 시각 기준, 5분 뒤에도 제출 단추 유지
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import ResultBox from '@/components/ResultBox';
import { recordLeave, saveAnswer, submitAttempt } from './actions';

export type AttemptData = {
  id: string;
  contest_id: string;
  started_at: string;
  server_now: string;
  submitted: boolean;
  leave_count: number;
  questions: { question_id: string; body: string; choices: string[]; my_shown_pos: number | null }[];
};

const LIMIT_MS = 300_000;

export default function AttemptClient({ data }: { data: AttemptData }) {
  const [answers, setAnswers] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(data.questions.map((q) => [q.question_id, q.my_shown_pos])),
  );
  const [submitted, setSubmitted] = useState(data.submitted);
  const [message, setMessage] = useState<string>();
  const [pending, startTransition] = useTransition();

  // 브라우저 시계와 서버 시계의 차이. 남은 시간은 서버 시각으로 계산함(브라우저 시계를 믿지 않음)
  const [offset] = useState(() => new Date(data.server_now).getTime() - Date.now());
  const deadline = new Date(data.started_at).getTime() + LIMIT_MS;
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(t);
  }, [offset]);
  // 이탈 기록(DESIGN 7.3): blur와 visibilitychange(hidden) 가운데 먼저 온 것만 세고,
  // focus나 visible로 돌아올 때까지 다시 세지 않음. 앱은 이탈을 막지 않고 기록만 함
  const [leaveCount, setLeaveCount] = useState(data.leave_count);
  const away = useRef(false);
  const submittedRef = useRef(submitted);
  useEffect(() => {
    submittedRef.current = submitted;
  }, [submitted]);
  // 새로 고침·다른 주소로 이동하는 중(beforeunload/pagehide 뒤)에 오는 hidden·blur는 이탈이 아님.
  // 뒤로 가기 캐시에서 되살아나면(pageshow) 다시 셈
  const unloading = useRef(false);
  useEffect(() => {
    const goAway = () => {
      if (away.current || submittedRef.current || unloading.current) return;
      away.current = true;
      recordLeave(data.id).then((n) => {
        if (n !== null) setLeaveCount(n);
      });
    };
    const back = () => {
      away.current = false;
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? goAway() : back());
    const onUnload = () => {
      unloading.current = true;
    };
    const onShow = () => {
      unloading.current = false;
      away.current = false;
    };
    window.addEventListener('blur', goAway);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('blur', goAway);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('pageshow', onShow);
    };
  }, [data.id]);

  const remain = Math.max(0, Math.ceil((deadline - now) / 1000));
  const over = deadline - now <= 0;

  // 고른 답은 서버에 저장된 뒤에만 「골라짐」(aria-pressed)으로 보임.
  // 저장 중에는 따로 표시해, 저장 전에 새로 고쳐 답을 잃는 일이 없게 함(Review Focus 3)
  const [saving, setSaving] = useState<Record<string, number>>({});
  const latest = useRef<Record<string, number>>({});

  function choose(questionId: string, pos: number) {
    if (submitted) return;
    latest.current[questionId] = pos;
    setSaving((s) => ({ ...s, [questionId]: pos }));
    startTransition(async () => {
      const err = await saveAnswer(data.id, questionId, pos);
      if (latest.current[questionId] !== pos) return; // 더 나중에 고른 답이 있음
      setSaving((s) => {
        const next = { ...s };
        delete next[questionId];
        return next;
      });
      if (err) setMessage(err);
      else setAnswers((a) => ({ ...a, [questionId]: pos }));
    });
  }

  function submit() {
    startTransition(async () => {
      const m = await submitAttempt(data.contest_id, data.id);
      setMessage(m);
      if (m.startsWith('제출') || m.startsWith('지각')) setSubmitted(true);
    });
  }

  return (
    <section className="space-y-4">
      {!submitted && (
        <p className={`text-sm ${over ? 'font-semibold text-red-700' : 'text-zinc-600'}`}>
          {over
            ? '제한 시간이 지났습니다. 지금 제출하면 지각으로 기록됩니다.'
            : `남은 시간 ${Math.floor(remain / 60)}분 ${String(remain % 60).padStart(2, '0')}초`}
        </p>
      )}

      {/* 벗어난 횟수는 0번이어도 보임(공고 2.2-8) */}
      {!submitted && (
        <p
          className={`rounded border px-3 py-2 text-sm ${
            leaveCount > 0 ? 'border-amber-300 bg-amber-50' : 'border-zinc-200 bg-zinc-50'
          }`}
        >
          응시 화면을 {leaveCount}번 벗어났습니다. 이 횟수는 출제자에게 보입니다.
        </p>
      )}

      <ol className="space-y-4">
        {data.questions.map((q, i) => (
          <li key={q.question_id} data-testid="attempt-question" className="rounded border border-zinc-200 p-3">
            <p className="mb-2 font-medium whitespace-pre-wrap">
              {i + 1}. {q.body}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {q.choices.map((c, k) => {
                const pos = k + 1;
                const on = answers[q.question_id] === pos;
                const busy = saving[q.question_id] === pos;
                return (
                  <button
                    key={pos}
                    data-testid="answer-choice"
                    type="button"
                    aria-pressed={on}
                    aria-busy={busy}
                    disabled={submitted}
                    onClick={() => choose(q.question_id, pos)}
                    className={`rounded border px-3 py-1.5 text-left ${
                      on ? 'border-zinc-900 bg-zinc-900 text-white' : busy ? 'border-dashed border-zinc-900' : 'border-zinc-300'
                    } disabled:opacity-70`}
                  >
                    {c}
                    {busy && <span className="ml-2 text-xs text-zinc-500">저장 중…</span>}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>

      {!submitted && (
        <button
          data-testid="submit-answers"
          type="button"
          disabled={pending}
          onClick={submit}
          className="rounded bg-zinc-900 px-4 py-1.5 text-white disabled:opacity-50"
        >
          답안 제출
        </button>
      )}
      <ResultBox message={message} />
      {submitted && (
        <Link data-testid="my-answers-link" href={`/contests/${data.contest_id}/my`} className="underline">
          내 답안 보기
        </Link>
      )}
    </section>
  );
}
