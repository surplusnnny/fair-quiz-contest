// 생성: 2026-11-27 13:50 KST
// 거절 확인(TEST-PLAN 4장, T-D-01~18). publishable 키와 채점용 계정 로그인만 씀. secret 키는 읽지도 않음.
// 출력: 항목마다 `PASS/FAIL 이름 — status, code` 한 줄, 마지막에 합계. FAIL이 있으면 종료 코드 1.
// 시험 준비(대회·문항)도 채점용 계정으로 만들기 때문에 실행할 때마다 「[거절 확인]」 대회가 남음(scripts/cleanup-tests.mjs로 지움)
import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

// .env.local에서는 공개 값 2개만, .env.grader에서는 채점용 계정만 골라 읽음(SUPABASE_SECRET_KEY는 읽지 않음)
function pick(file, keys) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && keys.includes(m[1])) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}
const pub = pick('.env.local', ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']);
const WHO = ['SETTER1', 'SETTER2', 'PLAYER1', 'PLAYER2'];
const grader = pick('.env.grader', WHO.flatMap((w) => [`GRADER_${w}_EMAIL`, `GRADER_${w}_PASSWORD`]));
const url = pub.NEXT_PUBLIC_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = pub.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY 없음');
const APP = process.env.DENY_BASE_URL ?? 'https://fair-quiz-contest.vercel.app';

const ZERO = '00000000-0000-0000-0000-000000000000';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const anonClient = () => createClient(url, key, opts);
async function login(who) {
  const c = anonClient();
  const { error } = await c.auth.signInWithPassword({
    email: grader[`GRADER_${who}_EMAIL`],
    password: grader[`GRADER_${who}_PASSWORD`],
  });
  if (error) throw new Error(`${who} 로그인 실패: ${error.message}`);
  return c;
}

const results = [];
function record(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
}
const brief = (r) => {
  if (r?.error) return `${r.status ?? '-'}, ${r.error.code ?? '-'}${r.error.message?.startsWith('막힘') ? `, ${r.error.message}` : ''}`;
  return `${r?.status ?? '-'}, rows=${Array.isArray(r?.data) ? r.data.length : r?.data === null ? 'null' : typeof r?.data}`;
};
const isBlocked = (r) => r.error?.code === '42501' || (r.error?.message ?? '').startsWith('막힘');
const emptyOrDenied = (r) => r.error !== null || (Array.isArray(r.data) && r.data.length === 0);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const iso = (ms) => new Date(ms).toISOString();

const anon = anonClient();
const [s1, s2, p1, p2] = await Promise.all(WHO.map(login));

// ── 준비: 곧 시작하는 대회 X(문항 5개 승인), 시작 전 대회 Y(문항 1개) ──
const SRC = '서울은 대한민국의 수도이다.';
async function contestWith(c, title, startInMs, n) {
  const now = Date.now();
  const r = await c.rpc('qz_create_contest', { p_title: title, p_starts_at: iso(now + startInMs), p_ends_at: iso(now + startInMs + 7 * 60_000) });
  if (r.error) throw new Error(`준비 실패(대회): ${r.error.message}`);
  await c.rpc('qz_save_source', { p_contest_id: r.data, p_text: SRC });
  const qids = [];
  for (let i = 1; i <= n; i++) {
    const q = await c.rpc('qz_save_question', {
      p_contest_id: r.data, p_body: `거절 확인 문항 ${i}`, p_choices: [`서울${i}`, `부산${i}`, `대구${i}`, `광주${i}`],
      p_correct: 1, p_criterion: '', p_evidence: SRC, p_evidence_source: '교과서',
    });
    if (q.error) throw new Error(`준비 실패(문항): ${q.error.message}`);
    qids.push(q.data);
  }
  return { id: r.data, qids };
}
const stamp = new Date().toISOString().slice(0, 19);
const X = await contestWith(s1, `[거절 확인] 진행 ${stamp}`, 25_000, 5);
for (const q of X.qids) await s1.rpc('qz_approve_question', { p_id: q });
const Y = await contestWith(s1, `[거절 확인] 시작 전 ${stamp}`, 3600_000, 1);

// X가 시작될 때까지 기다림(서버 시각 기준)
{
  const { data } = await anon.rpc('qz_contest_info', { p_contest_id: X.id });
  const wait = new Date(data.starts_at).getTime() - new Date(data.server_now).getTime() + 1500;
  if (wait > 0) await sleep(wait);
}
const start = await p1.rpc('qz_start_attempt', { p_contest_id: X.id });
if (start.error) throw new Error(`준비 실패(응시 시작): ${start.error.message}`);
const aid = start.data;
const shown = (await p1.rpc('qz_get_attempt', { p_attempt_id: aid })).data.questions;
await p1.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: shown[0].question_id, p_shown_pos: 1 });

// ── T-D-01: anon으로 함수 호출(순위표·대회 정보 제외) ──
const ANON_FUNCS = {
  qz_set_role: { p_role: 'setter', p_display_name: 'x' },
  qz_create_contest: { p_title: 'x', p_starts_at: iso(Date.now() + 3600_000), p_ends_at: iso(Date.now() + 4000_000) },
  qz_update_contest: { p_id: X.id, p_title: 'x', p_starts_at: iso(Date.now() + 3600_000), p_ends_at: iso(Date.now() + 4000_000) },
  qz_save_source: { p_contest_id: Y.id, p_text: 'x' },
  qz_save_question: { p_contest_id: Y.id, p_body: 'x', p_choices: ['a', 'b', 'c', 'd'], p_correct: 1, p_criterion: '', p_evidence: '', p_evidence_source: '' },
  qz_update_question: { p_id: Y.qids[0], p_body: 'x', p_choices: ['a', 'b', 'c', 'd'], p_correct: 1, p_criterion: '', p_evidence: '', p_evidence_source: '' },
  qz_delete_question: { p_id: Y.qids[0] },
  qz_approve_question: { p_id: Y.qids[0] },
  qz_start_attempt: { p_contest_id: X.id },
  qz_get_attempt: { p_attempt_id: aid },
  qz_save_answer: { p_attempt_id: aid, p_question_id: shown[0].question_id, p_shown_pos: 2 },
  qz_submit: { p_attempt_id: aid },
  qz_record_leave: { p_attempt_id: aid },
  qz_my_result: { p_contest_id: X.id },
  qz_attempt_list: { p_contest_id: X.id },
  qz_ai_begin: { p_contest_id: Y.id },
  qz_ai_finish: { p_log_id: ZERO, p_model: 'x', p_status: 'ok', p_http_status: 200, p_duration_ms: 1, p_draft_count: 0 },
  qz_before_user_created: { event: { user: { email: 'a@example.com', app_metadata: { provider: 'email' } } } },
};
for (const [fn, args] of Object.entries(ANON_FUNCS)) {
  const r = await anon.rpc(fn, args);
  record(`T-D-01 anon rpc ${fn}`, isBlocked(r), brief(r));
}

// ── T-D-02: 도우미(private)는 노출되지 않음 ──
for (const fn of ['qz_norm', 'qz_approval_problem', 'qz_lock_own_contest_before_start', 'qz_perm']) {
  const r = await anon.rpc(fn, {});
  record(`T-D-02 anon rpc ${fn}`, r.status === 404, brief(r));
}

// ── T-D-03: anon·로그인 사용자로 7개 표에 insert/update/delete ──
const TABLES = {
  qz_profiles: ['user_id', { role: 'setter' }],
  qz_contests: ['id', { title: 'x' }],
  qz_contest_sources: ['contest_id', { source_text: 'x' }],
  qz_questions: ['id', { approved: true, correct_choice: 1 }],
  qz_attempts: ['id', { score: 100 }],
  qz_responses: ['attempt_id', { choice: 1 }],
  qz_ai_logs: ['id', { status: 'ok' }],
};
for (const [who, c] of [['anon', anon], ['player1', p1], ['setter1', s1]]) {
  for (const [t, [k, patch]] of Object.entries(TABLES)) {
    const i = await c.from(t).insert({});
    record(`T-D-03 ${who} insert ${t}`, i.error?.code === '42501', brief(i));
    const u = await c.from(t).update(patch).neq(k, ZERO).select();
    record(`T-D-03 ${who} update ${t}`, u.error?.code === '42501' || u.data?.length === 0, brief(u));
    const d = await c.from(t).delete().neq(k, ZERO).select();
    record(`T-D-03 ${who} delete ${t}`, d.error?.code === '42501' || d.data?.length === 0, brief(d));
  }
}

// ── T-D-04: 공개 전 정답 읽기(anon, 응시자, 다른 출제자) ──
for (const [who, c] of [['anon', anon], ['player1', p1], ['setter2', s2]]) {
  const r = await c.from('qz_questions').select('id, correct_choice, evidence, criterion').eq('contest_id', X.id);
  record(`T-D-04 ${who} qz_questions.correct_choice`, emptyOrDenied(r), brief(r));
}

// ── T-D-05: 응답 임베딩으로 정답 읽기 ──
{
  const r = await p1.from('qz_responses').select('*, qz_questions(*)').eq('attempt_id', aid);
  const leaked = (r.data ?? []).some((row) => row.qz_questions && row.qz_questions.correct_choice !== undefined);
  record('T-D-05 player1 qz_responses?select=*,qz_questions(*)', r.error !== null || !leaked, `${brief(r)}, embedded=${(r.data ?? []).map((x) => (x.qz_questions === null ? 'null' : 'row')).join('/') || '-'}`);
}

// ── T-D-06: 자료 읽기(응시자, 외부인) ──
for (const [who, c] of [['anon', anon], ['player1', p1]]) {
  const r = await c.from('qz_contest_sources').select('*').eq('contest_id', X.id);
  record(`T-D-06 ${who} qz_contest_sources`, emptyOrDenied(r), brief(r));
}

// ── T-D-07: 남의 응시·답 읽기 ──
{
  const a = await p2.from('qz_attempts').select('*').eq('id', aid);
  record('T-D-07 player2 qz_attempts(player1)', emptyOrDenied(a), brief(a));
  const r = await p2.from('qz_responses').select('*').eq('attempt_id', aid);
  record('T-D-07 player2 qz_responses(player1)', emptyOrDenied(r), brief(r));
}

// ── T-D-12: 남의 응시에 답 저장, 남의 이탈 횟수 늘리기 ──
{
  const s = await p2.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: shown[0].question_id, p_shown_pos: 2 });
  record('T-D-12 player2 qz_save_answer(player1 응시)', isBlocked(s), brief(s));
  const l = await p2.rpc('qz_record_leave', { p_attempt_id: aid });
  record('T-D-12 player2 qz_record_leave(player1 응시)', isBlocked(l), brief(l));
}

// ── T-D-13: 응시하지 않은 문항, shown_pos 0이나 5 ──
{
  const o = await p1.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: Y.qids[0], p_shown_pos: 1 });
  record('T-D-13 player1 다른 대회 문항에 답', isBlocked(o), brief(o));
  for (const pos of [0, 5]) {
    const r = await p1.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: shown[0].question_id, p_shown_pos: pos });
    record(`T-D-13 player1 shown_pos ${pos}`, isBlocked(r), brief(r));
  }
}

// ── T-D-10: 시작한 대회를 미래로 옮기기 ──
{
  const r = await s1.rpc('qz_update_contest', {
    p_id: X.id, p_title: '되살리기', p_starts_at: iso(Date.now() + 86400_000), p_ends_at: iso(Date.now() + 86400_000 + 600_000),
  });
  record('T-D-10 setter1 시작한 대회 시각 변경', isBlocked(r), brief(r));
}

// ── T-D-11: 문항을 다른 대회로 옮기기 ──
{
  const r = await s1.rpc('qz_update_question', {
    p_id: Y.qids[0], p_contest_id: X.id, p_body: '옮기기', p_choices: ['a', 'b', 'c', 'd'], p_correct: 1,
    p_criterion: '', p_evidence: SRC, p_evidence_source: '교과서',
  });
  const { data } = await s1.from('qz_questions').select('contest_id').eq('id', Y.qids[0]).single();
  record('T-D-11 setter1 qz_update_question(p_contest_id)', r.error !== null && data?.contest_id === Y.id, `${brief(r)}, contest_id ${data?.contest_id === Y.id ? '그대로' : '바뀜'}`);
}

// ── T-D-08: 동시 제출 2번 ──
{
  const rs = await Promise.all([p1.rpc('qz_submit', { p_attempt_id: aid }), p1.rpc('qz_submit', { p_attempt_id: aid })]);
  const ok = rs.filter((r) => r.error === null).length;
  record('T-D-08 player1 동시 제출 2번', ok === 1, `성공 ${ok}개, ${rs.map(brief).join(' / ')}`);
}

// ── T-D-09: 제출 뒤 답 저장 ──
{
  const r = await p1.rpc('qz_save_answer', { p_attempt_id: aid, p_question_id: shown[0].question_id, p_shown_pos: 2 });
  record('T-D-09 player1 제출 뒤 qz_save_answer', isBlocked(r), brief(r));
}

// ── T-D-14: 허용 목록 밖 이메일로 가입 ──
{
  const r = await anonClient().auth.signUp({ email: `deny-${Date.now()}@example.com`, password: 'x'.repeat(12) });
  record('T-D-14 anon signUp(허용 목록 밖)', r.error !== null && r.data.user === null, `${r.error?.status ?? '-'}, ${r.error?.message ?? '가입됨'}`);
}

// ── T-D-15: 응시자의 AI 호출, 출제자의 분당 4번째 호출 ──
{
  const p = await p1.rpc('qz_ai_begin', { p_contest_id: Y.id });
  record('T-D-15 player1 qz_ai_begin', isBlocked(p), brief(p));
  const Z = await contestWith(s2, `[거절 확인] AI 한도 ${stamp}`, 3600_000, 0);
  let blockedAt = 0;
  for (let i = 1; i <= 4; i++) {
    const r = await s2.rpc('qz_ai_begin', { p_contest_id: Z.id });
    if (r.error) { blockedAt = (r.error.message ?? '').startsWith('막힘') ? i : -1; break; }
    await s2.rpc('qz_ai_finish', { p_log_id: r.data, p_model: 'deny-check', p_status: 'empty', p_http_status: null, p_duration_ms: 0, p_draft_count: 0 });
  }
  record('T-D-15 setter2 1분 안 4번째 qz_ai_begin', blockedAt >= 1 && blockedAt <= 4, `막힌 호출 순번 ${blockedAt || '없음'}`);
}

// ── T-D-16: 콜백의 열린 리디렉션 ──
{
  const r = await fetch(`${APP}/auth/callback?next=//example.com`, { redirect: 'manual' });
  const loc = r.headers.get('location') ?? '';
  const host = loc ? new URL(loc, APP).host : '';
  record('T-D-16 /auth/callback?next=//example.com', host === new URL(APP).host, `${r.status}, location=${loc || '-'}`);
}

// ── T-D-17: 순위표·응시 목록에 이메일, user_id가 없음 ──
{
  const lb = await anon.rpc('qz_leaderboard', { p_contest_id: X.id });
  const keys = Object.keys(lb.data?.[0] ?? {}).sort().join(',');
  const text = JSON.stringify(lb.data ?? []);
  record('T-D-17 anon qz_leaderboard 열', !lb.error && keys === 'display_name,elapsed_sec,rank,score' && !/@|user_id|player_id/.test(text), `${brief(lb)}, 열=${keys || '-'}`);
  const al = await s1.rpc('qz_attempt_list', { p_contest_id: X.id });
  const k2 = Object.keys(al.data?.[0] ?? {}).sort().join(',');
  record('T-D-17 setter1 qz_attempt_list 열', !al.error && k2 === 'display_name,leave_count,score,status' && !/@|user_id|player_id/.test(JSON.stringify(al.data ?? [])), `${brief(al)}, 열=${k2 || '-'}`);
}

// ── T-D-18: anon으로 qz_ 표 읽기(대회 목록 말고는 빈 결과 또는 거절) ──
for (const t of Object.keys(TABLES).filter((x) => x !== 'qz_contests')) {
  const r = await anon.from(t).select('*').limit(1);
  record(`T-D-18 anon select ${t}`, emptyOrDenied(r), brief(r));
}

const fail = results.filter((x) => !x).length;
console.log(`합계: ${results.length}개 중 PASS ${results.length - fail}, FAIL ${fail}`);
process.exit(fail ? 1 : 0);
