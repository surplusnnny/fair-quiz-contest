// 생성: 2026-11-27 14:47 KST
// qz_contest_info의 결과 형(DB 0004)과 상태 이름
export type ContestInfo = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  reveal_at: string;
  status: 'before' | 'running' | 'ended' | 'revealed';
  approved_count: number;
  is_setter: boolean;
  my_attempt: { id: string; submitted: boolean } | null;
  server_now: string;
};

export const STATUS_LABEL: Record<ContestInfo['status'], string> = {
  before: '시작 전',
  running: '진행 중',
  ended: '종료(정답 공개 전)',
  revealed: '종료(정답 공개됨)',
};
