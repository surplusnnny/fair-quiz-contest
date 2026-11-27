// 생성: 2026-11-27 18:12 KST
// AI 초안을 시작하지 못했을 때의 result 문구(공고 2.5-2, 3.1.1 ⑧)
// 호출 한도에 걸린 것은 AI 초안 「실패」로 보고 손 입력 칸을 안내함. 권한·시작 뒤 같은 규칙 위반은 「막힘」
import { toBlocked } from '@/lib/result';

export const AI_FAIL = '실패: AI 초안을 만들지 못했습니다. 아래 칸에 문항을 직접 넣어 주세요.';

export function aiBeginMessage(err: unknown): string {
  const blocked = toBlocked(err);
  if (/번까지 만들 수 있음|한도를 다 썼음/.test(blocked)) {
    return `실패: AI 호출 한도에 걸려 초안을 만들지 못했습니다(${blocked.replace(/^막힘:\s*/, '')}). 아래 칸에 문항을 직접 넣어 주세요.`;
  }
  return blocked;
}
