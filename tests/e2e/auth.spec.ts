// 생성: 2026-11-27 14:10 KST
// Task 6: 로그인(이메일, 깃허브), 로그아웃, 콜백의 열린 리디렉션 방지(공고 2.6.2, DESIGN 3.1)
import { test, expect, type Page } from '@playwright/test';

const email = process.env.GRADER_SETTER1_EMAIL ?? '';
const password = process.env.GRADER_SETTER1_PASSWORD ?? '';

async function login(page: Page, pw = password) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(pw);
  await page.getByTestId('login-submit').click();
}

test('email login shows display name and logout', async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL((u) => u.pathname === '/');
  await expect(page.getByText('출제자1')).toBeVisible();
  await expect(page.getByTestId('logout')).toBeVisible();
});

test('wrong password shows 막힘', async ({ page }) => {
  await login(page, `wrong-${Date.now()}`);
  await expect(page.getByTestId('result')).toHaveText(/^막힘/);
});

test('github button goes to github', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-github').click();
  await page.waitForURL((u) => u.hostname === 'github.com', { timeout: 20_000 });
});

test('logout returns to anonymous', async ({ page }) => {
  await login(page);
  await page.getByTestId('logout').click();
  await expect(page.locator('a[href="/login"]').first()).toBeVisible();
  await expect(page.getByTestId('logout')).toHaveCount(0);
});

test('callback ignores next param', async ({ page, baseURL }) => {
  await page.goto('/auth/callback?next=//example.com');
  expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
});

test('pages cannot be framed by other sites', async ({ request }) => {
  // 다른 사이트에 끼워 넣어 단추를 누르게 하는 공격을 막는 응답 헤더(보안 검토 L6)
  for (const path of ['/', '/login']) {
    const res = await request.get(path);
    expect(res.headers()['x-frame-options']).toBe('DENY');
    expect(res.headers()['content-security-policy'] ?? '').toContain("frame-ancestors 'none'");
  }
});

test('ai-draft refusal is not answered with 200', async ({ request }) => {
  // 비로그인 요청은 「막힘」 안내와 함께 403이어야 함(검토 세션 지적: 막아도 200이면 상태 코드로 판정하는 쪽에 불리)
  const res = await request.post('/api/ai-draft', {
    data: { contestId: '00000000-0000-0000-0000-000000000000' },
  });
  expect(res.status()).toBe(403);
  expect(((await res.json()) as { message: string }).message).toMatch(/^막힘/);
});
