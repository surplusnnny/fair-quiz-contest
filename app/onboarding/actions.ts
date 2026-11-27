// 생성: 2026-11-27 14:13 KST
'use server';
import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';
import { toBlocked } from '@/lib/result';

export async function setRoleAction(_prev: string | undefined, form: FormData): Promise<string | undefined> {
  const sb = await createServerSupabase();
  const { error } = await sb.rpc('qz_set_role', {
    p_role: String(form.get('role') ?? ''),
    p_display_name: String(form.get('display_name') ?? ''),
  });
  if (error) return toBlocked(error);
  redirect('/');
}
