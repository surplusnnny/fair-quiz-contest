// 생성: 2026-11-27 17:41 KST
// Task 13(Review Focus 5): 사용자가 넣은 글(대회 제목, 문항 본문, 선택지)은 글자 그대로 보이고 실행되지 않음
import { test, expect, type Page } from '@playwright/test';
import { admin, asGrader, fakeAttempt, graderId, shiftContest } from '../db/helpers';

const made: string[] = [];
test.afterAll(async () => {
  if (made.length) await admin().from('qz_contests').delete().in('id', made);
});

const BODY = '<img src=x onerror="window.__x=1">';
const CHOICE = '<script>window.__x=2</script>';
const TITLE = `<script>window.__x=3</script>[시험] XSS ${Date.now()}`;

async function login(page: Page, who: 'SETTER1' | 'PLAYER1') {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env[`GRADER_${who}_EMAIL`] ?? '');
  await page.getByTestId('login-password').fill(process.env[`GRADER_${who}_PASSWORD`] ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();
}

const noScriptRan = async (page: Page) => expect(await page.evaluate(() => (window as { __x?: unknown }).__x)).toBeUndefined();

test('escapes html in names and bodies', async ({ page }) => {
  const c = await asGrader('setter1');
  const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
  const { data: id, error } = await c.rpc('qz_create_contest', { p_title: TITLE, p_starts_at: at(3600), p_ends_at: at(4200) });
  if (error) throw new Error(error.message);
  made.push(id as string);
  await c.rpc('qz_save_source', { p_contest_id: id, p_text: '서울은 대한민국의 수도이다.' });
  for (let i = 1; i <= 5; i++) {
    const q = await c.rpc('qz_save_question', {
      p_contest_id: id,
      p_body: `${BODY} ${i}`,
      p_choices: [`${CHOICE}${i}`, `부산${i}`, `대구${i}`, `광주${i}`],
      p_correct: 1,
      p_criterion: '',
      p_evidence: '서울은 대한민국의 수도이다.',
      p_evidence_source: '교과서',
    });
    await c.rpc('qz_approve_question', { p_id: q.data });
  }

  // 비로그인 첫 화면(대회 제목)
  await page.goto('/');
  await expect(page.getByTestId('contest-link').filter({ hasText: TITLE })).toHaveCount(1);
  await noScriptRan(page);

  // 출제자 대회 화면(본문·선택지)
  await login(page, 'SETTER1');
  await page.goto(`/contests/${id}`);
  await expect(page.getByText(`${BODY} 1`, { exact: true })).toBeVisible();
  await expect(page.getByText(`${CHOICE}1`).first()).toBeVisible();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await noScriptRan(page);
  await page.getByTestId('logout').click();
  await expect(page.getByTestId('logout')).toHaveCount(0);

  // 응시 화면(본문·선택지)
  await shiftContest(id as string, -10, 600);
  await login(page, 'PLAYER1');
  await page.goto(`/contests/${id}`);
  await page.getByTestId('start-attempt').click();
  await expect(page.getByTestId('attempt-question')).toHaveCount(5);
  await expect(page.getByTestId('attempt-question').first()).toContainText(BODY);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await noScriptRan(page);
});

test('escapes html in display names (leaderboard and attempt list)', async ({ page }) => {
  // Review Focus 5: 표시 이름에 <img onerror>를 넣어도 글자로 보이고 실행되지 않음
  const NAME = '<img src=x onerror=__x=4>'; // 30자 제한 안
  const p2 = await graderId('player2');
  const a = admin();
  const c = await asGrader('setter1');
  const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
  const { data: id } = await c.rpc('qz_create_contest', { p_title: `[시험] 이름 XSS ${Date.now()}`, p_starts_at: at(3600), p_ends_at: at(4200) });
  made.push(id as string);
  try {
    const r = await a.from('qz_profiles').update({ display_name: NAME }).eq('user_id', p2);
    expect(r.error).toBeNull();
    await fakeAttempt(id as string, 'player2', new Date(Date.now() - 100_000), new Date(Date.now() - 40_000), 3, false);

    await page.goto(`/contests/${id}/leaderboard`);
    await expect(page.getByTestId('name')).toHaveText(NAME);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    await noScriptRan(page);

    await login(page, 'SETTER1');
    await page.goto(`/contests/${id}/attempts`);
    await expect(page.getByText(NAME)).toBeVisible();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    await noScriptRan(page);
  } finally {
    await a.from('qz_profiles').update({ display_name: '응시자2' }).eq('user_id', p2);
  }
});
