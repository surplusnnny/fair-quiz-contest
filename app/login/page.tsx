// 생성: 2026-11-27 14:13 KST
import { redirect } from 'next/navigation';
import { getClaims } from '@/lib/supabase/server';
import LoginForm from './LoginForm';

export default async function LoginPage() {
  if (await getClaims()) redirect('/');
  return (
    <section className="max-w-sm">
      <h1 className="mb-4 text-xl font-bold">로그인</h1>
      <LoginForm />
    </section>
  );
}
