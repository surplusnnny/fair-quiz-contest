// 생성: 2026-11-27 16:05 KST
// Task 9: 응시 화면(공고 2.6.6, DESIGN 7.3). 응시 시작 → 답 고르기 → 제출, 새로 고침하면 같은 응시를 이어 풂
import { test, expect, type Page } from '@playwright/test';
import { admin, asGrader, backdateAttempt, shiftContest } from '../db/helpers';

const made: string[] = [];
test.afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

/** 승인 문항 5개, 진행 중인 대회(setter1) */
async function runningContest(): Promise<string> {
  const c = await asGrader('setter1');
  const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
  const { data: id, error } = await c.rpc('qz_create_contest', {
    p_title: `[시험] 응시 화면 ${Date.now()}`,
    p_starts_at: at(3600),
    p_ends_at: at(4200),
  });
  if (error) throw new Error(error.message);
  made.push(id as string);
  await c.rpc('qz_save_source', { p_contest_id: id, p_text: '서울은 대한민국의 수도이다.' });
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
  return id as string;
}

async function loginPlayer1(page: Page) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env.GRADER_PLAYER1_EMAIL ?? '');
  await page.getByTestId('login-password').fill(process.env.GRADER_PLAYER1_PASSWORD ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();
}

test('full attempt flow', async ({ page }) => {
  const id = await runningContest();
  await loginPlayer1(page);
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page).toHaveURL(new RegExp(`/contests/${id}/attempt$`));

  const questions = page.getByTestId('attempt-question');
  await expect(questions).toHaveCount(5);
  // 벗어난 적이 없어도 횟수를 보임(공고 2.2-8)
  await expect(page.getByText('응시 화면을 0번 벗어났습니다. 이 횟수는 출제자에게 보입니다.')).toBeVisible();
  for (let i = 0; i < 5; i++) {
    const choices = questions.nth(i).getByTestId('answer-choice');
    await expect(choices).toHaveCount(4);
    // 「서울」로 시작하는 선택지(정답)를 고름
    const right = choices.filter({ hasText: /^서울/ });
    await right.click();
    await expect(right).toHaveAttribute('aria-pressed', 'true');
  }
  await page.getByTestId('submit-answers').click();
  await expect(page.getByTestId('result')).toHaveText(/^제출/);
  await expect(page.getByTestId('result')).toContainText('5');
  await expect(page.getByTestId('my-answers-link')).toBeVisible();

  // 대회 화면에는 start-attempt가 없고 내 답안 링크가 있음
  await page.goto(`/contests/${id}`);
  await expect(page.getByTestId('start-attempt')).toHaveCount(0);
  await expect(page.getByTestId('my-answers-link')).toBeVisible();
});

test('refresh resumes same attempt', async ({ page }) => {
  const id = await runningContest();
  await loginPlayer1(page);
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);

  const order = async () => page.getByTestId('attempt-question').allInnerTexts();
  const before = await order();
  const pick = page.getByTestId('attempt-question').first().getByTestId('answer-choice').nth(2);
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);
  expect(await order()).toEqual(before);
  await expect(
    page.getByTestId('attempt-question').first().getByTestId('answer-choice').nth(2),
  ).toHaveAttribute('aria-pressed', 'true');

  // 대회 화면으로 다시 들어오면 start-attempt 대신 「이어 풀기」
  await page.goto(`/contests/${id}`);
  await expect(page.getByTestId('start-attempt')).toHaveCount(0);
  await page.getByRole('link', { name: '이어 풀기' }).click();
  await expect(page).toHaveURL(new RegExp(`/contests/${id}/attempt$`));
  expect(await order()).toEqual(before);
});

test('late submit shows 지각', async ({ page }) => {
  const id = await runningContest();
  await loginPlayer1(page);
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);
  // 응시 시작을 301초 전으로 옮긴 뒤 새로 고침: 안내가 바뀌고 제출 단추는 그대로 있음(R11)
  const { data } = await admin().from('qz_attempts').select('id').eq('contest_id', id).single();
  await backdateAttempt(data!.id, 301);
  await page.reload();
  await expect(page.getByText('제한 시간이 지났습니다. 지금 제출하면 지각으로 기록됩니다.')).toBeVisible();
  await page.getByTestId('submit-answers').click();
  await expect(page.getByTestId('result')).toHaveText(/^지각/);
});

test('after the time limit, re-entering still shows every question and an answer can be chosen and submitted (notice 261204 items 1, 3)', async ({ page }) => {
  // 교수 공지(12/04) 1번: 제한 시간 뒤 응시 화면에 다시 들어와도 문항과 선택지가 남아 답을 고르고 제출할 수 있어야 함.
  // 채점 프로그램은 300초가 지나고 15초쯤 뒤에 제출함. 3번: 문항 전체를 한 화면에, answer-choice는 그 문항의 attempt-question 안에
  const id = await runningContest();
  await loginPlayer1(page);
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);
  const { data } = await admin().from('qz_attempts').select('id').eq('contest_id', id).single();
  await backdateAttempt(data!.id, 315);

  // 다른 화면에 갔다가 응시 화면 주소로 다시 들어옴
  await page.goto('/');
  await page.goto(`/contests/${id}/attempt`);
  const questions = page.getByTestId('attempt-question');
  await expect(questions).toHaveCount(5);
  for (let i = 0; i < 5; i++) await expect(questions.nth(i).getByTestId('answer-choice')).toHaveCount(4);
  await expect(page.getByTestId('answer-choice')).toHaveCount(20);

  const pick = questions.first().getByTestId('answer-choice').nth(1);
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('submit-answers').click();
  await expect(page.getByTestId('result')).toHaveText(/^지각/);
});

test('choice shows as picked only after it is saved', async ({ page }) => {
  const id = await runningContest();
  await loginPlayer1(page);
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);

  // 답 저장(Server Action) 요청을 2초 늦춤
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.method() === 'POST' && req.headers()['next-action']) await new Promise((r) => setTimeout(r, 2000));
    await route.continue();
  });
  const pick = page.getByTestId('attempt-question').first().getByTestId('answer-choice').nth(1);
  await pick.click();
  // 저장이 끝나기 전에는 「골라짐」으로 보이지 않음(보이면 사용자가 새로 고쳐 답을 잃을 수 있음)
  await page.waitForTimeout(500);
  await expect(pick).toHaveAttribute('aria-pressed', 'false');
  // 저장이 끝나면 골라짐으로 보이고, 새로 고쳐도 남아 있음
  await expect(pick).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await page.unroute('**/*');
  await page.reload();
  await expect(
    page.getByTestId('attempt-question').first().getByTestId('answer-choice').nth(1),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('start-attempt pressed in two tabs at once makes one attempt', async ({ page, context }) => {
  // Review Focus 2: 두 탭에서 동시에 누르면 응시는 1개만 생기고, 다른 쪽은 「막힘」이거나 같은 응시로 감
  const id = await runningContest();
  await loginPlayer1(page);
  const tab2 = await context.newPage();
  await page.goto(`/contests/${id}`);
  await tab2.goto(`/contests/${id}`);
  await Promise.all([page.getByTestId('start-attempt').click(), tab2.getByTestId('start-attempt').click()]);
  await page.waitForTimeout(3000);
  const { count } = await admin().from('qz_attempts').select('id', { count: 'exact', head: true }).eq('contest_id', id);
  expect(count).toBe(1);
  const outcomes = await Promise.all(
    [page, tab2].map(async (p) =>
      p.url().endsWith('/attempt') ? 'attempt' : ((await p.getByTestId('result').textContent()) ?? '').slice(0, 2),
    ),
  );
  expect(outcomes).toContain('attempt');
  for (const o of outcomes) expect(['attempt', '막힘']).toContain(o);
  await tab2.close();
});
