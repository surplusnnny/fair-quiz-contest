// 생성: 2026-11-27 17:41 KST
// Task 13: 공고 3.1.1항 기본 기능 ①~⑧을 채점 프로그램처럼 표지(data-testid)만으로 실행함
// 대회 준비(문항 5개 승인, 시작 상태로 옮기기)만 API와 admin으로 하고, 확인하는 동작은 모두 화면에서 함
import { test, expect, type Page } from '@playwright/test';
import { admin, asGrader, shiftContest } from '../db/helpers';

const made: string[] = [];
const titles: string[] = [];
test.afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
  if (titles.length) await admin().from('qz_contests').delete().in('title', titles);
});

const day = () => new Date(Date.now() + 9 * 3600_000 + 24 * 3600_000).toISOString().slice(0, 10);
const SOURCE = '서울은 대한민국의 수도이다. 서울의 인구는 약 940만 명이다.';

async function login(page: Page, who: 'SETTER1' | 'PLAYER1') {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env[`GRADER_${who}_EMAIL`] ?? '');
  await page.getByTestId('login-password').fill(process.env[`GRADER_${who}_PASSWORD`] ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();
}

async function newContestByUi(page: Page): Promise<string> {
  const title = `[시험] 채점 흐름 ${Date.now()}`;
  titles.push(title);
  await page.goto('/');
  await page.getByTestId('contest-new').click();
  await page.getByTestId('contest-title').fill(title);
  await page.getByTestId('contest-starts').fill(`${day()}T09:00`);
  await page.getByTestId('contest-ends').fill(`${day()}T10:00`);
  await page.getByTestId('contest-save').click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  return title;
}

/** 승인 문항 5개, 진행 중인 대회(준비만 API로) */
async function runningContest(): Promise<{ id: string; title: string }> {
  const c = await asGrader('setter1');
  const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
  const title = `[시험] 채점 응시 ${Date.now()}`;
  const { data: id } = await c.rpc('qz_create_contest', { p_title: title, p_starts_at: at(3600), p_ends_at: at(4200) });
  made.push(id as string);
  await c.rpc('qz_save_source', { p_contest_id: id, p_text: SOURCE });
  for (let i = 1; i <= 5; i++) {
    const q = await c.rpc('qz_save_question', {
      p_contest_id: id,
      p_body: `문항 ${i}: 대한민국의 수도는?`,
      p_choices: [`서울${i}`, `부산${i}`, `대구${i}`, `광주${i}`],
      p_correct: 1,
      p_criterion: '',
      p_evidence: '서울은 대한민국의 수도이다.',
      p_evidence_source: '교과서',
    });
    await c.rpc('qz_approve_question', { p_id: q.data });
  }
  await shiftContest(id as string, -10, 600);
  return { id: id as string, title };
}

/** 응시자1이 응시해 정답 n개를 고르고 제출(③), 결과를 돌려줌 */
async function attemptAndSubmit(page: Page, id: string, right: number) {
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  const qs = page.getByTestId('attempt-question');
  await expect(qs).toHaveCount(5);
  for (let i = 0; i < 5; i++) {
    const choices = qs.nth(i).getByTestId('answer-choice');
    await (i < right ? choices.filter({ hasText: /^서울/ }) : choices.filter({ hasText: /^부산/ })).click();
  }
  await page.getByTestId('submit-answers').click();
  await expect(page.getByTestId('result')).toHaveText(/^제출/);
}

test('① 대회를 개최함', async ({ page }) => {
  await login(page, 'SETTER1');
  const title = await newContestByUi(page);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(`${day()} 09:00`)).toBeVisible();
  await page.goto('/');
  await expect(page.getByTestId('contest-link').filter({ hasText: title })).toHaveCount(1);
});

test('② 문항을 넣고 승인함', async ({ page }) => {
  await login(page, 'SETTER1');
  await newContestByUi(page);
  await page.getByTestId('source-text').fill(SOURCE);
  const body = `서울의 인구는? ${Date.now()}`;
  await page.getByTestId('question-body').fill(body);
  await page.getByTestId('question-choice-1').fill('약 940만 명');
  await page.getByTestId('question-choice-2').fill('약 340만 명');
  await page.getByTestId('question-choice-3').fill('약 1300만 명');
  await page.getByTestId('question-choice-4').fill('약 50만 명');
  await page.getByTestId('question-correct').fill('1');
  await page.getByTestId('question-criterion').fill('');
  await page.getByTestId('question-evidence').fill('서울의 인구는 약 940만 명이다.');
  await page.getByTestId('question-evidence-source').fill('통계청 2025');
  await page.getByTestId('question-save').click();
  await expect(page.getByTestId('result')).toHaveText(/^저장됨/);
  // 그 본문이 보이는 초안의 question-approve
  await page.locator('div', { hasText: body }).filter({ has: page.getByTestId('question-approve') }).last()
    .getByTestId('question-approve').click();
  await expect(page.getByTestId('result')).toHaveText(/^승인됨/);
});

test('③ 응시하고 제출하면 result에 「제출」', async ({ page }) => {
  const { id } = await runningContest();
  await login(page, 'PLAYER1');
  await attemptAndSubmit(page, id, 5);
});

test('④ 내 답안과 점수를 확인함', async ({ page }) => {
  const { id } = await runningContest();
  await login(page, 'PLAYER1');
  await attemptAndSubmit(page, id, 3);
  await page.getByTestId('my-answers-link').click();
  await expect(page.getByTestId('my-answers')).toBeVisible();
  await expect(page.getByTestId('my-score')).toHaveText('3');
  await expect(page.getByTestId('my-answer-row')).toHaveCount(5);
  await expect(page.getByTestId('my-choice')).toHaveCount(5);
});

test('⑤ 순위표를 확인함', async ({ page }) => {
  const { id } = await runningContest();
  await login(page, 'PLAYER1');
  await attemptAndSubmit(page, id, 4);
  await page.goto(`/contests/${id}`);
  await page.getByTestId('leaderboard-link').click();
  const row = page.getByTestId('leaderboard-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('rank')).toHaveText('1');
  await expect(row.getByTestId('name')).toHaveText('응시자1');
  await expect(row.getByTestId('score')).toHaveText('4');
  await expect(row.getByTestId('elapsed')).toHaveText(/^\d+$/);
});

test('⑥ 외부인이 순위표를 확인함', async ({ page }) => {
  const { id, title } = await runningContest();
  const p1 = await asGrader('player1');
  const { data: aid } = await p1.rpc('qz_start_attempt', { p_contest_id: id });
  await p1.rpc('qz_submit', { p_attempt_id: aid });
  await page.goto('/');
  await page.getByTestId('contest-link').filter({ hasText: title }).click();
  await page.getByTestId('leaderboard-link').click();
  await expect(page.getByTestId('leaderboard-row')).toHaveCount(1);
});

test('⑦ 깃허브 로그인 단추가 깃허브 인증으로 이어짐', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-github').click();
  await page.waitForURL((u) => u.hostname === 'github.com', { timeout: 20_000 });
});

test('⑧ AI 초안 단추: 초안이 생기거나 「실패」와 손 입력 안내', async ({ page }) => {
  test.setTimeout(150_000);
  await login(page, 'SETTER1');
  await newContestByUi(page);
  await page.getByTestId('source-text').fill(SOURCE);
  await page.getByTestId('ai-draft').click();
  const result = page.getByTestId('result');
  await expect(result).toHaveText(/^(저장됨|실패)/, { timeout: 100_000 });
  const text = (await result.textContent()) ?? '';
  console.log(`⑧ result: ${text}`);
  if (text.startsWith('실패')) await expect(result).toContainText('직접');
  else await expect(page.getByTestId('question-approve').first()).toBeVisible();
});
