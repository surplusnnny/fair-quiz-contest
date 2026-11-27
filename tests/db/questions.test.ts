// 생성: 2026-11-27 15:05 KST
// Task 8: 자료, 문항, 승인 검사(R3, R4, R7, R16, R21, C2~C4, C8)
import { describe, it, expect, afterAll } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { admin, asGrader, shiftContest } from './helpers';

const S = '서울은 대한민국의 수도이다.\n  인구는 약 940만 명이다.';
const at = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();
const made: string[] = [];

afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

type Q = {
  body?: string;
  choices?: string[];
  correct?: number;
  criterion?: string;
  evidence?: string;
  evidence_source?: string;
};

const GOOD: Required<Q> = {
  body: '서울의 인구는 약 몇 명인가?',
  choices: ['약 940만 명', '약 340만 명', '약 1300만 명', '약 50만 명'],
  correct: 1,
  criterion: '',
  evidence: '인구는   약 940만 명이다.',
  evidence_source: '통계청 2025',
};

async function newContest(source: string | null = S): Promise<string> {
  const c = await asGrader('setter1');
  const { data, error } = await c.rpc('qz_create_contest', {
    p_title: '[시험] 문항',
    p_starts_at: at(3600),
    p_ends_at: at(4200),
  });
  if (error) throw new Error(`대회 생성 실패: ${error.message}`);
  made.push(data as string);
  if (source !== null) {
    const r = await c.rpc('qz_save_source', { p_contest_id: data, p_text: source });
    if (r.error) throw new Error(`자료 저장 실패: ${r.error.message}`);
  }
  return data as string;
}

function saveQ(c: SupabaseClient, contestId: string, q: Q = {}) {
  const v = { ...GOOD, ...q };
  return c.rpc('qz_save_question', {
    p_contest_id: contestId,
    p_body: v.body,
    p_choices: v.choices,
    p_correct: v.correct,
    p_criterion: v.criterion,
    p_evidence: v.evidence,
    p_evidence_source: v.evidence_source,
  });
}

async function saveAndApprove(contestId: string, q: Q = {}) {
  const c = await asGrader('setter1');
  const s = await saveQ(c, contestId, q);
  if (s.error) return { id: null, error: s.error };
  const a = await c.rpc('qz_approve_question', { p_id: s.data });
  return { id: s.data as string, error: a.error };
}

async function isApproved(id: string): Promise<boolean> {
  const c = await asGrader('setter1');
  const { data } = await c.from('qz_questions').select('approved').eq('id', id).single();
  return data?.approved === true;
}

const blocked = (e: { message?: string } | null) => expect(e?.message ?? '').toMatch(/^막힘/);

describe('approve ok', () => {
  it('근거의 공백이 여러 개여도 승인됨', async () => {
    const id = await newContest();
    const { id: qid, error } = await saveAndApprove(id);
    expect(error).toBeNull();
    expect(await isApproved(qid!)).toBe(true);
  });
});

describe('evidence not in source', () => {
  it('막힘', async () => {
    const id = await newContest();
    blocked((await saveAndApprove(id, { evidence: '부산은 항구 도시이다.' })).error);
  });
});

describe('empty source blocks approval', () => {
  it('자료가 비어 있으면 막힘', async () => {
    const id = await newContest(null);
    blocked((await saveAndApprove(id)).error);
  });
});

describe('superlative needs criterion', () => {
  it('본문에 「가장」, 기준 없음 → 막힘', async () => {
    const id = await newContest();
    blocked((await saveAndApprove(id, { body: '가장 큰 도시는?' })).error);
  });
  it('선택지에 「최초」, 기준 없음 → 막힘', async () => {
    const id = await newContest();
    blocked((await saveAndApprove(id, { choices: ['최초의 수도', 'B', 'C', 'D'] })).error);
  });
  it('기준을 넣으면 승인됨', async () => {
    const id = await newContest();
    const { error } = await saveAndApprove(id, { body: '가장 큰 도시는?', criterion: '2025년 인구 기준' });
    expect(error).toBeNull();
  });
});

describe('empty evidence_source', () => {
  it('출처가 공백뿐이면 막힘', async () => {
    const id = await newContest();
    blocked((await saveAndApprove(id, { evidence_source: '   ' })).error);
  });
});

describe('duplicate choices', () => {
  it("['A','a ','B','C'] → 막힘", async () => {
    const id = await newContest();
    blocked((await saveAndApprove(id, { choices: ['A', 'a ', 'B', 'C'] })).error);
  });
  it('빈 선택지 → 막힘', async () => {
    const id = await newContest();
    blocked((await saveAndApprove(id, { choices: ['A', '  ', 'B', 'C'] })).error);
  });
});

describe('player cannot read qz_questions', () => {
  it('player1과 setter2는 정답을 읽지 못함', async () => {
    const id = await newContest();
    const { error } = await saveAndApprove(id);
    expect(error).toBeNull();
    for (const who of ['player1', 'setter2'] as const) {
      const c = await asGrader(who);
      const q = await c.from('qz_questions').select('*').eq('contest_id', id);
      expect(q.error !== null || q.data?.length === 0).toBe(true);
      // 자기 답은 읽을 수 있어도, 임베딩한 문항(정답 포함)은 비어 있어야 함
      const r = await c.from('qz_responses').select('*, qz_questions(*)');
      expect(r.error !== null || (r.data ?? []).every((row) => row.qz_questions === null)).toBe(true);
      const s = await c.from('qz_contest_sources').select('*').eq('contest_id', id);
      expect(s.error !== null || s.data?.length === 0).toBe(true);
    }
  });
});

describe('other setter cannot save/approve', () => {
  it('setter2 → 막힘', async () => {
    const id = await newContest();
    const s1 = await asGrader('setter1');
    const { data: qid } = await saveQ(s1, id);
    const s2 = await asGrader('setter2');
    blocked((await saveQ(s2, id)).error);
    blocked((await s2.rpc('qz_approve_question', { p_id: qid })).error);
    blocked((await s2.rpc('qz_save_source', { p_contest_id: id, p_text: 'x' })).error);
    blocked((await s2.rpc('qz_delete_question', { p_id: qid })).error);
  });
});

describe('after start: save/update/delete/approve/source are blocked', () => {
  it('다섯 함수 모두 막힘', async () => {
    const id = await newContest();
    const c = await asGrader('setter1');
    const { data: qid } = await saveQ(c, id);
    await shiftContest(id, -60, 600);
    blocked((await saveQ(c, id)).error);
    blocked(
      (
        await c.rpc('qz_update_question', {
          p_id: qid,
          p_body: '고친 본문',
          p_choices: GOOD.choices,
          p_correct: 2,
          p_criterion: '',
          p_evidence: GOOD.evidence,
          p_evidence_source: GOOD.evidence_source,
        })
      ).error,
    );
    blocked((await c.rpc('qz_delete_question', { p_id: qid })).error);
    blocked((await c.rpc('qz_approve_question', { p_id: qid })).error);
    blocked((await c.rpc('qz_save_source', { p_contest_id: id, p_text: S })).error);
  });
});

describe('update cannot move question', () => {
  it('contest_id 인자를 넣으면 호출 오류', async () => {
    const id = await newContest();
    const other = await newContest();
    const c = await asGrader('setter1');
    const { data: qid } = await saveQ(c, id);
    const { error } = await c.rpc('qz_update_question', {
      p_id: qid,
      p_contest_id: other,
      p_body: '옮기기',
      p_choices: GOOD.choices,
      p_correct: 1,
      p_criterion: '',
      p_evidence: GOOD.evidence,
      p_evidence_source: GOOD.evidence_source,
    });
    expect(error).not.toBeNull();
    const { data } = await c.from('qz_questions').select('contest_id').eq('id', qid).single();
    expect(data?.contest_id).toBe(id);
  });
});

describe('editing approved question returns it to draft', () => {
  it('승인 → 수정 → 초안', async () => {
    const id = await newContest();
    const { id: qid } = await saveAndApprove(id);
    expect(await isApproved(qid!)).toBe(true);
    const c = await asGrader('setter1');
    const { error } = await c.rpc('qz_update_question', {
      p_id: qid,
      p_body: '고친 본문',
      p_choices: GOOD.choices,
      p_correct: 1,
      p_criterion: '',
      p_evidence: GOOD.evidence,
      p_evidence_source: GOOD.evidence_source,
    });
    expect(error).toBeNull();
    expect(await isApproved(qid!)).toBe(false);
  });
});

describe('source change revokes approval when evidence disappears', () => {
  it('근거가 없는 새 자료 → 초안으로', async () => {
    const id = await newContest();
    const { id: qid } = await saveAndApprove(id);
    expect(await isApproved(qid!)).toBe(true);
    const c = await asGrader('setter1');
    const { error } = await c.rpc('qz_save_source', { p_contest_id: id, p_text: '부산은 항구 도시이다.' });
    expect(error).toBeNull();
    expect(await isApproved(qid!)).toBe(false);
  });
  it('근거가 남아 있는 새 자료 → 승인 유지', async () => {
    const id = await newContest();
    const { id: qid } = await saveAndApprove(id);
    const c = await asGrader('setter1');
    await c.rpc('qz_save_source', { p_contest_id: id, p_text: `${S}\n부산은 항구 도시이다.` });
    expect(await isApproved(qid!)).toBe(true);
  });
});

describe('21 approvals allowed', () => {
  it('승인 21개 성공(C8: 개수는 응시 시작 때만 검사)', async () => {
    const id = await newContest();
    for (let i = 1; i <= 21; i++) {
      const { error } = await saveAndApprove(id, { body: `서울의 인구는? (${i})` });
      expect(error).toBeNull();
    }
    const c = await asGrader('setter1');
    const { data } = await c.rpc('qz_contest_info', { p_contest_id: id });
    expect(data?.approved_count).toBe(21);
  });
});
