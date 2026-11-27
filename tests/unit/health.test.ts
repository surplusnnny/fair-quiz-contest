// 생성: 2026-11-27 17:35 KST
// Task 12: DB 깨우기(DESIGN 9.2). /api/health가 qz_contests를 1건 읽고 ok를 돌려줌
import { describe, it, expect } from 'vitest';
import { checkHealth } from '@/lib/health';

function fakeClient(result: { error: unknown }) {
  const calls: string[] = [];
  const client = {
    from(table: string) {
      calls.push(`from:${table}`);
      return {
        select(cols: string) {
          calls.push(`select:${cols}`);
          return {
            limit(n: number) {
              calls.push(`limit:${n}`);
              return Promise.resolve({ data: [], ...result });
            },
          };
        },
      };
    },
  };
  return { client, calls };
}

describe('health returns ok and touches db', () => {
  it('qz_contests를 1건 읽고 ok', async () => {
    const f = fakeClient({ error: null });
    const r = await checkHealth(f.client);
    expect(f.calls).toEqual(['from:qz_contests', 'select:id', 'limit:1']);
    expect(r).toEqual({ status: 200, body: 'ok' });
  });
  it('DB 오류면 503', async () => {
    const f = fakeClient({ error: { message: 'down' } });
    const r = await checkHealth(f.client);
    expect(r.status).toBe(503);
    expect(r.body).not.toContain('down'); // 오류 내용을 밖으로 내보내지 않음
  });
});
