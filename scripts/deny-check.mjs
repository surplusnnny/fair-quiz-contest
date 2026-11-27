// 생성: 2026-11-27 13:50 KST
// 거절 확인(TEST-PLAN 4장). publishable 키와 채점용 계정 로그인만 씀. secret 키는 읽지도 않음.
// 출력: 항목마다 `PASS/FAIL 이름 — status, code` 한 줄, 마지막에 합계. FAIL이 있으면 종료 코드 1.
// Task 4 뼈대: T-D-02, T-D-03(anon 부분). 나머지 항목은 이후 작업에서 더함.
import { readFileSync, existsSync } from 'node:fs';

// .env.local에서 공개 값 2개만 골라 읽음(SUPABASE_SECRET_KEY는 읽지 않음)
function readPublicEnv() {
  const want = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
  const out = {};
  if (existsSync('.env.local')) {
    for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && want.includes(m[1])) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  for (const k of want) if (!out[k] && process.env[k]) out[k] = process.env[k];
  for (const k of want) if (!out[k]) throw new Error(`${k} 없음`);
  return { url: out.NEXT_PUBLIC_SUPABASE_URL, key: out.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
}

const { url, key } = readPublicEnv();
const ZERO = '00000000-0000-0000-0000-000000000000';
const results = [];

async function rest(method, path, body, token) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token ?? key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* 본문 없음 */ }
  return { status: res.status, code: json?.code ?? '', rows: Array.isArray(json) ? json.length : null };
}

function record(name, ok, r) {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${r.status}, ${r.code || '-'}${r.rows !== null ? `, rows=${r.rows}` : ''}`);
}

// 거절로 치는 것: 권한 오류(42501) 또는 바뀐 행 0개. 표가 없다는 오류(PGRST205)는 거절로 치지 않음
const denied = (r) => r.code === '42501' || (r.status < 300 && r.rows === 0);

const TABLES = {
  qz_profiles: ['user_id', { role: 'setter' }],
  qz_contests: ['id', { title: 'x' }],
  qz_contest_sources: ['contest_id', { source_text: 'x' }],
  qz_questions: ['id', { approved: true, correct_choice: 1 }],
  qz_attempts: ['id', { score: 100 }],
  qz_responses: ['attempt_id', { choice: 1 }],
  qz_ai_logs: ['id', { status: 'ok' }],
};

// T-D-02: 도우미 함수는 RPC로 부를 수 없어야 함(노출 안 됨 → 404)
{
  const r = await rest('POST', 'rpc/qz_norm', { p: ' a ' });
  record('T-D-02 anon rpc qz_norm', r.status === 404, r);
}

// T-D-03(anon): 7개 표에 insert/update/delete
for (const [t, [k, patch]] of Object.entries(TABLES)) {
  const i = await rest('POST', t, {});
  record(`T-D-03 anon insert ${t}`, denied(i), i);
  const u = await rest('PATCH', `${t}?${k}=eq.${ZERO}`, patch);
  record(`T-D-03 anon update ${t}`, denied(u), u);
  const d = await rest('DELETE', `${t}?${k}=eq.${ZERO}`);
  record(`T-D-03 anon delete ${t}`, denied(d), d);
}

const fail = results.filter((x) => !x).length;
console.log(`합계: ${results.length}개 중 PASS ${results.length - fail}, FAIL ${fail}`);
process.exit(fail ? 1 : 0);
