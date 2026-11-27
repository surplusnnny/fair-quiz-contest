// 생성: 2026-11-27 13:02 KST
// 결과 문구(result): 모든 실패는 「막힘: 이유」로 보임(공고 2.6.6, DESIGN 7.1.2)

const FALLBACK = '막힘: 요청을 처리하지 못했습니다';

/** DB 함수가 던진 「막힘: …」은 그대로, 그 밖의 오류 문구는 감춤 */
export function toBlocked(err: unknown): string {
  const message =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message: unknown }).message)
      : '';
  return message.startsWith('막힘') ? message : FALLBACK;
}
