// 생성: 2026-11-27 16:35 KST
// Task 10: 이탈 기록, 내 답안, 순위표, 응시 목록 화면(공고 2.2-8, 2.6.6~2.6.8, DESIGN 7.3, 7.4.1)
import { test, expect, type Page } from '@playwright/test';
import { admin, asGrader, shiftContest, type GraderKey } from '../db/helpers';

const made: string[] = [];
test.afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

/** 승인 문항 5개, 진행 중인 대회. 선택지에는 「정답」「오답」 같은 낱말을 넣지 않음 */
async function runningContest(): Promise<{ id: string; title: string }> {
  const c = await asGrader('setter1');
  const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
  const title = `[시험] 결과 화면 ${Date.now()}`;
  const { data: id, error } = await c.rpc('qz_create_contest', { p_title: title, p_starts_at: at(3600), p_ends_at: at(4200) });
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
  return { id: id as string, title };
}

/** API로 응시하고 서울(정답)을 rightCount개 고른 뒤 제출 */
async function attemptAndSubmit(who: GraderKey, contestId: string, rightCount: number) {
  const c = await asGrader(who);
  const { data: aid } = await c.rpc('qz_start_attempt', { p_contest_id: contestId });
  const { data } = await c.rpc('qz_get_attempt', { p_attempt_id: aid });
  const qs = data.questions as { question_id: string; choices: string[] }[];
  for (let i = 0; i < qs.length; i++) {
    const right = qs[i].choices.findIndex((t) => t.startsWith('서울')) + 1;
    await c.rpc('qz_save_answer', {
      p_attempt_id: aid,
      p_question_id: qs[i].question_id,
      p_shown_pos: i < rightCount ? right : (right % 4) + 1,
    });
  }
  await c.rpc('qz_submit', { p_attempt_id: aid });
}

async function login(page: Page, who: 'PLAYER1' | 'SETTER1') {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env[`GRADER_${who}_EMAIL`] ?? '');
  await page.getByTestId('login-password').fill(process.env[`GRADER_${who}_PASSWORD`] ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();
}

// blur와 visibilitychange(hidden)가 함께 와도 한 번 벗어난 것으로 셈
async function leave(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
async function comeBack(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
}

test('leave counted once per departure', async ({ page }) => {
  const { id } = await runningContest();
  await login(page, 'PLAYER1');
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);

  await leave(page);
  await expect(page.getByText('응시 화면을 1번 벗어났습니다. 이 횟수는 출제자에게 보입니다.')).toBeVisible();
  await leave(page); // 돌아오기 전에는 다시 세지 않음
  await comeBack(page);
  await page.waitForTimeout(500);
  await expect(page.getByText('응시 화면을 1번 벗어났습니다.', { exact: false })).toBeVisible();
  await leave(page);
  await expect(page.getByText('응시 화면을 2번 벗어났습니다.', { exact: false })).toBeVisible();

  // 출제자의 응시 목록에 2로 보임
  await page.getByTestId('logout').click();
  await expect(page.getByTestId('logout')).toHaveCount(0); // 로그아웃이 끝난 뒤 다시 로그인
  await login(page, 'SETTER1');
  await page.goto(`/contests/${id}`);
  await page.getByRole('link', { name: '응시 목록' }).click();
  await expect(page).toHaveURL(new RegExp(`/contests/${id}/attempts$`));
  await expect(page.getByTestId('leave-count')).toHaveText('2');
});

test('reloading the attempt page is not counted as leaving', async ({ page }) => {
  // 공고 2.2-8의 이탈은 다른 탭이나 창으로 옮겨 가는 것. 새로 고침(문서 언로드)은 세지 않음
  const { id } = await runningContest();
  await login(page, 'PLAYER1');
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.getByTestId('attempt-question')).toHaveCount(5);
  }
  await page.waitForTimeout(1500); // 언로드 중 보낸 요청이 있었다면 처리될 시간
  const { data } = await admin().from('qz_attempts').select('leave_count').eq('contest_id', id).single();
  expect(data?.leave_count).toBe(0);
  await expect(page.getByText('응시 화면을 0번 벗어났습니다.', { exact: false })).toBeVisible();
});

test('hidden after pagehide (unload order) is not counted as leaving', async ({ page }) => {
  // 새로 고침·다른 주소로 이동할 때 브라우저는 pagehide → visibilitychange(hidden) 순서로 이벤트를 보냄.
  // 헤드리스 시험은 실제 언로드 중 요청이 서버에 닿는지 재현하지 못하므로, 같은 순서의 이벤트를 보내 확인함
  const { id } = await runningContest();
  await login(page, 'PLAYER1');
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1500);
  const { data } = await admin().from('qz_attempts').select('leave_count').eq('contest_id', id).single();
  expect(data?.leave_count).toBe(0);
});

test('outsider reaches leaderboard from home', async ({ page }) => {
  const { id, title } = await runningContest();
  await attemptAndSubmit('player1', id, 4);
  await page.goto('/');
  await page.getByTestId('contest-link').filter({ hasText: title }).click();
  await page.getByTestId('leaderboard-link').click();
  await expect(page).toHaveURL(new RegExp(`/contests/${id}/leaderboard$`));
  const row = page.getByTestId('leaderboard-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('rank')).toHaveText('1');
  await expect(row.getByTestId('name')).toHaveText('응시자1');
  await expect(row.getByTestId('score')).toHaveText('4');
  await expect(row.getByTestId('elapsed')).toHaveText(/^\d+$/);
});

test('my-answer-row has no correctness words before reveal', async ({ page }) => {
  const { id } = await runningContest();
  await attemptAndSubmit('player1', id, 3);
  await login(page, 'PLAYER1');
  await page.goto(`/contests/${id}`);
  await page.getByTestId('my-answers-link').click();
  await expect(page.getByTestId('my-answers')).toBeVisible();
  await expect(page.getByTestId('my-score')).toHaveText('3');
  const rows = page.getByTestId('my-answer-row');
  await expect(rows).toHaveCount(5);
  await expect(page.getByTestId('correct-choice')).toHaveCount(0);
  for (const t of await rows.allInnerTexts()) {
    expect(t).not.toMatch(/정답|오답|맞음|틀림|✓|✗/);
  }
  await expect(rows.first().getByTestId('my-choice')).toHaveText(/^(서울|부산|대구|광주)\d$/);

  // 공개 시각이 지나면 정답이 보임
  await shiftContest(id, -1000, 600);
  await page.reload();
  await expect(page.getByTestId('correct-choice')).toHaveCount(5);
  await expect(page.getByTestId('correct-choice').first()).toHaveText(/^서울\d$/);
});
