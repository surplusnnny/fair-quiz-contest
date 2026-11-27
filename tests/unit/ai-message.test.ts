// 생성: 2026-11-27 18:12 KST
// AI 초안을 시작하지 못했을 때의 result 문구: 호출 한도는 「실패」(공고 3.1.1 ⑧, 2.6.4), 권한·시작 뒤는 「막힘」
import { describe, it, expect } from 'vitest';
import { aiBeginMessage } from '@/lib/ai/messages';

describe('aiBeginMessage', () => {
  it('분당·하루·앱 전체 한도는 「실패」와 손 입력 안내', () => {
    for (const m of [
      '막힘: AI 초안은 1분에 3번까지 만들 수 있음',
      '막힘: AI 초안은 하루에 30번까지 만들 수 있음',
      '막힘: 오늘은 앱 전체의 AI 초안 한도를 다 썼음',
    ]) {
      const r = aiBeginMessage({ message: m });
      expect(r).toMatch(/^실패/);
      expect(r).toContain('직접');
    }
  });
  it('권한이나 시작 뒤는 「막힘」 그대로', () => {
    expect(aiBeginMessage({ message: '막힘: 대회가 시작되어 고칠 수 없음' })).toBe('막힘: 대회가 시작되어 고칠 수 없음');
    expect(aiBeginMessage({ message: '막힘: 출제자만 할 수 있음' })).toBe('막힘: 출제자만 할 수 있음');
  });
  it('그 밖의 오류는 감춘 「막힘」', () => {
    expect(aiBeginMessage({ message: 'permission denied for function' })).toMatch(/^막힘/);
    expect(aiBeginMessage(null)).toMatch(/^막힘/);
  });
});
