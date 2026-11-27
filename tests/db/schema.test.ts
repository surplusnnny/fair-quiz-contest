// 생성: 2026-11-27 13:50 KST
// Task 4: 표, 제약, RLS, 테이블 권한(DESIGN 4.1, 5.1, 5.2절)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { anon, admin } from './helpers';

const ZERO = '00000000-0000-0000-0000-000000000000';

// 표마다: 걸러 낼 열, 바꿔 볼 열
const TABLES: Record<string, { key: string; patch: Record<string, unknown> }> = {
  qz_profiles: { key: 'user_id', patch: { role: 'setter' } },
  qz_contests: { key: 'id', patch: { title: 'x' } },
  qz_contest_sources: { key: 'contest_id', patch: { source_text: 'x' } },
  qz_questions: { key: 'id', patch: { approved: true, correct_choice: 1 } },
  qz_attempts: { key: 'id', patch: { score: 100 } },
  qz_responses: { key: 'attempt_id', patch: { choice: 1 } },
  qz_ai_logs: { key: 'id', patch: { status: 'ok' } },
};

// 42501 = 권한 없음(permission denied 또는 RLS 위반). 표가 없을 때의 오류(PGRST205)와 구별함
const DENIED = '42501';

describe('anon cannot insert/update/delete any qz table', () => {
  for (const [t, { key, patch }] of Object.entries(TABLES)) {
    it(`${t}: insert`, async () => {
      const { error } = await anon().from(t).insert({});
      expect(error?.code).toBe(DENIED);
    });
    it(`${t}: update`, async () => {
      const { error } = await anon().from(t).update(patch).eq(key, ZERO);
      expect(error?.code).toBe(DENIED);
    });
    it(`${t}: delete`, async () => {
      const { error } = await anon().from(t).delete().eq(key, ZERO);
      expect(error?.code).toBe(DENIED);
    });
  }
});

// `authenticated cannot write any qz table`은 Task 5(채점용 계정 생성 뒤)로 옮김(ledger Pre-flight Ruling)

describe('anon cannot read questions/sources/attempts/responses/profiles/ai_logs', () => {
  for (const t of ['qz_questions', 'qz_contest_sources', 'qz_attempts', 'qz_responses', 'qz_profiles', 'qz_ai_logs']) {
    it(t, async () => {
      const { data, error } = await anon().from(t).select('*');
      // 빈 배열이거나 권한 오류여야 함. 표가 없다는 오류는 통과로 치지 않음
      if (error) expect(error.code).toBe(DENIED);
      else expect(data).toEqual([]);
    });
  }
});

describe('anon can read qz_contests', () => {
  it('select', async () => {
    const { error } = await anon().from('qz_contests').select('id, title, starts_at, ends_at');
    expect(error).toBeNull();
  });
});

describe('qz_norm is not callable via rpc', () => {
  it('anon rpc', async () => {
    const { error } = await anon().rpc('qz_norm', { p: ' a  b ' });
    expect(error).not.toBeNull();
  });
});

describe('contest duration check', () => {
  let userId = '';

  beforeAll(async () => {
    const a = admin();
    const { data, error } = await a.auth.admin.createUser({
      email: `qz-schema-test-${Date.now()}@example.com`,
      password: crypto.randomUUID(),
      email_confirm: true,
    });
    if (error) throw new Error(`시험용 사용자 생성 실패: ${error.message}`);
    userId = data.user.id;
    const p = await a.from('qz_profiles').insert({ user_id: userId, display_name: '시험 출제자', role: 'setter' });
    if (p.error) throw new Error(`시험용 프로필 생성 실패: ${p.error.message}`);
  });

  afterAll(async () => {
    if (!userId) return;
    const a = admin();
    await a.from('qz_contests').delete().eq('setter_id', userId);
    await a.auth.admin.deleteUser(userId);
  });

  const start = Date.now() + 24 * 3600_000;
  const insert = (sec: number) =>
    admin()
      .from('qz_contests')
      .insert({
        setter_id: userId,
        title: `길이 ${sec}초`,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(start + sec * 1000).toISOString(),
      });

  it('5분 59초는 제약 위반', async () => {
    const { error } = await insert(5 * 60 + 59);
    expect(error?.code).toBe('23514');
  });
  it('6분은 성공', async () => {
    const { error } = await insert(6 * 60);
    expect(error).toBeNull();
  });
  it('24시간은 성공', async () => {
    const { error } = await insert(24 * 3600);
    expect(error).toBeNull();
  });
  it('24시간 1초는 제약 위반', async () => {
    const { error } = await insert(24 * 3600 + 1);
    expect(error?.code).toBe('23514');
  });
});
