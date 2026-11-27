// 생성: 2026-11-27 16:20 KST
// Task 10: 이탈 기록, 내 답안, 순위표, 응시 목록(R15~R19, C11)
import { describe, it, expect, afterAll } from 'vitest';
import { admin, anon, asGrader, fakeAttempt, shiftContest, type GraderKey } from './helpers';

const at = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();
const made: string[] = [];

afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

/** 승인 문항 n개(정답은 「정답i」), 진행 중인 대회 */
async function runningContest(n = 5): Promise<string> {
  const c = await asGrader('setter1');
  const { data: id, error } = await c.rpc('qz_create_contest', {
    p_title: '[시험] 결과',
    p_starts_at: at(3600),
    p_ends_at: at(4200),
  });
  if (error) throw new Error(error.message);
  made.push(id as string);
  await c.rpc('qz_save_source', { p_contest_id: id, p_text: '서울은 대한민국의 수도이다.' });
  for (let i = 1; i <= n; i++) {
    const q = await c.rpc('qz_save_question', {
      p_contest_id: id,
      p_body: `문항 ${i}`,
      p_choices: [`정답${i}`, `오답a${i}`, `오답b${i}`, `오답c${i}`],
      p_correct: 1,
      p_criterion: '',
      p_evidence: '서울은 대한민국의 수도이다.',
      p_evidence_source: '교과서',
    });
    await c.rpc('qz_approve_question', { p_id: q.data });
  }
  await shiftContest(id as string, -10, 600);
  return id as string;
}

/** 대회만 있고 문항 없는 빈 대회(순위표 준비용) */
async function emptyContest(): Promise<string> {
  const c = await asGrader('setter1');
  const { data: id, error } = await c.rpc('qz_create_contest', {
    p_title: '[시험] 순위표',
    p_starts_at: at(3600),
    p_ends_at: at(4200),
  });
  if (error) throw new Error(error.message);
  made.push(id as string);
  return id as string;
}

async function startAndAnswer(who: GraderKey, contestId: string, rightCount: number) {
  const c = await asGrader(who);
  const { data: aid, error } = await c.rpc('qz_start_attempt', { p_contest_id: contestId });
  if (error) throw new Error(error.message);
  const { data } = await c.rpc('qz_get_attempt', { p_attempt_id: aid });
  const qs = data.questions as { question_id: string; choices: string[] }[];
  for (let i = 0; i < qs.length; i++) {
    const right = qs[i].choices.findIndex((t) => t.startsWith('정답')) + 1;
    const pos = i < rightCount ? right : (right % 4) + 1;
    await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: qs[i].question_id, p_shown_pos: pos });
  }
  return { c, aid: aid as string };
}

const blocked = (e: { message?: string } | null) => expect(e?.message ?? '').toMatch(/^막힘/);
const ago = (ms: number) => new Date(Date.now() - ms);

describe('leaderboard ties', () => {
  it('(5점 61.2초), (5점 61.9초), (4점 30초) → 순위 1, 1, 3', async () => {
    const id = await emptyContest();
    const base = Date.now() - 3600_000;
    await fakeAttempt(id, 'player1', new Date(base), new Date(base + 61_200), 5, false);
    await fakeAttempt(id, 'player2', new Date(base), new Date(base + 61_900), 5, false);
    await fakeAttempt(id, 'player3', new Date(base), new Date(base + 30_000), 4, false);
    const { data, error } = await anon().rpc('qz_leaderboard', { p_contest_id: id });
    expect(error).toBeNull();
    expect(data.map((r: { rank: number }) => r.rank)).toEqual([1, 1, 3]);
    expect(data.map((r: { elapsed_sec: number }) => r.elapsed_sec)).toEqual([61, 61, 30]);
    expect(data.map((r: { score: number }) => r.score)).toEqual([5, 5, 4]);
  });
});

describe('leaderboard excludes late and unsubmitted', () => {
  it('제한 시간 안 제출만', async () => {
    const id = await emptyContest();
    await fakeAttempt(id, 'player1', ago(100_000), ago(40_000), 3, false);
    await fakeAttempt(id, 'player2', ago(1000_000), ago(500_000), 0, true);
    await fakeAttempt(id, 'player3', ago(10_000), null, null, false);
    const { data } = await anon().rpc('qz_leaderboard', { p_contest_id: id });
    expect(data).toHaveLength(1);
    expect(data[0].display_name).toBe('응시자1');
  });
});

describe('leaderboard has no email or user_id', () => {
  it('열은 정확히 rank, display_name, score, elapsed_sec', async () => {
    const id = await emptyContest();
    await fakeAttempt(id, 'player1', ago(100_000), ago(40_000), 3, false);
    const { data } = await anon().rpc('qz_leaderboard', { p_contest_id: id });
    expect(Object.keys(data[0]).sort()).toEqual(['display_name', 'elapsed_sec', 'rank', 'score']);
    expect(JSON.stringify(data)).not.toMatch(/@|user_id|player_id/);
  });
});

describe('anon can read leaderboard', () => {
  it('오류 없음', async () => {
    const id = await emptyContest();
    const { error } = await anon().rpc('qz_leaderboard', { p_contest_id: id });
    expect(error).toBeNull();
  });
});

describe('my_result before reveal has no correctness', () => {
  it('correct_choice_text 모두 null, revealed false', async () => {
    const id = await runningContest();
    const { c, aid } = await startAndAnswer('player1', id, 3);
    await c.rpc('qz_submit', { p_attempt_id: aid });
    const { data, error } = await c.rpc('qz_my_result', { p_contest_id: id });
    expect(error).toBeNull();
    expect(data.revealed).toBe(false);
    expect(data.score).toBe(3);
    expect(data.rows).toHaveLength(5);
    for (const r of data.rows) {
      expect(r.correct_choice_text).toBeNull();
      expect(typeof r.my_choice_text).toBe('string');
    }
    expect(JSON.stringify(data)).not.toMatch(/correct_choice"|is_correct/);
  });
});

describe('my_result after reveal', () => {
  it('공개 시각이 지나면 정답이 채워짐', async () => {
    const id = await runningContest();
    const { c, aid } = await startAndAnswer('player1', id, 2);
    await c.rpc('qz_submit', { p_attempt_id: aid });
    await shiftContest(id, -1000, 600); // 종료 400초 전 → 공개(종료+300초) 100초 전
    const { data } = await c.rpc('qz_my_result', { p_contest_id: id });
    expect(data.revealed).toBe(true);
    for (const r of data.rows) expect(r.correct_choice_text).toMatch(/^정답/);
  });
});

describe('my_result is own only and after submit', () => {
  it('응시하지 않은 player2, 미제출 → 막힘', async () => {
    const id = await runningContest();
    await startAndAnswer('player1', id, 1);
    blocked((await (await asGrader('player1')).rpc('qz_my_result', { p_contest_id: id })).error);
    blocked((await (await asGrader('player2')).rpc('qz_my_result', { p_contest_id: id })).error);
  });
});

describe('attempt_list', () => {
  it('출제자 본인은 이름·상태·점수·이탈 횟수를 봄', async () => {
    const id = await runningContest();
    await startAndAnswer('player1', id, 1);
    const s1 = await asGrader('setter1');
    const { data, error } = await s1.rpc('qz_attempt_list', { p_contest_id: id });
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(Object.keys(data[0]).sort()).toEqual(['display_name', 'leave_count', 'score', 'status']);
    expect(data[0]).toMatchObject({ display_name: '응시자1', status: 'in_progress', leave_count: 0 });
  });
  it('다른 출제자, 응시자 → 막힘', async () => {
    const id = await runningContest();
    blocked((await (await asGrader('setter2')).rpc('qz_attempt_list', { p_contest_id: id })).error);
    blocked((await (await asGrader('player1')).rpc('qz_attempt_list', { p_contest_id: id })).error);
  });
});

describe('leave increments only while in progress', () => {
  it('진행 중 +1, 남의 응시 막힘, 제출 뒤 막힘', async () => {
    const id = await runningContest();
    const { c, aid } = await startAndAnswer('player1', id, 0);
    const r1 = await c.rpc('qz_record_leave', { p_attempt_id: aid });
    expect(r1.error).toBeNull();
    expect(r1.data).toBe(1);
    expect((await c.rpc('qz_record_leave', { p_attempt_id: aid })).data).toBe(2);
    blocked((await (await asGrader('player2')).rpc('qz_record_leave', { p_attempt_id: aid })).error);
    await c.rpc('qz_submit', { p_attempt_id: aid });
    blocked((await c.rpc('qz_record_leave', { p_attempt_id: aid })).error);
    const s1 = await asGrader('setter1');
    const { data } = await s1.rpc('qz_attempt_list', { p_contest_id: id });
    expect(data[0].leave_count).toBe(2);
  });
});

describe("player cannot read others' attempts", () => {
  it('player2는 player1의 응시와 답을 못 읽음', async () => {
    const id = await runningContest();
    const { aid } = await startAndAnswer('player1', id, 2);
    const p2 = await asGrader('player2');
    const a = await p2.from('qz_attempts').select('*').eq('id', aid);
    expect(a.error !== null || a.data?.length === 0).toBe(true);
    const r = await p2.from('qz_responses').select('*').eq('attempt_id', aid);
    expect(r.error !== null || r.data?.length === 0).toBe(true);
  });
});
