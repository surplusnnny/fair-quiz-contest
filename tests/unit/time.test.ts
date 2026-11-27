// 생성: 2026-11-27 13:02 KST
// 공고 2.6.10: 채점 프로그램은 시각 칸에 한국 시각을 넣음. 서버(UTC)가 KST로 해석해야 함
import { describe, expect, it } from 'vitest';
import { formatKst, parseKstInput } from '@/lib/time';

describe('parseKstInput', () => {
  it('datetime-local 꼴(초 없음)을 KST로 읽음', () => {
    expect(parseKstInput('2026-12-15T09:00').toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
  it('초가 있는 꼴도 KST로 읽음', () => {
    expect(parseKstInput('2026-12-15T09:00:00').toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
  it('+09:00이 붙은 꼴은 그대로 읽음', () => {
    expect(parseKstInput('2026-12-15T09:00:00+09:00').toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
  it('Z가 붙은 꼴은 UTC로 읽음', () => {
    expect(parseKstInput('2026-12-15T00:00:00Z').toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
  it('형식이 틀리면 「막힘」으로 시작하는 오류', () => {
    expect(() => parseKstInput('12/15 9시')).toThrow(/^막힘/);
    expect(() => parseKstInput('')).toThrow(/^막힘/);
    expect(() => parseKstInput('2026-13-40T25:00')).toThrow(/^막힘/);
  });
});

describe('formatKst', () => {
  it('UTC 시각을 KST 「YYYY-MM-DD HH:mm」로 보임', () => {
    expect(formatKst('2026-12-15T00:00:00Z')).toBe('2026-12-15 09:00');
    expect(formatKst(new Date('2026-12-31T15:30:00Z'))).toBe('2027-01-01 00:30');
  });
});
