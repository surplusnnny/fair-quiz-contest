// 생성: 2026-11-27 13:50 KST
// DB 시험 도우미. anon()과 asGrader()는 거절 확인에 쓰고, admin()은 시험 준비(시각 옮기기, 행 넣기)에만 씀.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';

for (const f of ['.env.local', '.env.grader']) {
  if (existsSync(f)) process.loadEnvFile(f);
}

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경 변수 ${name}이(가) 없음(.env.local 또는 .env.grader 확인)`);
  return v;
}

const URL = need('NEXT_PUBLIC_SUPABASE_URL');
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export type GraderKey = 'setter1' | 'setter2' | 'player1' | 'player2' | 'player3';

/** publishable 키, 비로그인 */
export function anon(): SupabaseClient {
  return createClient(URL, need('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), opts);
}

const graderClients = new Map<GraderKey, Promise<SupabaseClient>>();

/** publishable 키 + .env.grader 계정 로그인 */
export function asGrader(who: GraderKey): Promise<SupabaseClient> {
  let p = graderClients.get(who);
  if (!p) {
    p = (async () => {
      const c = anon();
      const K = who.toUpperCase();
      const { error } = await c.auth.signInWithPassword({
        email: need(`GRADER_${K}_EMAIL`),
        password: need(`GRADER_${K}_PASSWORD`),
      });
      if (error) throw new Error(`${who} 로그인 실패: ${error.message}`);
      return c;
    })();
    graderClients.set(who, p);
  }
  return p;
}

/** 채점용 계정의 user id(로그인해서 얻음) */
export async function graderId(who: GraderKey): Promise<string> {
  const c = await asGrader(who);
  const { data, error } = await c.auth.getUser();
  if (error || !data.user) throw new Error(`${who} 사용자 조회 실패: ${error?.message}`);
  return data.user.id;
}

/** secret 키. 시험 준비에만 씀. 거절 확인에 쓰지 않음 */
export function admin(): SupabaseClient {
  return createClient(URL, need('SUPABASE_SECRET_KEY'), opts);
}

const iso = (ms: number) => new Date(ms).toISOString();

/** 대회 시각을 지금부터 startsInSec 뒤 시작, durationSec 길이로 직접 바꿈 */
export async function shiftContest(id: string, startsInSec: number, durationSec: number): Promise<void> {
  const s = Date.now() + startsInSec * 1000;
  const { error } = await admin()
    .from('qz_contests')
    .update({ starts_at: iso(s), ends_at: iso(s + durationSec * 1000) })
    .eq('id', id);
  if (error) throw new Error(`shiftContest 실패: ${error.message}`);
}

/** 응시 시작 시각을 지금부터 seconds 전으로 옮김 */
export async function backdateAttempt(id: string, seconds: number): Promise<void> {
  const { error } = await admin()
    .from('qz_attempts')
    .update({ started_at: iso(Date.now() - seconds * 1000) })
    .eq('id', id);
  if (error) throw new Error(`backdateAttempt 실패: ${error.message}`);
}

/** 응시 행을 직접 넣음(순위표 시험 준비용). 새 응시 id를 돌려줌 */
export async function fakeAttempt(
  contestId: string,
  who: GraderKey,
  startedAt: Date,
  submittedAt: Date | null,
  score: number | null,
  isLate: boolean,
): Promise<string> {
  const { data, error } = await admin()
    .from('qz_attempts')
    .insert({
      contest_id: contestId,
      player_id: await graderId(who),
      started_at: startedAt.toISOString(),
      submitted_at: submittedAt?.toISOString() ?? null,
      score,
      is_late: isLate,
      question_order: [],
      choice_orders: {},
    })
    .select('id')
    .single();
  if (error) throw new Error(`fakeAttempt 실패: ${error.message}`);
  return data.id as string;
}
