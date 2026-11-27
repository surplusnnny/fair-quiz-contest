// 생성: 2026-11-27 14:16 KST
'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import ResultBox from '@/components/ResultBox';
import { createBrowserSupabase } from '@/lib/supabase/browser';

export default function LoginForm() {
  const [message, setMessage] = useState<string>();
  const [pending, setPending] = useState(false);
  const [githubMessage, setGithubMessage] = useState<string>();
  const router = useRouter();

  // 비밀번호 로그인은 브라우저에서 바로 Supabase Auth로 보냄. 서버(Vercel)를 거치면 모든 로그인이
  // 서버 IP 하나에서 온 것으로 세어져 Auth의 IP당 속도 제한을 함께 쓰게 됨(보안 검토 M3)
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get('email') ?? '').trim();
    const password = String(fd.get('password') ?? '');
    if (!email || !password) {
      setMessage('막힘: 이메일과 비밀번호를 넣어야 함');
      return;
    }
    setPending(true);
    const { error } = await createBrowserSupabase().auth.signInWithPassword({ email, password });
    if (error) {
      // 없는 계정인지 비밀번호가 틀렸는지 구별해 알려 주지 않음
      setMessage('막힘: 이메일이나 비밀번호가 맞지 않음');
      setPending(false);
      return;
    }
    // 세션 쿠키로 서버 화면(머리말 포함)을 새로 그림
    router.replace('/');
    router.refresh();
  }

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
      <form onSubmit={login} className="space-y-3">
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
