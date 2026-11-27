// 생성: 2026-11-27 14:55 KST
// 대회 개최 화면(공고 2.6.3). 화면은 출제자에게만 양식을 보이고, 실제 거절은 qz_create_contest가 함
import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/supabase/server';
import NewContestForm from './NewContestForm';

export default async function NewContestPage() {
  const profile = await getProfile();
  if (!profile) redirect('/login');
  return (
    <section className="max-w-md">
      <h1 className="mb-4 text-xl font-bold">대회 열기</h1>
      {profile.role === 'setter' ? (
        <NewContestForm />
      ) : (
        <p className="text-zinc-600">대회는 출제자만 열 수 있습니다.</p>
      )}
    </section>
  );
}
