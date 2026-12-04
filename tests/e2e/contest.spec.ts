// 생성: 2026-11-27 14:47 KST
// Task 7: 대회 개최(KST 시각 입력)와 첫 화면 대회 목록(공고 2.6.1, 2.6.3, 2.6.10)
import { test, expect, type Page } from '@playwright/test';
import { admin, graderId } from '../db/helpers';

const titles: string[] = [];

test.afterAll(async () => {
  if (titles.length) await admin().from('qz_contests').delete().in('title', titles);
});

async function loginAs(page: Page, who: 'SETTER1' | 'PLAYER1') {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env[`GRADER_${who}_EMAIL`] ?? '');
  await page.getByTestId('login-password').fill(process.env[`GRADER_${who}_PASSWORD`] ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();
}

// 내일(KST) 날짜 'YYYY-MM-DD'
function tomorrowKst(): string {
  const d = new Date(Date.now() + 9 * 3600_000 + 24 * 3600_000);
  return d.toISOString().slice(0, 10);
}

test('setter creates contest with KST times', async ({ page }) => {
  const day = tomorrowKst();
  const title = `[시험] KST ${Date.now()}`;
  titles.push(title);

  await loginAs(page, 'SETTER1');
  await page.getByTestId('contest-new').click();
  await page.getByTestId('contest-title').fill(title);
  await page.getByTestId('contest-starts').fill(`${day}T09:00`);
  await page.getByTestId('contest-ends').fill(`${day}T10:00`);
  await page.getByTestId('contest-save').click();

  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  // 제목은 h1에 있고, Next의 경로 안내(route announcer)에도 같은 글자가 들어가므로 제목 요소로 찾음
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(`${day} 09:00`)).toBeVisible();
  await expect(page.getByText(`${day} 10:00`)).toBeVisible();
  await expect(page.getByTestId('leaderboard-link')).toBeVisible();

  // 저장된 값이 정확히 KST 09:00(= UTC 00:00)인지 DB에서 확인
  const { data } = await admin().from('qz_contests').select('starts_at').eq('title', title).single();
  expect(new Date(data!.starts_at).toISOString()).toBe(`${day}T00:00:00.000Z`);
});

test('anon sees contest-link with the title on the home page', async ({ page }) => {
  const day = tomorrowKst();
  const title = `[시험] 목록 ${Date.now()}`;
  titles.push(title);
  await loginAs(page, 'SETTER1');
  await page.getByTestId('contest-new').click();
  await page.getByTestId('contest-title').fill(title);
  await page.getByTestId('contest-starts').fill(`${day}T11:00`);
  await page.getByTestId('contest-ends').fill(`${day}T12:00`);
  await page.getByTestId('contest-save').click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  await page.getByTestId('logout').click();

  await page.goto('/');
  const link = page.getByTestId('contest-link').filter({ hasText: title });
  await expect(link).toHaveCount(1);
  await link.click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('leaderboard-link')).toBeVisible();
});

test('source-text on the new contest form is saved with the contest', async ({ page }) => {
  // 공고 2.6.4: 자료가 대회 개최와 함께 저장될 수도 있음. 개최 화면의 자료 칸도 받음
  const day = tomorrowKst();
  const title = `[시험] 개최 자료 ${Date.now()}`;
  const source = '서울은 대한민국의 수도이다.\n한강은 서울을 가로질러 흐른다.';
  titles.push(title);
  await loginAs(page, 'SETTER1');
  await page.goto('/contests/new');
  await page.getByTestId('contest-title').fill(title);
  await page.getByTestId('contest-starts').fill(`${day}T09:00`);
  await page.getByTestId('contest-ends').fill(`${day}T10:00`);
  await page.getByTestId('source-text').fill(source);
  await page.getByTestId('contest-save').click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('source-text')).toHaveValue(source);
});

test('too long source on the new contest form blocks without creating the contest', async ({ page }) => {
  // 자료 저장이 막히면 대회도 만들지 않음(다시 누를 때 같은 대회가 하나 더 생기지 않게)
  const day = tomorrowKst();
  const title = `[시험] 긴 자료 ${Date.now()}`;
  titles.push(title);
  await loginAs(page, 'SETTER1');
  await page.goto('/contests/new');
  await page.getByTestId('contest-title').fill(title);
  await page.getByTestId('contest-starts').fill(`${day}T09:00`);
  await page.getByTestId('contest-ends').fill(`${day}T10:00`);
  await page.getByTestId('source-text').fill('가'.repeat(50001));
  await page.getByTestId('contest-save').click();
  await expect(page.getByTestId('result')).toHaveText(/^막힘/);
  const { count } = await admin().from('qz_contests').select('id', { count: 'exact', head: true }).eq('title', title);
  expect(count).toBe(0);
});

test('home lists the newest contest first', async ({ page }) => {
  // 나중에 만든 대회가 시작은 더 이르더라도 목록 위에 옴(먼 미래 대회가 새 대회를 밀어내지 않게)
  const day = tomorrowKst();
  const late = `[시험] 늦게 시작 ${Date.now()}`;
  const early = `[시험] 나중에 만듦 ${Date.now()}`;
  titles.push(late, early);
  await loginAs(page, 'SETTER1');
  for (const [title, hh] of [[late, '20'], [early, '08']] as const) {
    await page.goto('/contests/new');
    await page.getByTestId('contest-title').fill(title);
    await page.getByTestId('contest-starts').fill(`${day}T${hh}:00`);
    await page.getByTestId('contest-ends').fill(`${day}T${hh}:30`);
    await page.getByTestId('contest-save').click();
    await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  }
  await page.goto('/');
  const texts = await page.getByTestId('contest-link').allInnerTexts();
  expect(texts.indexOf(early)).toBeGreaterThanOrEqual(0);
  expect(texts.indexOf(early)).toBeLessThan(texts.indexOf(late));
});

test('past start time shows 막힘', async ({ page }) => {
  await loginAs(page, 'SETTER1');
  await page.goto('/contests/new');
  await page.getByTestId('contest-title').fill('[시험] 과거');
  await page.getByTestId('contest-starts').fill('2020-01-01T09:00');
  await page.getByTestId('contest-ends').fill('2020-01-01T10:00');
  await page.getByTestId('contest-save').click();
  await expect(page.getByTestId('result')).toHaveText(/^막힘/);
});

test('player has no contest-new', async ({ page }) => {
  await loginAs(page, 'PLAYER1');
  await page.goto('/');
  await expect(page.getByTestId('contest-new')).toHaveCount(0);
});

test('home shows all 50 contests of every state on one page (notice 261204 item 2)', async ({ page }) => {
  // 교수 공지(12/04) 2번: 시작 전, 진행 중, 끝난 대회를 모두 보이고, 50개여도 한 화면에 모두(쪽 나누기·더 보기·개수 제한 없음)
  const setter = await graderId('setter1');
  const stamp = Date.now();
  const at = (min: number) => new Date(stamp + min * 60_000).toISOString();
  const rows = Array.from({ length: 50 }, (_, i) => {
    const kind = i % 3; // 0: 끝남, 1: 진행 중, 2: 시작 전
    const start = kind === 0 ? -120 : kind === 1 ? -10 : 60 * 24;
    return { setter_id: setter, title: `[시험] 목록 50 ${stamp} ${String(i).padStart(2, '0')}`, starts_at: at(start), ends_at: at(start + 60) };
  });
  titles.push(...rows.map((r) => r.title));
  const { error } = await admin().from('qz_contests').insert(rows);
  if (error) throw new Error(error.message);

  await page.goto('/');
  const texts = await page.getByTestId('contest-link').allInnerTexts();
  const mine = texts.filter((t) => t.startsWith(`[시험] 목록 50 ${stamp} `));
  expect(mine).toHaveLength(50);
  await expect(page.getByRole('button', { name: /더 보기|다음/ })).toHaveCount(0);
});
