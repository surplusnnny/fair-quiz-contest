// 생성: 2026-11-27 14:16 KST
// 역할과 표시 이름 정하기(DESIGN 3.2). 표시 이름 기본값은 깃허브 아이디(user_name)만 씀. 이메일로 채우지 않음
import { redirect } from 'next/navigation';
import { createServerSupabase, getClaims } from '@/lib/supabase/server';
import OnboardingForm from './OnboardingForm';

export default async function OnboardingPage() {
  const sb = await createServerSupabase();
  const c = await getClaims(sb);
  if (!c) redirect('/login');
  const { data: profile } = await sb.from('qz_profiles').select('user_id').eq('user_id', c.userId).maybeSingle();
  if (profile) redirect('/');

  const defaultName = typeof c.userName === 'string' ? c.userName.slice(0, 30) : '';
  return (
    <section className="max-w-sm">
      <h1 className="mb-4 text-xl font-bold">역할 정하기</h1>
      <OnboardingForm defaultName={defaultName} />
    </section>
  );
}
