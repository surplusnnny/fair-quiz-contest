// 생성: 2026-11-27 17:36 KST
// DB 깨우기(DESIGN 9.2): 공개 읽기 1건으로 DB를 건드림. 오류 내용은 밖으로 내보내지 않음

type HealthClient = {
  from(table: string): { select(cols: string): { limit(n: number): PromiseLike<{ error: unknown }> } };
};

export async function checkHealth(client: HealthClient): Promise<{ status: number; body: string }> {
  const { error } = await client.from('qz_contests').select('id').limit(1);
  return error ? { status: 503, body: 'error' } : { status: 200, body: 'ok' };
}
