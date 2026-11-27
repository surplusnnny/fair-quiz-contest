// 생성: 2026-11-27 13:58 KST
// Task 5: 이메일 가입 제한, 채점용 계정, 역할 고정, 로그인 사용자의 표 직접 쓰기 금지(R1, R20, Q1)
import { describe, it, expect, afterAll } from 'vitest';
import { anon, admin, asGrader, graderId, type GraderKey } from './helpers';

const ZERO = '00000000-0000-0000-0000-000000000000';
const DENIED = '42501';

// 공고 4.2절 표
const EXPECTED: Record<GraderKey, { role: string; name: string }> = {
  setter1: { role: 'setter', name: '출제자1' },
  setter2: { role: 'setter', name: '출제자2' },
  player1: { role: 'player', name: '응시자1' },
  player2: { role: 'player', name: '응시자2' },
  player3: { role: 'player', name: '응시자3' },
};
const KEYS = Object.keys(EXPECTED) as GraderKey[];

describe('email signup outside allowlist is rejected', () => {
  let created: string | null = null;
  afterAll(async () => {
    // 거절되지 않아 계정이 생겼다면 지움(시험 실패와 별개로 흔적을 남기지 않음)
    if (created) await admin().auth.admin.deleteUser(created);
  });

  it('signUp', async () => {
    const { data, error } = await anon().auth.signUp({
      email: `random-${Date.now()}@example.com`,
      password: 'x'.repeat(12),
    });
    created = data.user?.id ?? null;
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });
});

describe('grader accounts can log in', () => {
  for (const k of KEYS) {
    it(k, async () => {
      await expect(asGrader(k)).resolves.toBeTruthy();
    });
  }
});

describe('grader profiles have fixed roles and names', () => {
  for (const k of KEYS) {
    it(k, async () => {
      const c = await asGrader(k);
      const { data, error } = await c.from('qz_profiles').select('user_id, role, display_name');
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data![0]).toEqual({ user_id: await graderId(k), role: EXPECTED[k].role, display_name: EXPECTED[k].name });
    });
  }
});

describe('role cannot be changed', () => {
  it('setter1 qz_set_role → 막힘', async () => {
    const c = await asGrader('setter1');
    const { error } = await c.rpc('qz_set_role', { p_role: 'player', p_display_name: 'x' });
    expect(error?.message ?? '').toMatch(/^막힘/);
  });
});

describe('profile update is denied', () => {
  it('player1 update role', async () => {
    const c = await asGrader('player1');
    const id = await graderId('player1');
    const { data, error } = await c.from('qz_profiles').update({ role: 'setter' }).eq('user_id', id).select();
    expect(error !== null || data?.length === 0).toBe(true);
    const again = await c.from('qz_profiles').select('role').eq('user_id', id).single();
    expect(again.data?.role).toBe('player');
  });
});

// Task 4에서 옮겨 온 시험(ledger Pre-flight Ruling)
const TABLES: Record<string, { key: string; patch: Record<string, unknown> }> = {
  qz_profiles: { key: 'user_id', patch: { role: 'setter' } },
  qz_contests: { key: 'id', patch: { title: 'x' } },
  qz_contest_sources: { key: 'contest_id', patch: { source_text: 'x' } },
  qz_questions: { key: 'id', patch: { approved: true, correct_choice: 1 } },
  qz_attempts: { key: 'id', patch: { score: 100 } },
  qz_responses: { key: 'attempt_id', patch: { choice: 1 } },
  qz_ai_logs: { key: 'id', patch: { status: 'ok' } },
};

describe('authenticated cannot write any qz table', () => {
  for (const who of ['player1', 'setter1'] as const) {
    for (const [t, { key, patch }] of Object.entries(TABLES)) {
      it(`${who} ${t}: insert`, async () => {
        const c = await asGrader(who);
        const { error } = await c.from(t).insert({});
        expect(error?.code).toBe(DENIED);
      });
      it(`${who} ${t}: update`, async () => {
        const c = await asGrader(who);
        // 모든 행을 겨냥함(ZERO가 아닌 행 전부)
        const { data, error } = await c.from(t).update(patch).neq(key, ZERO).select();
        expect(error?.code === DENIED || data?.length === 0).toBe(true);
      });
      it(`${who} ${t}: delete`, async () => {
        const c = await asGrader(who);
        const { data, error } = await c.from(t).delete().neq(key, ZERO).select();
        expect(error?.code === DENIED || data?.length === 0).toBe(true);
      });
    }
  }
});
