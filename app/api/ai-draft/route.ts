// 생성: 2026-11-27 17:15 KST
// AI 문항 초안(DESIGN 8장): 자료 저장 → qz_ai_begin(권한·시작 전·한도) → 자료를 DB에서 다시 읽음 → 오픈라우터 1~3차
// → 초안을 qz_save_question(origin='ai')으로 저장 → qz_ai_finish. 실패하면 「실패: …」와 손 입력 안내
import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { toBlocked } from '@/lib/result';
import { generateDrafts, type Try } from '@/lib/ai/openrouter';
import { AI_FAIL as FAIL, aiBeginMessage } from '@/lib/ai/messages';

export const maxDuration = 90;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 「막힘」(권한·형식·시각 위반)은 403으로 돌려줌. 화면은 상태 코드와 상관없이 message만 읽음
const reply = (message: string) =>
  NextResponse.json({ message }, { status: message.startsWith('막힘') ? 403 : 200 });

function summarize(tries: Try[]): string {
  return tries.map((t) => `${t.model}=${t.status}${t.http_status ? `(${t.http_status})` : ''}`).join(';');
}

export async function POST(request: NextRequest) {
  let contestId = '';
  let sourceText = '';
  try {
    const body = (await request.json()) as { contestId?: unknown; sourceText?: unknown };
    contestId = typeof body.contestId === 'string' ? body.contestId : '';
    sourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
  } catch {
    return reply('막힘: 요청 형식이 올바르지 않음');
  }
  if (!UUID_RE.test(contestId)) return reply('막힘: 대회가 없음');

  const sb = await createServerSupabase();
  // 1. 화면의 자료 칸이 비어 있지 않으면 먼저 저장(공고 2.6.4)
  if (sourceText.trim() !== '') {
    const s = await sb.rpc('qz_save_source', { p_contest_id: contestId, p_text: sourceText });
    if (s.error) return reply(toBlocked(s.error));
  }
  // 2. 권한·시작 전·호출 한도
  const begin = await sb.rpc('qz_ai_begin', { p_contest_id: contestId });
  // 호출 한도에 걸린 것은 「실패」와 손 입력 안내, 권한·시작 뒤는 「막힘」
  if (begin.error || typeof begin.data !== 'string') return reply(aiBeginMessage(begin.error));
  const logId = begin.data;

  const t0 = Date.now();
  const finish = (status: Try['status'], model: string, httpStatus: number | null, count: number) =>
    sb.rpc('qz_ai_finish', {
      p_log_id: logId,
      p_model: model,
      p_status: status,
      p_http_status: httpStatus,
      p_duration_ms: Date.now() - t0,
      p_draft_count: count,
    });

  // 3. 자료는 요청 본문이 아니라 DB에서 다시 읽음
  const { data: src } = await sb.from('qz_contest_sources').select('source_text').eq('contest_id', contestId).maybeSingle();
  const source = (src?.source_text ?? '').trim();
  if (!source) {
    await finish('empty', '', null, 0);
    return reply('실패: 자료가 비어 있습니다. 자료를 넣거나 아래 칸에 문항을 직접 넣어 주세요.');
  }

  // 4. 오픈라우터 1~3차
  const models = (process.env.OPENROUTER_MODELS ?? '').split(',').filter(Boolean);
  const r = await generateDrafts(source, { models, perModelMs: 20_000, totalMs: 60_000 });
  const last = r.tries.at(-1);
  if (!r.ok) {
    await finish(last?.status ?? 'empty', summarize(r.tries), last?.http_status ?? null, 0);
    return reply(FAIL);
  }

  // 5. 초안으로 저장(승인 검사는 승인할 때 똑같이 적용됨)
  let saved = 0;
  for (const d of r.drafts) {
    const q = await sb.rpc('qz_save_question', {
      p_contest_id: contestId,
      p_body: d.body,
      p_choices: d.choices,
      p_correct: d.correct,
      p_criterion: d.criterion,
      p_evidence: d.evidence,
      p_evidence_source: d.evidence_source,
      p_origin: 'ai',
    });
    if (!q.error) saved++;
  }
  await finish('ok', summarize(r.tries), last?.http_status ?? null, saved);
  if (saved === 0) return reply(FAIL);
  return reply(`저장됨: AI 초안 ${saved}개를 만들었습니다. 근거와 출처를 확인한 뒤 승인해 주세요`);
}
