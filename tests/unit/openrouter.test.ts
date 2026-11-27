// 생성: 2026-11-27 16:55 KST
// Task 11: 오픈라우터 호출(1차~3차 모델 순서, 모델마다 시간 제한, 전체 시간 제한, 형식 검사)
import { describe, it, expect } from 'vitest';
import { generateDrafts, parseDrafts } from '@/lib/ai/openrouter';

const DRAFT = {
  body: '서울의 인구는 약 몇 명인가?',
  choices: ['약 940만 명', '약 340만 명', '약 1300만 명', '약 50만 명'],
  correct: 1,
  criterion: '',
  evidence: '인구는 약 940만 명이다.',
  evidence_source: '통계청 2025',
};

const okBody = (content: string) => ({ choices: [{ message: { content } }] });

type Reply = { status?: number; json?: unknown; hang?: boolean };

/** 모델 이름마다 정해 둔 응답을 돌려주는 가짜 fetch. 불린 모델을 차례로 기록함 */
function fakeFetch(replies: Record<string, Reply>) {
  const called: string[] = [];
  const impl = (async (_url: string, init: RequestInit) => {
    const model = JSON.parse(String(init.body)).model as string;
    called.push(model);
    const r = replies[model] ?? { status: 500, json: {} };
    if (r.hang) {
      // 응답하지 않다가 abort되면 AbortError로 끝남
      return new Promise((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { impl, called };
}

const opts = (fetchImpl: typeof fetch, models = ['m1', 'm2', 'm3']) => ({
  models,
  perModelMs: 200,
  totalMs: 1000,
  fetchImpl,
  apiKey: 'test-key',
});

describe('parseDrafts', () => {
  it('코드 블록 안의 JSON 배열을 읽음', () => {
    const text = '여기 초안입니다.\n```json\n' + JSON.stringify([DRAFT]) + '\n```';
    expect(parseDrafts(text)).toEqual([DRAFT]);
  });
  it('{ questions: [...] } 꼴도 읽음', () => {
    expect(parseDrafts(JSON.stringify({ questions: [DRAFT] }))).toHaveLength(1);
  });
  it('선택지가 4개가 아니거나 정답이 범위 밖인 항목은 버리고, 남는 것이 없으면 throw', () => {
    expect(() => parseDrafts(JSON.stringify([{ ...DRAFT, choices: ['a', 'b'] }]))).toThrow();
    expect(() => parseDrafts(JSON.stringify([{ ...DRAFT, correct: 5 }]))).toThrow();
    expect(parseDrafts(JSON.stringify([DRAFT, { ...DRAFT, correct: 0 }]))).toHaveLength(1);
  });
  it('JSON이 아니면 throw', () => {
    expect(() => parseDrafts('죄송합니다. 만들 수 없습니다.')).toThrow();
  });
});

describe('falls back to next model on 429/empty/bad json/timeout', () => {
  it('429 → 다음 모델', async () => {
    const f = fakeFetch({ m1: { status: 429 }, m2: { json: okBody(JSON.stringify([DRAFT])) } });
    const r = await generateDrafts('자료', opts(f.impl));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.model).toBe('m2');
    expect(r.tries.map((t) => t.status)).toEqual(['http_error', 'ok']);
    expect(r.tries[0].http_status).toBe(429);
  });
  it('빈 응답 → 다음 모델', async () => {
    const f = fakeFetch({ m1: { json: okBody('') }, m2: { json: okBody(JSON.stringify([DRAFT])) } });
    const r = await generateDrafts('자료', opts(f.impl));
    expect(r.tries.map((t) => t.status)).toEqual(['empty', 'ok']);
  });
  it('형식 오류 → 다음 모델', async () => {
    const f = fakeFetch({ m1: { json: okBody('그냥 글') }, m2: { json: okBody(JSON.stringify([DRAFT])) } });
    const r = await generateDrafts('자료', opts(f.impl));
    expect(r.tries.map((t) => t.status)).toEqual(['bad_format', 'ok']);
  });
  it('시간 초과 → 다음 모델', async () => {
    const f = fakeFetch({ m1: { hang: true }, m2: { json: okBody(JSON.stringify([DRAFT])) } });
    const r = await generateDrafts('자료', opts(f.impl));
    expect(r.tries.map((t) => t.status)).toEqual(['timeout', 'ok']);
  });
});

describe('all fail returns ok:false with 3 tries', () => {
  it('세 모델 모두 실패', async () => {
    const f = fakeFetch({ m1: { status: 500 }, m2: { status: 429 }, m3: { json: okBody('') } });
    const r = await generateDrafts('자료', opts(f.impl));
    expect(r.ok).toBe(false);
    expect(r.tries).toHaveLength(3);
    expect(f.called).toEqual(['m1', 'm2', 'm3']);
  });
});

describe('stops within totalMs', () => {
  it('모든 모델이 응답하지 않아도 전체 시간 안에 끝남', async () => {
    const f = fakeFetch({ m1: { hang: true }, m2: { hang: true }, m3: { hang: true } });
    const t0 = Date.now();
    const r = await generateDrafts('자료', { ...opts(f.impl), perModelMs: 400, totalMs: 600 });
    const took = Date.now() - t0;
    expect(r.ok).toBe(false);
    expect(took).toBeLessThan(900);
    expect(r.tries.every((t) => t.status === 'timeout')).toBe(true);
  });
});

describe('rejects openrouter/free in models', () => {
  it('openrouter/free는 부르지 않음', async () => {
    const f = fakeFetch({ m2: { json: okBody(JSON.stringify([DRAFT])) } });
    const r = await generateDrafts('자료', opts(f.impl, ['openrouter/free', 'm2']));
    expect(f.called).toEqual(['m2']);
    expect(r.ok).toBe(true);
  });
  it('키가 없으면 부르지 않고 실패', async () => {
    const f = fakeFetch({ m1: { json: okBody(JSON.stringify([DRAFT])) } });
    const r = await generateDrafts('자료', { ...opts(f.impl), apiKey: '' });
    expect(r.ok).toBe(false);
    expect(f.called).toEqual([]);
  });
});
