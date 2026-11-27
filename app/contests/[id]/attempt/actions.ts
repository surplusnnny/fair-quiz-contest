// 생성: 2026-11-27 16:08 KST
'use server';
// 응시 동작: 시작, 답 저장, 제출. 판정(시각, 제한 시간, 점수)은 모두 DB 함수가 함
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createServerSupabase } from '@/lib/supabase/server';
import { toBlocked } from '@/lib/result';

export async function startAttempt(contestId: string): Promise<string | undefined> {
  const sb = await createServerSupabase();
  const { error } = await sb.rpc('qz_start_attempt', { p_contest_id: contestId });
  if (error) return toBlocked(error);
  redirect(`/contests/${contestId}/attempt`);
}

export async function saveAnswer(attemptId: string, questionId: string, shownPos: number): Promise<string | null> {
  const sb = await createServerSupabase();
  const { error } = await sb.rpc('qz_save_answer', {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_shown_pos: shownPos,
  });
  return error ? toBlocked(error) : null;
}

/** 이탈 1회 기록. 늘린 뒤의 횟수, 실패하면 null */
export async function recordLeave(attemptId: string): Promise<number | null> {
  const sb = await createServerSupabase();
  const { data, error } = await sb.rpc('qz_record_leave', { p_attempt_id: attemptId });
  return error || typeof data !== 'number' ? null : data;
}

export async function submitAttempt(contestId: string, attemptId: string): Promise<string> {
  const sb = await createServerSupabase();
  const { data, error } = await sb.rpc('qz_submit', { p_attempt_id: attemptId });
  if (error || !data) return toBlocked(error);
  revalidatePath(`/contests/${contestId}`);
  const r = data as { status: 'submitted' | 'late'; score: number; elapsed_sec: number };
  return r.status === 'late'
    ? '지각: 제한 시간이 지나 0점으로 기록됨'
    : `제출: 점수 ${r.score}점, 걸린 시간 ${r.elapsed_sec}초`;
}
