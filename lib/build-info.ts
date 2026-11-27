// 생성: 2026-11-27 13:02 KST
// 화면 아래 정보(공고 2.6.9): build-sha와 submitter

/** 배포한 커밋 번호의 앞 7자리. 로컬에서는 'local' */
export function buildSha(): string {
  const sha = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || '';
  return sha ? sha.slice(0, 7) : 'local';
}

/** 제출자 학번 끝 4자리와 이름(공고 2.6.9). 학번은 사용자에게 받아 채움 */
export const SUBMITTER = '0000 박신우';
