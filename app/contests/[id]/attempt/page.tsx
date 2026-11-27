// 생성: 2026-11-27 16:08 KST
// 응시 화면: 자기 응시를 불러와 이어 풂(R9). 응시가 없으면 대회 화면으로 안내함
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createServerSupabase, getClaims } from '@/lib/supabase/server';
import type { ContestInfo } from '@/lib/contest';
import AttemptClient, { type AttemptData } from './AttemptClient';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AttemptPage({ params }: PageProps<'/contests/[id]/attempt'>) {
  const { id } = await params;
  const sb = await createServerSupabase();
  if (!(await getClaims(sb))) redirect('/login');

  const info = UUID_RE.test(id)
    ? ((await sb.rpc('qz_contest_info', { p_contest_id: id })).data as ContestInfo | null)
    : null;
  if (!info?.my_attempt) {
    return (
      <p className="text-zinc-600">
        이 대회에 시작한 응시가 없습니다.{' '}
        <Link href={`/contests/${id}`} className="underline">
          대회 화면으로
        </Link>
      </p>
    );
  }
  const { data, error } = await sb.rpc('qz_get_attempt', { p_attempt_id: info.my_attempt.id });
  if (error || !data) return <p className="text-zinc-600">응시를 불러오지 못했습니다.</p>;

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">{info.title}</h1>
      <AttemptClient data={data as AttemptData} />
    </section>
  );
}
