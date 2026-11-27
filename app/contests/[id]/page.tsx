// 생성: 2026-11-27 14:55 KST
// 대회 화면(DESIGN 7.1). 공개 정보: 제목, 시각(KST), 상태, 순위표 링크. 출제자·응시자 구역은 Task 8·9에서 더함
import Link from 'next/link';
import { createServerSupabase } from '@/lib/supabase/server';
import { formatKst } from '@/lib/time';
import { STATUS_LABEL, type ContestInfo } from '@/lib/contest';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ContestPage({ params }: PageProps<'/contests/[id]'>) {
  const { id } = await params;
  let info: ContestInfo | null = null;
  if (UUID_RE.test(id)) {
    const sb = await createServerSupabase();
    const { data } = await sb.rpc('qz_contest_info', { p_contest_id: id });
    info = (data as ContestInfo | null) ?? null;
  }
  if (!info) {
    return <p className="text-zinc-600">대회를 찾을 수 없습니다.</p>;
  }

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">{info.title}</h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-zinc-500">시작</dt>
        <dd>{formatKst(info.starts_at)}</dd>
        <dt className="text-zinc-500">종료</dt>
        <dd>{formatKst(info.ends_at)}</dd>
        <dt className="text-zinc-500">정답 공개</dt>
        <dd>{formatKst(info.reveal_at)}</dd>
        <dt className="text-zinc-500">상태</dt>
        <dd>{STATUS_LABEL[info.status]}</dd>
        <dt className="text-zinc-500">승인한 문항</dt>
        <dd>{info.approved_count}개</dd>
      </dl>
      <p className="text-xs text-zinc-500">시각은 모두 한국 시각(KST)입니다.</p>
      <Link data-testid="leaderboard-link" href={`/contests/${info.id}/leaderboard`} className="underline">
        순위표
      </Link>
    </section>
  );
}
