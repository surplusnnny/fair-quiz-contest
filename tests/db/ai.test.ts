// 생성: 2026-11-27 17:02 KST
// Task 11: AI 호출 기록과 한도(C9, 허점 21). 오픈라우터는 부르지 않고 DB 함수만 시험함
import { describe, it, expect, afterAll } from 'vitest';
import { admin, asGrader, shiftContest, type GraderKey } from './helpers';

const at = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();
const made: string[] = [];

afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

async function contestOf(who: GraderKey): Promise<string> {
  const c = await asGrader(who);
  const { data, error } = await c.rpc('qz_create_contest', {
    p_title: '[시험] AI',
    p_starts_at: at(3600),
    p_ends_at: at(4200),
  });
  if (error) throw new Error(error.message);
  made.push(data as string);
  return data as string;
}

const blocked = (e: { message?: string } | null) => expect(e?.message ?? '').toMatch(/^막힘/);
const begin = async (who: GraderKey, contestId: string) =>
  (await asGrader(who)).rpc('qz_ai_begin', { p_contest_id: contestId });

describe('ai_begin: player/other setter/started contest → 막힘', () => {
  it('응시자 → 막힘', async () => {
    blocked((await begin('player1', await contestOf('setter1'))).error);
  });
  it('다른 출제자 → 막힘', async () => {
    blocked((await begin('setter2', await contestOf('setter1'))).error);
  });
  it('시작한 대회 → 막힘', async () => {
    const id = await contestOf('setter1');
    await shiftContest(id, -60, 600);
    blocked((await begin('setter1', id)).error);
  });
});

describe('per-user limit 3/min', () => {
  it('setter2가 1분에 3번까지, 4번째 막힘', async () => {
    const id = await contestOf('setter2');
    // 다른 시험(거절 확인 T-D-15 등)이 1분 안에 이미 부른 횟수를 빼고 셈
    const s2 = await asGrader('setter2');
    const { count } = await s2
      .from('qz_ai_logs')
      .select('id', { count: 'exact', head: true })
      .gt('created_at', new Date(Date.now() - 55_000).toISOString());
    const left = Math.max(0, 3 - (count ?? 0));
    for (let i = 0; i < left; i++) {
      const r = await begin('setter2', id);
      expect(r.error).toBeNull();
      expect(typeof r.data).toBe('string');
    }
    blocked((await begin('setter2', id)).error);
  });
});

describe('ai_finish only once on own row', () => {
  it('자기 행 한 번만, 남의 행 막힘', async () => {
    const id = await contestOf('setter1');
    const { data: logId } = await begin('setter1', id);
    const args = {
      p_log_id: logId,
      p_model: 'm1=ok',
      p_status: 'ok',
      p_http_status: 200,
      p_duration_ms: 1234,
      p_draft_count: 3,
    };
    const s2 = await asGrader('setter2');
    blocked((await s2.rpc('qz_ai_finish', args)).error);
    const s1 = await asGrader('setter1');
    expect((await s1.rpc('qz_ai_finish', args)).error).toBeNull();
    blocked((await s1.rpc('qz_ai_finish', { ...args, p_draft_count: 99 })).error);
    const { data } = await s1.from('qz_ai_logs').select('status, draft_count').eq('id', logId).single();
    expect(data).toEqual({ status: 'ok', draft_count: 3 });
  });
  it('잘못된 status → 막힘', async () => {
    const id = await contestOf('setter1');
    const { data: logId } = await begin('setter1', id);
    const s1 = await asGrader('setter1');
    blocked(
      (
        await s1.rpc('qz_ai_finish', {
          p_log_id: logId,
          p_model: 'x',
          p_status: 'great',
          p_http_status: 200,
          p_duration_ms: 1,
          p_draft_count: 0,
        })
      ).error,
    );
  });
});
