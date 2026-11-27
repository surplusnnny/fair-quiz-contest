// 생성: 2026-11-27 14:16 KST
'use client';
import { useActionState, useState } from 'react';
import ResultBox from '@/components/ResultBox';
import { createBrowserSupabase } from '@/lib/supabase/browser';
import { loginAction } from './actions';

export default function LoginForm() {
  const [message, action, pending] = useActionState(loginAction, undefined);
  const [githubMessage, setGithubMessage] = useState<string>();

  async function github() {
    const { error } = await createBrowserSupabase().auth.signInWithOAuth({
      provider: 'github',
      // 복귀 주소는 언제나 이 앱의 /auth/callback(다른 출처로 보내지 않음)
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setGithubMessage('막힘: 깃허브 로그인을 시작하지 못함');
  }

  return (
    <div className="space-y-6">
      <form action={action} className="space-y-3">
        <label className="block">
          <span className="text-sm">이메일</span>
          <input
            data-testid="login-email"
            name="email"
            type="email"
            autoComplete="username"
            required
            className="mt-1 block w-full rounded border border-zinc-300 px-2 py-1"
          />
        </label>
        <label className="block">
          <span className="text-sm">비밀번호</span>
          <input
            data-testid="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="mt-1 block w-full rounded border border-zinc-300 px-2 py-1"
          />
        </label>
        <button
          data-testid="login-submit"
          type="submit"
          disabled={pending}
          className="rounded bg-zinc-900 px-4 py-1.5 text-white disabled:opacity-50"
        >
          로그인
        </button>
        <ResultBox message={message} />
      </form>

      <div className="border-t border-zinc-200 pt-4">
        <button
          data-testid="login-github"
          type="button"
          onClick={github}
          className="rounded border border-zinc-900 px-4 py-1.5"
        >
          깃허브로 로그인
        </button>
        <ResultBox message={githubMessage} />
      </div>
    </div>
  );
}
