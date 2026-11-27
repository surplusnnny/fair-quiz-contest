// 생성: 2026-11-27 13:02 KST
// 공고 2.6.9: build-sha는 NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA의 앞 7자리
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSha, SUBMITTER } from '@/lib/build-info';

afterEach(() => vi.unstubAllEnvs());

describe('buildSha', () => {
  it('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA의 앞 7자리', () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', '1234567890abc');
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abcdef1234567');
    expect(buildSha()).toBe('1234567');
  });
  it('없으면 VERCEL_GIT_COMMIT_SHA를 씀', () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', '');
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abcdef1234567');
    expect(buildSha()).toBe('abcdef1');
  });
  it('submitter는 학번 끝 4자리와 이름(공고 2.6.9, 3.2-12)', () => {
    expect(SUBMITTER).toBe('1296 박신우');
  });
  it('둘 다 없으면 local', () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', '');
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '');
    expect(buildSha()).toBe('local');
  });
});
