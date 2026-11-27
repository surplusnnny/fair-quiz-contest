// 생성: 2026-11-27 13:02 KST
// DESIGN 7.1.2: 모든 실패는 「막힘: 이유」로 보이고, DB 오류 문구를 그대로 보이지 않음
import { describe, expect, it } from 'vitest';
import { toBlocked } from '@/lib/result';

describe('toBlocked', () => {
  it('「막힘」으로 시작하는 메시지는 그대로 둠', () => {
    expect(toBlocked(new Error('막힘: 이미 냈음'))).toBe('막힘: 이미 냈음');
  });
  it('Supabase 오류 객체의 message도 같은 규칙', () => {
    expect(toBlocked({ message: '막힘: 시작 시각이 지남', code: 'P0001' })).toBe('막힘: 시작 시각이 지남');
  });
  it('DB 내부 오류 문구는 감춤', () => {
    expect(toBlocked(new Error('duplicate key value violates unique constraint'))).toBe(
      '막힘: 요청을 처리하지 못했습니다',
    );
    expect(toBlocked({ message: 'permission denied for function qz_submit' })).toBe(
      '막힘: 요청을 처리하지 못했습니다',
    );
  });
  it('알 수 없는 값도 「막힘」', () => {
    expect(toBlocked(undefined)).toBe('막힘: 요청을 처리하지 못했습니다');
    expect(toBlocked('network')).toBe('막힘: 요청을 처리하지 못했습니다');
  });
});
