// 생성: 2026-11-27 14:16 KST
'use server';
import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';

export async function loginAction(_prev: string | undefined, form: FormData): Promise<string | undefined> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!email || !password) return '막힘: 이메일과 비밀번호를 넣어야 함';

  const sb = await createServerSupabase();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  // 어떤 이유로 실패했는지(없는 계정인지, 비밀번호가 틀렸는지) 구별해 알려 주지 않음
  if (error) return '막힘: 이메일이나 비밀번호가 맞지 않음';
  redirect('/');
}

export async function logoutAction(): Promise<void> {
  const sb = await createServerSupabase();
  await sb.auth.signOut();
  redirect('/');
}
