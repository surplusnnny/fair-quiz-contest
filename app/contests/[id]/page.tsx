// 생성: 2026-11-27 14:55 KST
// 대회 화면(DESIGN 7.1). 공개 정보: 제목, 시각(KST), 상태, 순위표 링크. 출제자·응시자 구역은 Task 8·9에서 더함
import Link from 'next/link';
import { createServerSupabase, getProfile } from '@/lib/supabase/server';
import { formatKst } from '@/lib/time';
import { STATUS_LABEL, type ContestInfo } from '@/lib/contest';
import SetterPanel, { type SetterQuestion } from './SetterPanel';
import PlayerPanel from './PlayerPanel';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ContestPage({ params }: PageProps<'/contests/[id]'>) {
  const { id } = await params;
  let info: ContestInfo | null = null;
  const sb = await createServerSupabase();
  if (UUID_RE.test(id)) {
    const { data } = await sb.rpc('qz_contest_info', { p_contest_id: id });
    info = (data as ContestInfo | null) ?? null;
  }
  if (!info) {
    return <p className="text-zinc-600">대회를 찾을 수 없습니다.</p>;
  }
  const profile = await getProfile();

  // 출제자 본인에게만 자료와 문항을 읽어 옴(RLS도 출제자에게만 행을 줌)
  let setter: { source: string; questions: SetterQuestion[] } | null = null;
  if (info.is_setter) {
    const [{ data: src }, { data: qs }] = await Promise.all([
      sb.from('qz_contest_sources').select('source_text').eq('contest_id', id).maybeSingle(),
      sb
        .from('qz_questions')
        .select('id, body, choices, correct_choice, approved, criterion, evidence, evidence_source, origin')
        .eq('contest_id', id)
        .order('created_at', { ascending: true }),
    ]);
    setter = { source: src?.source_text ?? '', questions: (qs as SetterQuestion[] | null) ?? [] };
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
      {profile?.role === 'player' && <PlayerPanel contestId={info.id} myAttempt={info.my_attempt} />}
      {!profile && (
        <p className="text-sm text-zinc-600">
          응시하려면{' '}
          <Link href="/login" className="underline">
            로그인
          </Link>
          하세요.
        </p>
      )}
      {setter && (
        <SetterPanel
          contestId={info.id}
          started={info.status !== 'before'}
          source={setter.source}
          questions={setter.questions}
        />
      )}
    </section>
  );
}
