// 생성: 2026-11-27 15:28 KST
'use server';
// 출제자 동작: 자료 저장, 문항 저장(자료 먼저 저장), 승인, 삭제. 판정은 모두 DB 함수가 함
import { revalidatePath } from 'next/cache';
import { createServerSupabase } from '@/lib/supabase/server';
import { toBlocked } from '@/lib/result';

const path = (contestId: string) => `/contests/${contestId}`;

export async function saveSource(contestId: string, text: string): Promise<string> {
  const sb = await createServerSupabase();
  const { error } = await sb.rpc('qz_save_source', { p_contest_id: contestId, p_text: text });
  if (error) return toBlocked(error);
  revalidatePath(path(contestId));
  return '저장됨: 자료를 저장했습니다';
}

/** source-text 칸이 비어 있지 않으면 자료를 먼저 저장한 뒤 문항을 초안으로 저장함(DESIGN 7.1.1) */
export async function saveQuestion(contestId: string, sourceText: string, form: FormData): Promise<string> {
  const sb = await createServerSupabase();
  if (sourceText.trim() !== '') {
    const s = await sb.rpc('qz_save_source', { p_contest_id: contestId, p_text: sourceText });
    if (s.error) return toBlocked(s.error);
  }
  const correct = Number(String(form.get('correct') ?? '').trim());
  if (!Number.isInteger(correct) || correct < 1 || correct > 4) return '막힘: 정답은 1~4 가운데 하나여야 함';
  const { error } = await sb.rpc('qz_save_question', {
    p_contest_id: contestId,
    p_body: String(form.get('body') ?? ''),
    p_choices: [1, 2, 3, 4].map((i) => String(form.get(`choice${i}`) ?? '')),
    p_correct: correct,
    p_criterion: String(form.get('criterion') ?? ''),
    p_evidence: String(form.get('evidence') ?? ''),
    p_evidence_source: String(form.get('evidence_source') ?? ''),
  });
  if (error) return toBlocked(error);
  revalidatePath(path(contestId));
  return '저장됨: 초안에 넣었습니다. 승인해야 대회에 쓰입니다';
}

export async function approveQuestion(contestId: string, questionId: string): Promise<string> {
  const sb = await createServerSupabase();
  const { error } = await sb.rpc('qz_approve_question', { p_id: questionId });
  if (error) return toBlocked(error);
  revalidatePath(path(contestId));
  return '승인됨: 대회에 쓰이는 문항이 되었습니다';
}

export async function deleteQuestion(contestId: string, questionId: string): Promise<string> {
  const sb = await createServerSupabase();
  const { error } = await sb.rpc('qz_delete_question', { p_id: questionId });
  if (error) return toBlocked(error);
  revalidatePath(path(contestId));
  return '삭제됨: 문항을 지웠습니다';
}

/** AI 초안은 Task 11에서 구현함. 그 전에는 손으로 넣는 칸을 안내함(공고 2.5-2) */
export async function aiDraft(_contestId: string, _sourceText: string): Promise<string> {
  return '실패: AI 초안 기능을 아직 준비 중입니다. 아래 칸에 문항을 직접 넣어 주세요';
}
