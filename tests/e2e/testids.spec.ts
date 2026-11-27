// 생성: 2026-11-27 17:39 KST
// Task 13: 공고 2.6.11항 표지 점검 코드를 원문 그대로 화면마다 실행함
// ② 줄(공고에 없는 이름)이 「없음」이고, 그 화면에 있어야 할 표지가 ① 줄에 모두 있어야 함
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { admin, asGrader, shiftContest } from '../db/helpers';

const NOTICE = 'docs/공고/기말 과제 공고 261126.md';
const CHECK_JS = (() => {
  const text = readFileSync(NOTICE, 'utf8');
  const sec = text.slice(text.indexOf('#### 2.6.11'));
  const m = /```js\n([\s\S]*?)```/.exec(sec);
  if (!m) throw new Error('공고 2.6.11항 코드 블록을 찾지 못함');
  return m[1];
})();

const made: string[] = [];
const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
let A = ''; // 시작 전, setter1, 초안 1개와 승인 문항 1개
let B = ''; // 진행 중, player1이 제출함
let C = ''; // 진행 중, player1이 응시 중

async function contest(title: string, approved: number, draft: boolean): Promise<string> {
  const c = await asGrader('setter1');
  const { data: id, error } = await c.rpc('qz_create_contest', { p_title: title, p_starts_at: at(3600), p_ends_at: at(4200) });
  if (error) throw new Error(error.message);
  made.push(id as string);
  await c.rpc('qz_save_source', { p_contest_id: id, p_text: '서울은 대한민국의 수도이다.' });
  const save = (i: number) =>
    c.rpc('qz_save_question', {
      p_contest_id: id,
      p_body: `표지 점검 문항 ${i}`,
      p_choices: [`서울${i}`, `부산${i}`, `대구${i}`, `광주${i}`],
      p_correct: 1,
      p_criterion: '',
      p_evidence: '서울은 대한민국의 수도이다.',
      p_evidence_source: '교과서',
    });
  for (let i = 1; i <= approved; i++) await c.rpc('qz_approve_question', { p_id: (await save(i)).data });
  if (draft) await save(99);
  return id as string;
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  A = await contest(`[시험] 표지 A ${Date.now()}`, 1, true);
  B = await contest(`[시험] 표지 B ${Date.now()}`, 5, false);
  C = await contest(`[시험] 표지 C ${Date.now()}`, 5, false);
  await shiftContest(B, -10, 600);
  await shiftContest(C, -10, 600);
  const p1 = await asGrader('player1');
  const { data: b } = await p1.rpc('qz_start_attempt', { p_contest_id: B });
  await p1.rpc('qz_submit', { p_attempt_id: b });
  await p1.rpc('qz_start_attempt', { p_contest_id: C });
});

test.afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

async function check(page: Page, label: string, must: string[]) {
  const lines: string[] = [];
  const onConsole = (m: { text(): string }) => lines.push(m.text());
  page.on('console', onConsole);
  await page.evaluate(CHECK_JS);
  page.off('console', onConsole);
  const out = lines.find((l) => l.startsWith('①')) ?? '';
  console.log(`[${label}]\n${out}`);
  const [one, two] = out.split('\n');
  expect(two, `${label}: ② 줄`).toMatch(/: 없음$/);
  const present = one.replace(/^[^:]*:\s*/, '').split(', ');
  for (const t of [...must, 'build-sha', 'submitter']) expect(present, `${label}: ${t}`).toContain(t);
}

async function login(page: Page, who: 'SETTER1' | 'PLAYER1') {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env[`GRADER_${who}_EMAIL`] ?? '');
  await page.getByTestId('login-password').fill(process.env[`GRADER_${who}_PASSWORD`] ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();
}

test('비로그인 화면', async ({ page }) => {
  await page.goto('/');
  await check(page, '비로그인 /', ['contest-link']);
  await page.goto('/login');
  await check(page, '/login', ['login-email', 'login-password', 'login-submit', 'login-github']);
  await page.goto(`/contests/${B}`);
  await check(page, '비로그인 대회 화면', ['leaderboard-link']);
  await page.goto(`/contests/${B}/leaderboard`);
  await check(page, '비로그인 순위표', ['leaderboard-row', 'rank', 'name', 'score', 'elapsed']);
});

test('출제자 화면', async ({ page }) => {
  await login(page, 'SETTER1');
  await check(page, '출제자 /', ['contest-new', 'contest-link', 'logout']);
  await page.goto('/contests/new');
  await check(page, '/contests/new', ['contest-title', 'contest-starts', 'contest-ends', 'contest-save', 'source-text']);
  await page.goto(`/contests/${A}`);
  await check(page, '출제자 대회 화면', [
    'source-text', 'source-save', 'ai-draft', 'question-body', 'question-choice-1', 'question-choice-2',
    'question-choice-3', 'question-choice-4', 'question-correct', 'question-criterion', 'question-evidence',
    'question-evidence-source', 'question-save', 'question-approve', 'leaderboard-link',
  ]);
  await page.goto(`/contests/${B}/attempts`);
  await check(page, '응시 목록', ['leave-count']);
});

test('응시자 화면', async ({ page }) => {
  await login(page, 'PLAYER1');
  await page.goto(`/contests/${A}`);
  await check(page, '응시자 대회 화면(응시 전)', ['start-attempt', 'leaderboard-link']);
  await page.goto(`/contests/${C}/attempt`);
  await check(page, '응시 화면', ['attempt-question', 'answer-choice', 'submit-answers']);
  await page.goto(`/contests/${B}`);
  await check(page, '응시자 대회 화면(제출 뒤)', ['my-answers-link']);
  await page.goto(`/contests/${B}/my`);
  await check(page, '내 답안', ['my-answers', 'my-score', 'my-answer-row', 'my-choice']);
});
