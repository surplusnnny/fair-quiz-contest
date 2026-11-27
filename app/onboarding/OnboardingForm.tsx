// 생성: 2026-11-27 14:16 KST
'use client';
import { useActionState } from 'react';
import ResultBox from '@/components/ResultBox';
import { setRoleAction } from './actions';

export default function OnboardingForm({ defaultName }: { defaultName: string }) {
  const [message, action, pending] = useActionState(setRoleAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm">표시 이름(순위표에 보임, 1~30자, 나중에 바꿀 수 없음)</span>
        <input
          name="display_name"
          defaultValue={defaultName}
          maxLength={30}
          required
          className="mt-1 block w-full rounded border border-zinc-300 px-2 py-1"
        />
      </label>
      <fieldset>
        <legend className="text-sm">역할(나중에 바꿀 수 없음)</legend>
        <label className="mr-4">
          <input type="radio" name="role" value="setter" required /> 출제자
        </label>
        <label>
          <input type="radio" name="role" value="player" /> 응시자
        </label>
      </fieldset>
      <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-4 py-1.5 text-white disabled:opacity-50">
        정하기
      </button>
      <ResultBox message={message} />
    </form>
  );
}
