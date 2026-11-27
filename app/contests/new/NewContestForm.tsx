// 생성: 2026-11-27 14:47 KST
'use client';
import { useActionState } from 'react';
import ResultBox from '@/components/ResultBox';
import { createContest } from '../actions';

const input = 'mt-1 block w-full rounded border border-zinc-300 px-2 py-1';

export default function NewContestForm() {
  const [message, action, pending] = useActionState(createContest, undefined);
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="text-sm">대회 이름</span>
        <input data-testid="contest-title" name="title" maxLength={100} required className={input} />
      </label>
      <label className="block">
        <span className="text-sm">시작 시각(한국 시각)</span>
        <input data-testid="contest-starts" name="starts_at" type="datetime-local" required className={input} />
      </label>
      <label className="block">
        <span className="text-sm">종료 시각(한국 시각)</span>
        <input data-testid="contest-ends" name="ends_at" type="datetime-local" required className={input} />
      </label>
      <p className="text-xs text-zinc-500">대회 길이는 6분 이상 24시간 이하이고, 시작 시각은 지금보다 뒤여야 합니다.</p>
      <label className="block">
        <span className="text-sm">대회 자료(선택, 나중에 대회 화면에서도 넣을 수 있음. 근거 문장은 이 자료에서 그대로 따와야 함)</span>
        <textarea data-testid="source-text" name="source_text" rows={5} className={input} />
      </label>
      <button
        data-testid="contest-save"
        type="submit"
        disabled={pending}
        className="rounded bg-zinc-900 px-4 py-1.5 text-white disabled:opacity-50"
      >
        저장
      </button>
      <ResultBox message={message} />
    </form>
  );
}
