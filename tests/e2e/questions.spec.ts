// 생성: 2026-11-27 15:01 KST
// Task 8: 채점 프로그램처럼 문항 넣기와 승인(공고 2.6.4, 2.6.5, 2.6.10, DESIGN 7.1.1)
import { test, expect, type Page } from '@playwright/test';
import { admin } from '../db/helpers';

const titles: string[] = [];
test.afterAll(async () => {
  if (titles.length) await admin().from('qz_contests').delete().in('title', titles);
});

const SOURCE = '서울은 대한민국의 수도이다.\n인구는 약 940만 명이다.';

async function loginSetter1(page: Page) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env.GRADER_SETTER1_EMAIL ?? '');
  await page.getByTestId('login-password').fill(process.env.GRADER_SETTER1_PASSWORD ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();
}

async function newContest(page: Page): Promise<void> {
  const day = new Date(Date.now() + 9 * 3600_000 + 24 * 3600_000).toISOString().slice(0, 10);
  const title = `[시험] 문항 ${Date.now()}`;
  titles.push(title);
  await page.goto('/contests/new');
  await page.getByTestId('contest-title').fill(title);
  await page.getByTestId('contest-starts').fill(`${day}T09:00`);
  await page.getByTestId('contest-ends').fill(`${day}T10:00`);
  await page.getByTestId('contest-save').click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
}

async function fillQuestion(page: Page, body: string, evidence = '인구는 약 940만 명이다.') {
  await page.getByTestId('question-body').fill(body);
  await page.getByTestId('question-choice-1').fill('약 940만 명');
  await page.getByTestId('question-choice-2').fill('약 340만 명');
  await page.getByTestId('question-choice-3').fill('약 1300만 명');
  await page.getByTestId('question-choice-4').fill('약 50만 명');
  await page.getByTestId('question-correct').fill('1');
  await page.getByTestId('question-criterion').fill('');
  await page.getByTestId('question-evidence').fill(evidence);
  await page.getByTestId('question-evidence-source').fill('통계청 2025');
}

test('grader-style question entry', async ({ page }) => {
  await loginSetter1(page);
  await newContest(page);

  // 자료 칸만 채우고 source-save는 누르지 않음
  await page.getByTestId('source-text').fill(SOURCE);
  const body = `서울의 인구는? ${Date.now()}`;
  await fillQuestion(page, body);
  await page.getByTestId('question-save').click();
  await expect(page.getByTestId('result')).toHaveText(/^저장됨/);

  // 그 본문이 보이는 초안의 question-approve
  const draft = page.locator('[data-qz="draft-item"]').filter({ hasText: body });
  await expect(draft).toHaveCount(1);
  await draft.getByTestId('question-approve').click();
  await expect(page.getByTestId('result')).toHaveText(/^승인됨/);

  // 승인 목록에 보이고, 승인 문항에는 question-approve가 없음
  const approved = page.locator('[data-qz="approved-item"]').filter({ hasText: body });
  await expect(approved).toHaveCount(1);
  await expect(approved.getByTestId('question-approve')).toHaveCount(0);
  await expect(page.locator('[data-qz="draft-item"]').filter({ hasText: body })).toHaveCount(0);

  // 새로 고쳐도 자료가 저장되어 있음
  await page.reload();
  await expect(page.getByTestId('source-text')).toHaveValue(SOURCE);
});

test('approve with evidence not in source shows 막힘', async ({ page }) => {
  await loginSetter1(page);
  await newContest(page);
  await page.getByTestId('source-text').fill(SOURCE);
  const body = `근거 없음 ${Date.now()}`;
  await fillQuestion(page, body, '부산은 항구 도시이다.');
  await page.getByTestId('question-save').click();
  await expect(page.getByTestId('result')).toHaveText(/^저장됨/);
  await page.locator('[data-qz="draft-item"]').filter({ hasText: body }).getByTestId('question-approve').click();
  await expect(page.getByTestId('result')).toHaveText(/^막힘/);
});

test('setter panel has attempts link and ai-draft button', async ({ page }) => {
  await loginSetter1(page);
  await newContest(page);
  await expect(page.getByRole('link', { name: '응시 목록' })).toBeVisible();
  await expect(page.getByTestId('ai-draft')).toBeVisible();
  await expect(page.getByTestId('source-save')).toBeVisible();
});

test('each draft body text shares its card with exactly one question-approve (notice 261204 item 5)', async ({ page }) => {
  // 교수 공지(12/04) 5번: 초안의 본문 글과 question-approve를 같은 카드 안에 두고, 그 카드에 다른 초안의 본문을 두지 않음.
  // 본문은 입력 칸의 값이 아니라 글자로 보여야 함. 채점 프로그램처럼 data-qz 없이 본문 글자에서 카드를 찾음
  await loginSetter1(page);
  await newContest(page);
  await page.getByTestId('source-text').fill(SOURCE);
  const a = `첫째 초안 ${Date.now()}`;
  const b = `둘째 초안 ${Date.now()}`;
  for (const body of [a, b]) {
    await fillQuestion(page, body);
    await page.getByTestId('question-save').click();
    await expect(page.getByTestId('result')).toHaveText(/^저장됨/);
  }
  const card = (body: string) =>
    page.getByText(body, { exact: true }).locator('xpath=ancestor::*[.//*[@data-testid="question-approve"]][1]');
  for (const [mine, other] of [[a, b], [b, a]]) {
    await expect(page.getByText(mine, { exact: true })).toHaveCount(1);
    await expect(card(mine).getByTestId('question-approve')).toHaveCount(1);
    await expect(card(mine)).not.toContainText(other);
  }
  await card(a).getByTestId('question-approve').click();
  await expect(page.getByTestId('result')).toHaveText(/^승인됨/);
  await expect(card(b).getByTestId('question-approve')).toHaveCount(1);
});
