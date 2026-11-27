// 생성: 2026-11-27 14:13 KST
'use server';
import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';

// 비밀번호 로그인은 LoginForm(브라우저)에서 함. 로그아웃만 서버에서 함
export async function logoutAction(): Promise<void> {
  const sb = await createServerSupabase();
  await sb.auth.signOut();
  redirect('/');
}
