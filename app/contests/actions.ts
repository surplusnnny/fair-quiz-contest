// 생성: 2026-11-27 14:47 KST
'use server';
import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';
import { parseKstInput } from '@/lib/time';
import { toBlocked } from '@/lib/result';

/** 대회 만들기. 시각 칸은 서버가 KST로 해석함(브라우저 시계와 시간대를 쓰지 않음) */
export async function createContest(_prev: string | undefined, form: FormData): Promise<string | undefined> {
  let starts: Date, ends: Date;
  try {
    starts = parseKstInput(String(form.get('starts_at') ?? ''));
    ends = parseKstInput(String(form.get('ends_at') ?? ''));
  } catch (e) {
    return toBlocked(e);
  }
  // 자료는 대회를 만든 뒤 저장하므로, 막힐 것이 뻔한 자료는 대회를 만들기 전에 거절함(대회 중복 방지)
  const source = String(form.get('source_text') ?? '');
  if (source.length > 50000) return '막힘: 자료는 50000자 이하여야 함';
  const sb = await createServerSupabase();
  const { data, error } = await sb.rpc('qz_create_contest', {
    p_title: String(form.get('title') ?? ''),
    p_starts_at: starts.toISOString(),
    p_ends_at: ends.toISOString(),
  });
  if (error || typeof data !== 'string') return toBlocked(error);
  // 개최 화면에서 자료를 함께 넣었으면 저장함(공고 2.6.4). 비어 있으면 저장하지 않음
  if (source.trim() !== '') {
    const s = await sb.rpc('qz_save_source', { p_contest_id: data, p_text: source });
    if (s.error) return toBlocked(s.error);
  }
  redirect(`/contests/${data}`);
}
