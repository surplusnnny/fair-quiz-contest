// 생성: 2026-11-27 18:20 KST
// Task 14: 보안 검토(security-reviewer) 지적 반영 시험 - 0009_hardening
import { describe, it, expect, afterAll } from 'vitest';
import { admin, asGrader, graderId } from './helpers';

const at = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();
const made: string[] = [];
afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

const SRC = '서울은 대한민국의 수도이다.';
async function contestWithQuestion(evidence = SRC, criterion = '') {
  const c = await asGrader('setter1');
  const { data: id, error } = await c.rpc('qz_create_contest', { p_title: '[시험] 보강', p_starts_at: at(3600), p_ends_at: at(4200) });
  if (error) throw new Error(error.message);
  made.push(id as string);
  await c.rpc('qz_save_source', { p_contest_id: id, p_text: SRC });
  const q = await c.rpc('qz_save_question', {
    p_contest_id: id, p_body: '대한민국의 수도는?', p_choices: ['서울', '부산', '대구', '광주'], p_correct: 1,
    p_criterion: criterion, p_evidence: evidence, p_evidence_source: '교과서',
  });
  return { id: id as string, qid: q.data as string, saveError: q.error };
}

describe('question functions check login and role before looking up the question (L1)', () => {
  it('응시자는 문항이 있든 없든 같은 「출제자만」', async () => {
    const { qid } = await contestWithQuestion();
    const p1 = await asGrader('player1');
    const a = await p1.rpc('qz_approve_question', { p_id: crypto.randomUUID() });
    const b = await p1.rpc('qz_approve_question', { p_id: qid });
    expect(a.error?.message).toBe('막힘: 출제자만 할 수 있음');
    expect(b.error?.message).toBe(a.error?.message);
  });
  it('다른 출제자는 없는 문항과 남의 문항에 같은 답', async () => {
    const { qid } = await contestWithQuestion();
    const s2 = await asGrader('setter2');
    for (const fn of ['qz_approve_question', 'qz_delete_question'] as const) {
      const none = await s2.rpc(fn, { p_id: crypto.randomUUID() });
      const other = await s2.rpc(fn, { p_id: qid });
      expect(none.error?.message ?? '').toMatch(/^막힘/);
      expect(other.error?.message).toBe(none.error?.message);
    }
  });
});

describe('evidence needs a minimum length (L3)', () => {
  it('자료에 있는 한 글자 「다」만 근거로 → 승인 막힘', async () => {
    const { qid } = await contestWithQuestion('다');
    const c = await asGrader('setter1');
    const { error } = await c.rpc('qz_approve_question', { p_id: qid });
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
});

describe('criterion, evidence, evidence_source have length limits (L4)', () => {
  it('판단 기준 2001자 → 저장 막힘', async () => {
    const { saveError } = await contestWithQuestion(SRC, 'x'.repeat(2001));
    expect(saveError?.message ?? '').toMatch(/^막힘/);
  });
});

describe('display names are unique (L5)', () => {
  it('다른 사람과 같은 이름(대소문자·앞뒤 공백 무시)은 저장되지 않음', async () => {
    const p3 = await graderId('player3');
    const a = admin();
    try {
      const r = await a.from('qz_profiles').update({ display_name: ' 응시자1 ' }).eq('user_id', p3);
      expect(r.error?.code).toBe('23505');
    } finally {
      await a.from('qz_profiles').update({ display_name: '응시자3' }).eq('user_id', p3);
    }
  });
});

describe('a setter can have at most 50 contests before start (M1)', () => {
  it('setter2의 시작 전 대회가 50개면 51번째는 막힘', async () => {
    const c = await asGrader('setter2');
    const me = await graderId('setter2');
    const { count } = await c
      .from('qz_contests')
      .select('id', { count: 'exact', head: true })
      .eq('setter_id', me)
      .gt('starts_at', new Date().toISOString());
    let blocked = '';
    for (let i = (count ?? 0) + 1; i <= 51; i++) {
      const r = await c.rpc('qz_create_contest', { p_title: `[시험] 개수 ${i}`, p_starts_at: at(3600), p_ends_at: at(4200) });
      if (typeof r.data === 'string') made.push(r.data);
      if (r.error) {
        blocked = `${i}: ${r.error.message}`;
        break;
      }
    }
    expect(blocked).toMatch(/^51: 막힘/);
  });
});
