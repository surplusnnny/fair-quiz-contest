// 생성: 2026-11-27 14:55 KST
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
  const sb = await createServerSupabase();
  const { data, error } = await sb.rpc('qz_create_contest', {
    p_title: String(form.get('title') ?? ''),
    p_starts_at: starts.toISOString(),
    p_ends_at: ends.toISOString(),
  });
  if (error || typeof data !== 'string') return toBlocked(error);
  redirect(`/contests/${data}`);
}
