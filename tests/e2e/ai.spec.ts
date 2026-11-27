// 생성: 2026-11-27 17:12 KST
// Task 11: AI 초안 단추(공고 2.5, 2.6.4). 초안이 생기거나 「실패」와 손 입력 안내가 보임. 어느 쪽이든 호출 기록이 남아야 함
import { test, expect } from '@playwright/test';
import { admin } from '../db/helpers';

const titles: string[] = [];
test.afterAll(async () => {
  if (titles.length) await admin().from('qz_contests').delete().in('title', titles);
});

test('ai draft creates drafts or shows 실패', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/login');
  await page.getByTestId('login-email').fill(process.env.GRADER_SETTER1_EMAIL ?? '');
  await page.getByTestId('login-password').fill(process.env.GRADER_SETTER1_PASSWORD ?? '');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('logout')).toBeVisible();

  const day = new Date(Date.now() + 9 * 3600_000 + 24 * 3600_000).toISOString().slice(0, 10);
  const title = `[시험] AI ${Date.now()}`;
  titles.push(title);
  await page.goto('/contests/new');
  await page.getByTestId('contest-title').fill(title);
  await page.getByTestId('contest-starts').fill(`${day}T09:00`);
  await page.getByTestId('contest-ends').fill(`${day}T10:00`);
  await page.getByTestId('contest-save').click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  const contestId = page.url().split('/').pop()!;

  // source-save를 누르지 않고 자료 칸만 채운 뒤 ai-draft
  await page
    .getByTestId('source-text')
    .fill('서울은 대한민국의 수도이다. 서울의 인구는 2025년 기준 약 940만 명이다. 한강은 서울을 가로질러 흐른다.');
  await page.getByTestId('ai-draft').click();

  const result = page.getByTestId('result');
  await expect(result).toHaveText(/^(저장됨|실패)/, { timeout: 100_000 });
  const text = (await result.textContent()) ?? '';
  console.log(`ai-draft result: ${text}`);
  if (text.startsWith('실패')) {
    await expect(result).toContainText('직접');
  } else {
    await expect(page.locator('[data-qz="draft-item"]').first()).toBeVisible();
  }

  // 호출 기록이 남음(성공이든 실패든 qz_ai_begin과 qz_ai_finish를 거침)
  const { data } = await admin().from('qz_ai_logs').select('status, model').eq('contest_id', contestId);
  expect(data).toHaveLength(1);
  console.log(`ai log: ${data![0].status} ${data![0].model}`);
  expect(data![0].status).not.toBeNull();
  // 자료가 DB에 저장됨
  const { data: src } = await admin().from('qz_contest_sources').select('source_text').eq('contest_id', contestId).single();
  expect(src?.source_text).toContain('한강');
});
