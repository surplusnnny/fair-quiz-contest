// 생성: 2026-11-27 14:42 KST
// Task 7: 대회 개최·수정·정보(R3, R5, R7, C7)
import { describe, it, expect, afterAll } from 'vitest';
import { anon, admin, asGrader, shiftContest, type GraderKey } from './helpers';

const at = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();
const made: string[] = [];

afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

async function create(who: GraderKey, startIn: number, dur: number, title = '[시험] 대회') {
  const c = await asGrader(who);
  const r = await c.rpc('qz_create_contest', { p_title: title, p_starts_at: at(startIn), p_ends_at: at(startIn + dur) });
  if (typeof r.data === 'string') made.push(r.data);
  return r;
}

describe('player cannot create contest', () => {
  it('player1 → 막힘', async () => {
    const { error } = await create('player1', 3600, 600);
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
});

describe('anon cannot create contest', () => {
  it('anon → 오류', async () => {
    const { data, error } = await anon().rpc('qz_create_contest', {
      p_title: '[시험] anon',
      p_starts_at: at(3600),
      p_ends_at: at(4200),
    });
    expect(error).not.toBeNull();
    expect(data).toBeNull();
  });
});

describe('starts_at must be in the future', () => {
  it('1분 전 시작 → 막힘', async () => {
    const { error } = await create('setter1', -60, 600);
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
});

describe('duration bounds', () => {
  it('5분 59초 → 막힘', async () => {
    const { error } = await create('setter1', 3600, 359);
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
  it('6분 → 성공', async () => {
    const { data, error } = await create('setter1', 3600, 360);
    expect(error).toBeNull();
    expect(typeof data).toBe('string');
  });
  it('24시간 → 성공', async () => {
    const { error } = await create('setter1', 3600, 86400);
    expect(error).toBeNull();
  });
  it('24시간 1초 → 막힘', async () => {
    const { error } = await create('setter1', 3600, 86401);
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
});

describe('create also makes an empty source row', () => {
  it('setter1이 자기 대회의 자료 행 1개를 읽음', async () => {
    const { data: id } = await create('setter1', 3600, 600);
    const c = await asGrader('setter1');
    const { data, error } = await c.from('qz_contest_sources').select('contest_id, source_text').eq('contest_id', id);
    expect(error).toBeNull();
    expect(data).toEqual([{ contest_id: id, source_text: '' }]);
  });
});

describe('setter can update own contest before start', () => {
  it('setter1 제목·시각 수정 → 성공', async () => {
    const { data: id } = await create('setter1', 3600, 600);
    const c = await asGrader('setter1');
    const { error } = await c.rpc('qz_update_contest', {
      p_id: id,
      p_title: '[시험] 고친 제목',
      p_starts_at: at(7200),
      p_ends_at: at(7800),
    });
    expect(error).toBeNull();
    const { data } = await anon().from('qz_contests').select('title').eq('id', id).single();
    expect(data?.title).toBe('[시험] 고친 제목');
  });
});

describe('other setter cannot update', () => {
  it('setter2가 setter1의 대회 수정 → 막힘', async () => {
    const { data: id } = await create('setter1', 3600, 600);
    const c = await asGrader('setter2');
    const { error } = await c.rpc('qz_update_contest', {
      p_id: id,
      p_title: '[시험] 남의 대회',
      p_starts_at: at(3600),
      p_ends_at: at(4200),
    });
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
});

describe('started contest cannot be moved to the future', () => {
  it('시작한 대회의 시작을 내일로 → 막힘', async () => {
    const { data: id } = await create('setter1', 3600, 600);
    await shiftContest(id as string, -60, 600);
    const c = await asGrader('setter1');
    const { error } = await c.rpc('qz_update_contest', {
      p_id: id,
      p_title: '[시험] 되살리기',
      p_starts_at: at(86400),
      p_ends_at: at(86400 + 600),
    });
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
});

describe('contest_info works for anon', () => {
  it('시작 전 대회', async () => {
    const { data: id } = await create('setter1', 3600, 600);
    const { data, error } = await anon().rpc('qz_contest_info', { p_contest_id: id });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      id,
      status: 'before',
      approved_count: 0,
      is_setter: false,
      my_attempt: null,
    });
    expect(typeof data.server_now).toBe('string');
    expect(new Date(data.reveal_at).getTime() - new Date(data.ends_at).getTime()).toBe(5 * 60_000);
  });
  it('출제자 본인은 is_setter = true', async () => {
    const { data: id } = await create('setter1', 3600, 600);
    const c = await asGrader('setter1');
    const { data } = await c.rpc('qz_contest_info', { p_contest_id: id });
    expect(data?.is_setter).toBe(true);
  });
});
