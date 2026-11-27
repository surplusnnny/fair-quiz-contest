// 생성: 2026-11-27 15:45 KST
// Task 9: 응시 시작, 이어 풀기, 답 저장, 제출(R2, R6, R8~R14, C5, C6, C8)
import { describe, it, expect, afterAll } from 'vitest';
import { admin, asGrader, backdateAttempt, shiftContest, type GraderKey } from './helpers';

const S = '서울은 대한민국의 수도이다. 인구는 약 940만 명이다.';
const at = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();
const made: string[] = [];

afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

/** 승인 문항 n개인 대회를 만듦. 문항 i의 정답은 「정답i」(원래 1번) */
async function contestWith(n: number, state: 'before' | 'running' | 'ended' = 'running'): Promise<string> {
  const c = await asGrader('setter1');
  const { data: id, error } = await c.rpc('qz_create_contest', {
    p_title: '[시험] 응시',
    p_starts_at: at(3600),
    p_ends_at: at(4200),
  });
  if (error) throw new Error(`대회 생성 실패: ${error.message}`);
  made.push(id as string);
  await c.rpc('qz_save_source', { p_contest_id: id, p_text: S });
  for (let i = 1; i <= n; i++) {
    const q = await c.rpc('qz_save_question', {
      p_contest_id: id,
      p_body: `문항 ${i}`,
      p_choices: [`정답${i}`, `오답a${i}`, `오답b${i}`, `오답c${i}`],
      p_correct: 1,
      p_criterion: '',
      p_evidence: '인구는 약 940만 명이다.',
      p_evidence_source: '통계청 2025',
    });
    const a = await c.rpc('qz_approve_question', { p_id: q.data });
    if (q.error || a.error) throw new Error(`문항 준비 실패: ${q.error?.message ?? a.error?.message}`);
  }
  if (state === 'running') await shiftContest(id as string, -10, 600);
  if (state === 'ended') await shiftContest(id as string, -700, 600);
  return id as string;
}

async function start(who: GraderKey, contestId: string) {
  const c = await asGrader(who);
  return c.rpc('qz_start_attempt', { p_contest_id: contestId });
}

type Shown = { question_id: string; body: string; choices: string[]; my_shown_pos: number | null };
async function getAttempt(who: GraderKey, attemptId: string) {
  const c = await asGrader(who);
  return c.rpc('qz_get_attempt', { p_attempt_id: attemptId });
}

/** 보이는 순서에서 정답(「정답」으로 시작)의 위치 */
const correctPos = (q: Shown) => q.choices.findIndex((t) => t.startsWith('정답')) + 1;

const blocked = (e: { message?: string } | null) => expect(e?.message ?? '').toMatch(/^막힘/);

describe('setter cannot attempt own contest', () => {
  it('setter1 → 막힘', async () => {
    const id = await contestWith(5);
    blocked((await start('setter1', id)).error);
  });
});

describe('before start / after end', () => {
  it('시작 전 → 막힘', async () => {
    const id = await contestWith(5, 'before');
    blocked((await start('player1', id)).error);
  });
  it('종료 뒤 → 막힘', async () => {
    const id = await contestWith(5, 'ended');
    blocked((await start('player1', id)).error);
  });
});

describe('needs 5..20 approved', () => {
  it('4개 → 막힘', async () => {
    blocked((await start('player1', await contestWith(4))).error);
  });
  it('21개 → 막힘', async () => {
    blocked((await start('player1', await contestWith(21))).error);
  });
  it('5개 → 성공', async () => {
    const { data, error } = await start('player1', await contestWith(5));
    expect(error).toBeNull();
    expect(typeof data).toBe('string');
  });
  it('20개 → 성공', async () => {
    const { error } = await start('player1', await contestWith(20));
    expect(error).toBeNull();
  });
});

describe('start twice', () => {
  it('두 번째 → 막힘', async () => {
    const id = await contestWith(5);
    expect((await start('player1', id)).error).toBeNull();
    blocked((await start('player1', id)).error);
  });
  it('동시에 2번 → 응시 행 1개', async () => {
    const id = await contestWith(5);
    const rs = await Promise.all([start('player2', id), start('player2', id)]);
    expect(rs.filter((r) => r.error === null)).toHaveLength(1);
    const { count } = await admin().from('qz_attempts').select('id', { count: 'exact', head: true }).eq('contest_id', id);
    expect(count).toBe(1);
  });
});

describe('get_attempt hides answers', () => {
  it('정답·근거·기준 키가 없음', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const { data, error } = await getAttempt('player1', aid as string);
    expect(error).toBeNull();
    const text = JSON.stringify(data);
    for (const k of ['correct_choice', 'evidence', 'criterion', 'evidence_source', 'choice_orders']) {
      expect(text).not.toContain(k);
    }
    expect(data.questions).toHaveLength(5);
    for (const q of data.questions as Shown[]) expect(q.choices).toHaveLength(4);
  });
});

describe('other player cannot get/save/submit', () => {
  it('player2 → 막힘', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const { data } = await getAttempt('player1', aid as string);
    const q = (data.questions as Shown[])[0];
    const p2 = await asGrader('player2');
    blocked((await p2.rpc('qz_get_attempt', { p_attempt_id: aid })).error);
    blocked((await p2.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: q.question_id, p_shown_pos: 1 })).error);
    blocked((await p2.rpc('qz_submit', { p_attempt_id: aid })).error);
  });
});

describe('resume keeps order and answers', () => {
  it('다시 불러도 같은 순서와 my_shown_pos', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const first = (await getAttempt('player1', aid as string)).data;
    const c = await asGrader('player1');
    const q0 = (first.questions as Shown[])[0];
    expect((await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: q0.question_id, p_shown_pos: 3 })).error).toBeNull();
    const again = (await getAttempt('player1', aid as string)).data;
    const order = (x: { questions: Shown[] }) => x.questions.map((q) => q.question_id + q.choices.join('|'));
    expect(order(again)).toEqual(order(first));
    expect((again.questions as Shown[])[0].my_shown_pos).toBe(3);
    expect((again.questions as Shown[])[1].my_shown_pos).toBeNull();
  });
});

describe('shown_pos maps to original', () => {
  it('저장된 choice는 섞기 전 번호', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const { data } = await getAttempt('player1', aid as string);
    const c = await asGrader('player1');
    for (const q of data.questions as Shown[]) {
      for (const pos of [1, 2, 3, 4]) {
        await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: q.question_id, p_shown_pos: pos });
        const { data: r } = await admin()
          .from('qz_responses')
          .select('choice')
          .eq('attempt_id', aid)
          .eq('question_id', q.question_id)
          .single();
        const { data: orig } = await admin().from('qz_questions').select('choices').eq('id', q.question_id).single();
        expect(orig!.choices[r!.choice - 1]).toBe(q.choices[pos - 1]);
      }
    }
  });
});

describe('question not in attempt / shown_pos range', () => {
  it('다른 대회의 문항 → 막힘, shown_pos 0이나 5 → 막힘', async () => {
    const id = await contestWith(5);
    const other = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const { data: otherQs } = await admin().from('qz_questions').select('id').eq('contest_id', other).limit(1);
    const { data } = await getAttempt('player1', aid as string);
    const q = (data.questions as Shown[])[0];
    const c = await asGrader('player1');
    blocked((await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: otherQs![0].id, p_shown_pos: 1 })).error);
    blocked((await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: q.question_id, p_shown_pos: 0 })).error);
    blocked((await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: q.question_id, p_shown_pos: 5 })).error);
  });
});

describe('submit on time', () => {
  it('290초 뒤 제출, 정답 3개 → submitted, score 3', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const { data } = await getAttempt('player1', aid as string);
    const c = await asGrader('player1');
    const qs = data.questions as Shown[];
    for (let i = 0; i < 5; i++) {
      const pos = i < 3 ? correctPos(qs[i]) : (correctPos(qs[i]) % 4) + 1;
      await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: qs[i].question_id, p_shown_pos: pos });
    }
    await backdateAttempt(aid as string, 290);
    const { data: r, error } = await c.rpc('qz_submit', { p_attempt_id: aid });
    expect(error).toBeNull();
    expect(r).toMatchObject({ status: 'submitted', score: 3 });
  });
});

describe('submit late', () => {
  it('301초 뒤 → late, score 0', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const { data } = await getAttempt('player1', aid as string);
    const c = await asGrader('player1');
    for (const q of data.questions as Shown[]) {
      await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: q.question_id, p_shown_pos: correctPos(q) });
    }
    await backdateAttempt(aid as string, 301);
    const { data: r } = await c.rpc('qz_submit', { p_attempt_id: aid });
    expect(r).toMatchObject({ status: 'late', score: 0 });
    const { data: row } = await admin().from('qz_attempts').select('score, is_late').eq('id', aid).single();
    expect(row).toEqual({ score: 0, is_late: true });
  });
});

describe('submit after contest end within limit', () => {
  it('대회 종료 뒤, 시작 200초 뒤 → submitted', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    await shiftContest(id, -700, 600);
    await backdateAttempt(aid as string, 200);
    const c = await asGrader('player1');
    const { data: r, error } = await c.rpc('qz_submit', { p_attempt_id: aid });
    expect(error).toBeNull();
    expect(r?.status).toBe('submitted');
  });
});

describe('double submit / save after submit', () => {
  it('두 번째 제출과 제출 뒤 저장 → 막힘', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    const { data } = await getAttempt('player1', aid as string);
    const c = await asGrader('player1');
    expect((await c.rpc('qz_submit', { p_attempt_id: aid })).error).toBeNull();
    blocked((await c.rpc('qz_submit', { p_attempt_id: aid })).error);
    const q = (data.questions as Shown[])[0];
    blocked((await c.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: q.question_id, p_shown_pos: 1 })).error);
  });
  it('동시에 2번 제출 → 하나만 성공', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player2', id);
    const c = await asGrader('player2');
    const rs = await Promise.all([c.rpc('qz_submit', { p_attempt_id: aid }), c.rpc('qz_submit', { p_attempt_id: aid })]);
    expect(rs.filter((r) => r.error === null)).toHaveLength(1);
  });
});

describe('elapsed_sec floors', () => {
  it('61.9초 → 61 또는 62, 정수', async () => {
    const id = await contestWith(5);
    const { data: aid } = await start('player1', id);
    await backdateAttempt(aid as string, 61.9);
    const c = await asGrader('player1');
    const { data: r } = await c.rpc('qz_submit', { p_attempt_id: aid });
    expect(Number.isInteger(r?.elapsed_sec)).toBe(true);
    expect([61, 62]).toContain(r?.elapsed_sec);
  });
});
