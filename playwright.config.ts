// 생성: 2026-11-27 14:10 KST
// 화면 시험. BASE_URL이 없으면 로컬 개발 서버(npm run dev)를 띄워서 시험함
import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

for (const f of ['.env.local', '.env.grader']) if (existsSync(f)) process.loadEnvFile(f);

const baseURL = process.env.BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure', locale: 'ko-KR', timezoneId: 'Asia/Seoul' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'npm run dev',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
        // Vercel 서버처럼 UTC로 띄워도 시각 칸이 KST로 해석되는지 봄(공고 2.6.10)
        env: { TZ: 'UTC' },
      },
});
