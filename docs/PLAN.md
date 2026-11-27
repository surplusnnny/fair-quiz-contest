<!-- 생성: 2026-11-27 12:55 KST -->
# 공정한 온라인 퀴즈 대회 웹 앱 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 공고의 규칙을 DB 함수가 강제하는 퀴즈 대회 웹 앱을 Next.js + Supabase로 만들어 Vercel에 배포함

**Architecture:** 규칙은 Supabase의 `security definer` 함수(RPC)가 판정하고, 테이블 쓰기는 RLS와 권한 회수로 모두 막음. Next.js는 로그인 사용자 세션으로 함수를 부르고 필요한 값만 그림. secret 키는 로컬 스크립트와 시험 준비에만 씀

**Tech Stack:** Next.js 16(App Router, TypeScript), React 19, @supabase/ssr 0.12, @supabase/supabase-js 2.119, Supabase(PostgreSQL, Auth), 오픈라우터, Vitest, Playwright, Vercel

**Spec:** `docs/DESIGN.md` v0.3(설계), `docs/PRD.md` v0.2(요구사항), 정본 `docs/공고/기말 과제 공고 261126.md`. 번호 R·F·C는 PRD, Q·A는 DESIGN의 것임

## Global Constraints

- 우선순위: 공고 > `CLAUDE.md` > PRD > DESIGN > 이 계획
- 테이블 이름은 `qz_`로 시작함. 공고 2.7.3항의 테이블과 열 이름(`qz_profiles.user_id/display_name/role`, `qz_contests.id/setter_id/title/starts_at/ends_at`, `qz_questions.id/contest_id/body/choices/correct_choice/approved`, `qz_attempts.id/contest_id/player_id/started_at/submitted_at/score`, `qz_responses.attempt_id/question_id/choice`)을 그대로 씀
- `data-testid`는 공고 2.6절의 철자와 위치를 그대로 씀. `result`의 첫 낱말은 「제출」, 「지각」, 「막힘」, 「실패」
- 시간 숫자: 대회 길이 6분 이상 24시간 이하, 승인 문항 5개 이상 20개 이하(응시 시작 때만 검사), 제한 시간 300초(300초 이하이면 제한 시간 안), 정답 공개 = `ends_at + 5분`
- 시각 입력은 서버가 KST(`+09:00`)로 해석하고, 판정은 DB `now()`로 함
- 비밀 값(`SUPABASE_SECRET_KEY`, `OPENROUTER_API_KEY`, 채점용 비밀번호)은 `.env.local`, `.env.grader`, Vercel 환경 변수에만 둠. `NEXT_PUBLIC_` 접두어를 붙이지 않음. `SUPABASE_SECRET_KEY`는 Vercel에도 넣지 않음
- DB 함수: `security definer`, `set search_path = ''`, 첫 줄에 `auth.uid()` NULL 검사, 역할은 `exists`로 검사, 대상 행은 `for update`로 잠금, 실패는 `raise exception '막힘: …'`
- 함수와 테이블 권한: `revoke … from public, anon, authenticated` 뒤 필요한 역할에만 grant함. 도우미는 `private` 스키마에 둠
- 커밋은 내용별로 나누고, 작업이 끝나면 태그 `QZ_<작업번호 2자리>_01`(예: `QZ_03_01`)을 붙여 `git push origin main --tags`
- 클로드의 결과에서 틀린 곳을 찾으면 **고치기 전 상태를 먼저 커밋**함(공고 1.2절)
- 새 파일 맨 위에 생성 시각 주석(KST, 명령으로 확인)을 둠. JSON 파일은 제외함

## Review Focus

1. **초가 붙은 시각이나 시간대가 붙은 시각 입력**(`2026-12-15T09:00:00`, `2026-12-15T09:00:00+09:00`): 어느 꼴이든 같은 KST 시각으로 저장되어야 함 → Task 2 시험
2. **`start-attempt`를 빠르게 두 번 누름, 또는 두 탭에서 동시에 누름**: 응시는 1개만 생기고 두 번째는 「막힘」이어야 함 → Task 9 시험 `start twice concurrently`
3. **응시 중 새로 고침**: 같은 응시, 같은 문항 순서, 이미 고른 답이 그대로 보여야 함 → Task 9 시험 `resume keeps order and answers`
4. **다른 창으로 갔다가 돌아오기(blur와 visibilitychange가 함께 발생)**: 이탈 횟수는 1번만 늘어야 함 → Task 10 시험 `leave counted once per departure`
5. **표시 이름이나 문항에 `<script>`, `<img onerror>`를 넣음**: 글자 그대로 보이고 실행되지 않아야 함 → Task 13 Playwright 시험 `escapes html in names and bodies`

---

## 파일 구조

```
app/
  layout.tsx                  루트 레이아웃: 머리말(로그인 상태, logout), 바닥글(build-sha, submitter)
  page.tsx                    첫 화면: 대회 목록(contest-link), /login 링크, contest-new
  login/page.tsx, login/actions.ts
  auth/callback/route.ts      깃허브 OAuth 세션 교환
  onboarding/page.tsx, onboarding/actions.ts
  contests/new/page.tsx, contests/actions.ts
  contests/[id]/page.tsx      대회 화면(공개 정보 + 역할별 구역)
  contests/[id]/SetterPanel.tsx, PlayerPanel.tsx
  contests/[id]/questions/actions.ts
  contests/[id]/attempt/page.tsx, AttemptClient.tsx, actions.ts
  contests/[id]/my/page.tsx
  contests/[id]/leaderboard/page.tsx
  contests/[id]/attempts/page.tsx
  api/ai-draft/route.ts
  api/health/route.ts
components/Footer.tsx, components/ResultBox.tsx
lib/time.ts, lib/result.ts, lib/build-info.ts
lib/supabase/server.ts, lib/supabase/browser.ts
lib/ai/openrouter.ts, lib/ai/prompt.ts
proxy.ts
supabase/migrations/0001_schema.sql … 0008_ai.sql
db/schema.sql                 (Task 15에서 내보냄)
scripts/seed-graders.mjs, scripts/deny-check.mjs
tests/unit/*.test.ts          Vitest 단위 시험
tests/db/*.test.ts            Vitest DB 시험(실제 Supabase 프로젝트, 순서대로 실행)
tests/db/helpers.ts
tests/e2e/*.spec.ts           Playwright
.claude/agents/, .claude/skills/, .claude/commands/
vercel.json, .env.example, README.md
```

---

## Task 0: 사용자 준비(클로드는 안내만 함)

비밀 값이 대화에 남지 않도록 사용자가 직접 함. 클로드는 화면 위치만 안내하고 값을 받지 않음.

- [ ] Supabase 대시보드에서 새 프로젝트를 만듦: 이름 `fair-quiz-contest`, 지역 `Northeast Asia (Seoul)`, DB 비밀번호는 `Generate`(복사하지 않음)
- [ ] `Authentication → Sign In / Providers → Email`: `Confirm email`을 끔
- [ ] 프로젝트 주소, publishable 키, secret 키를 사용자가 직접 `.env.local`에 넣음(`.env.example`의 이름대로)
- [ ] 오픈라우터 키를 사용자가 직접 `.env.local`의 `OPENROUTER_API_KEY`에 넣음
- [ ] Supabase MCP를 이 폴더에서 local 범위, `project_ref=<프로젝트 ID>`로 연결하고 `/mcp`로 인증함(강의 8.4.2.2목)
- [ ] 학번 끝 4자리를 클로드에게 알려 줌(`submitter`용)
- [ ] 확인: 클로드가 Supabase MCP로 표 목록을 불러 빈 목록이 나옴

## Task 1: 시험 계획 문서

**Files:** Create: `docs/TEST-PLAN.md`

- [ ] **Step 1:** PRD의 F0~F11, R1~R22, C1~C11과 DESIGN 10장의 거절 확인 항목을 시험 목록으로 옮김. 시험마다 ID(`T-F3-1`, `T-R11-2`, `T-D-07` 등), 근거 번호, 방법(unit/db/deny/e2e/수동), 기대 결과, 담당 Task 번호를 적음
- [ ] **Step 2:** 공고 3.1.1항 기본 기능 ①~⑧을 e2e 시험 8개로 따로 표에 둠(Task 13이 구현함)
- [ ] **Step 3:** 커밋 `docs: TEST-PLAN 작성` + 태그 `QZ_01_01` + 푸시

## Task 2: Next.js 뼈대, 시각·결과 도우미, 바닥글, 첫 배포

**Files:**
- Create: Next.js 프로젝트 파일(`create-next-app`: TypeScript, App Router, ESLint, `src/` 없음, Tailwind 사용), `lib/time.ts`, `lib/result.ts`, `lib/build-info.ts`, `components/Footer.tsx`, `app/layout.tsx`, `vitest.config.ts`, `.env.example`
- Test: `tests/unit/time.test.ts`, `tests/unit/result.test.ts`, `tests/unit/build-info.test.ts`

**Interfaces:**
- Produces:
  - `parseKstInput(raw: string): Date` — 시간대가 없으면 `+09:00`, 초는 있어도 없어도 됨. 형식이 틀리면 `Error('막힘: 시각 형식이 올바르지 않음')`
  - `formatKst(d: Date | string): string` — `'2026-12-15 09:00'` 꼴
  - `toBlocked(err: unknown): string` — 메시지가 「막힘」으로 시작하면 그대로, 아니면 `'막힘: 요청을 처리하지 못했습니다'`
  - `buildSha(): string` — `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? VERCEL_GIT_COMMIT_SHA`의 앞 7자리, 없으면 `'local'`
  - `SUBMITTER: string` — `'<학번 끝 4자리> 박신우'`

- [ ] **Step 1:** `npx create-next-app@16 .` 로 현재 폴더에 만듦(기존 `docs/`, `CLAUDE.md`, `.gitignore`는 유지. 생성된 `.gitignore` 내용은 기존 파일에 합침). `npm i -D vitest` 후 `"test": "vitest run tests/unit"` 스크립트 추가
- [ ] **Step 2: 실패하는 시험 작성**
```ts
// tests/unit/time.test.ts
expect(parseKstInput('2026-12-15T09:00').toISOString()).toBe('2026-12-15T00:00:00.000Z')
expect(parseKstInput('2026-12-15T09:00:00').toISOString()).toBe('2026-12-15T00:00:00.000Z')
expect(parseKstInput('2026-12-15T09:00:00+09:00').toISOString()).toBe('2026-12-15T00:00:00.000Z')
expect(parseKstInput('2026-12-15T00:00:00Z').toISOString()).toBe('2026-12-15T00:00:00.000Z')
expect(() => parseKstInput('12/15 9시')).toThrow(/^막힘/)
expect(formatKst('2026-12-15T00:00:00Z')).toBe('2026-12-15 09:00')
// tests/unit/result.test.ts
expect(toBlocked(new Error('막힘: 이미 냈음'))).toBe('막힘: 이미 냈음')
expect(toBlocked(new Error('duplicate key value violates unique constraint'))).toBe('막힘: 요청을 처리하지 못했습니다')
// tests/unit/build-info.test.ts
vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abcdef1234567'); expect(buildSha()).toBe('abcdef1')
```
- [ ] **Step 3:** `npm test` → FAIL(함수 없음)
- [ ] **Step 4:** 세 도우미를 구현함. `TZ` 환경 변수와 무관하게 동작해야 함(`TZ=UTC npm test`로도 확인)
- [ ] **Step 5:** `Footer`: `<span data-testid="build-sha">{buildSha()}</span> <span data-testid="submitter">{SUBMITTER}</span>`를 루트 레이아웃의 모든 화면 아래에 둠
- [ ] **Step 6:** `npm test`, `npm run build` → 모두 성공
- [ ] **Step 7:** 커밋 → 사용자가 Vercel에서 저장소를 가져와 배포함(Production 브랜치 `main`) → 배포 주소의 첫 화면을 비로그인 창으로 열어 `build-sha`가 마지막 커밋의 앞 7자리와 같은지 확인함(다르면 Vercel의 System Environment Variables 설정을 확인함)
- [ ] **Step 8:** 태그 `QZ_02_01` + 푸시

## Task 3: 클로드 도구(서브에이전트, 스킬, 커스텀 명령어)

공고 3.2-7, 3.3-3의 필수 산출물이며, 뒤 작업에서 계속 씀.

**Files:**
- Create: `.claude/agents/security-reviewer.md`(RLS·함수·비밀 값 검토, 모델 opus), `.claude/agents/rule-checker.md`(공고 2장·PRD R/C와 코드 대조, 모델 sonnet), `.claude/agents/qa-tester.md`(Playwright로 배포 앱 시험, 모델 sonnet)
- Create: `.claude/skills/deny-check/SKILL.md`(publishable 키와 일반 로그인으로 `scripts/deny-check.mjs`를 돌리고 결과 원문을 그대로 보고함. 결과를 요약만 하지 않음)
- Create: `.claude/commands/check-testids.md`(공고 2.6.11항 점검 코드를 Playwright로 화면마다 실행하고 ①·② 줄을 그대로 보고함)

- [ ] **Step 1:** 세 에이전트 파일: 각자 맡은 일, 읽을 문서(공고, PRD, DESIGN), **"실행하지 않은 확인을 확인했다고 쓰지 않음, 근거(명령과 출력)를 붙임"** 규칙을 넣음
- [ ] **Step 2:** 스킬과 명령어 파일 작성
- [ ] **Step 3:** 확인: 새 세션에서 `/check-testids`가 명령 목록에 보이고, 에이전트 3개가 `/agents`에 보임
- [ ] **Step 4:** 커밋 + 태그 `QZ_03_01`

## Task 4: DB 기본 구조(테이블, 제약, RLS, 권한) + DB 시험 틀

**Files:**
- Create: `supabase/migrations/0001_schema.sql`, `tests/db/helpers.ts`, `tests/db/schema.test.ts`, `vitest.db.config.ts`(순서대로 실행, 시간 제한 30초), `scripts/deny-check.mjs`(뼈대)
- Modify: `package.json`(`"test:db": "vitest run -c vitest.db.config.ts"`, `"deny": "node scripts/deny-check.mjs"`)

**Interfaces:**
- Produces(tests/db/helpers.ts):
  - `anon(): SupabaseClient` — publishable 키, 비로그인
  - `asGrader(who: 'setter1'|'setter2'|'player1'|'player2'|'player3'): Promise<SupabaseClient>` — `.env.grader` 계정으로 로그인
  - `admin(): SupabaseClient` — secret 키. **시험 준비(시각 옮기기)에만** 씀
  - `shiftContest(id: string, startsInSec: number, durationSec: number): Promise<void>` — admin으로 `starts_at`/`ends_at`를 직접 바꿈
  - `backdateAttempt(id: string, seconds: number): Promise<void>` — admin으로 `started_at`을 `now() - seconds`로 옮김
  - `fakeAttempt(contestId: string, who: GraderKey, startedAt: Date, submittedAt: Date | null, score: number | null, isLate: boolean): Promise<string>` — admin으로 응시 행을 직접 넣음(순위표 시험 준비용)
  - `type GraderKey = 'setter1'|'setter2'|'player1'|'player2'|'player3'`
- Produces(DB): DESIGN 4.1절의 테이블 7개(`qz_profiles`, `qz_contests`, `qz_contest_sources`, `qz_questions`, `qz_attempts`, `qz_responses`, `qz_ai_logs`), 제약, RLS, 5.2절 select 정책, `private` 스키마, `private.qz_norm(text) returns text`

- [ ] **Step 1: 실패하는 시험 작성**(`tests/db/schema.test.ts`)
  - `anon cannot insert/update/delete any qz table`: 7개 표 각각 `anon().from(t).insert({})`의 `error`가 있음
  - `authenticated cannot write any qz table`: player1과 setter1로 7개 표에 insert, update(`score`, `role`, `approved`, `correct_choice` 등), delete를 하면 모두 오류이거나 바뀐 행이 0개(R20)
  - `anon cannot read questions/sources/attempts/responses/profiles`: 결과가 빈 배열이거나 오류
  - `anon can read qz_contests`: `error`가 null
  - `qz_norm is not callable via rpc`: `anon().rpc('qz_norm', …)`의 `error`가 있음
  - `contest duration check`: admin으로 길이 5분 59초 대회를 넣으면 제약 위반, 6분과 24시간은 성공
- [ ] **Step 2:** `npm run test:db` → FAIL(표 없음)
- [ ] **Step 3:** `0001_schema.sql` 작성(DESIGN 4.1, 5.1, 5.2절). 테이블마다 `alter table … enable row level security`, `revoke all … from anon, authenticated`, 5.2절의 `grant select`와 정책. `create schema private`, `revoke all on schema private from public, anon, authenticated`
- [ ] **Step 4:** SQL 파일을 보여 주고 사용자 승인을 받은 뒤 Supabase MCP `apply_migration`으로 적용함(보고서용 「MCP로 접근 설정을 바꾼 대화 화면」)
- [ ] **Step 5:** `npm run test:db` → PASS. Supabase MCP로 표와 정책 목록을 확인함(보고서용 「MCP로 확인한 대화 화면」)
- [ ] **Step 6:** 커밋 + 태그 `QZ_04_01`

## Task 5: 이메일 가입 제한, 역할 함수, 채점용 계정

**Files:**
- Create: `supabase/migrations/0002_signup_guard.sql`, `0003_profiles.sql`, `scripts/seed-graders.mjs`, `tests/db/auth.test.ts`

**Interfaces:**
- Produces: `public.qz_set_role(p_role text, p_display_name text) returns void`, `private.signup_allowlist(email text primary key)`(공고 4.2절 표의 5개 주소)
- Produces: `node scripts/seed-graders.mjs` — 5개 계정을 만들거나 맞추고 프로필을 넣음. 출력은 `setter1 ok` 꼴, 비밀번호는 출력하지 않음

- [ ] **Step 1: 실패하는 시험 작성**
  - `email signup outside allowlist is rejected`: `anon().auth.signUp({ email: 'random-<시각>@example.com', password: 'x'.repeat(12) })`의 `error`가 있음
  - `grader accounts can log in`: 5개 계정 모두 `signInWithPassword` 성공
  - `grader profiles have fixed roles and names`: 각 계정이 `from('qz_profiles').select()`로 자기 행 1개만 읽고, `role`과 `display_name`이 공고 4.2절 표와 같음
  - `role cannot be changed`: setter1이 `rpc('qz_set_role', {p_role:'player', p_display_name:'x'})` → `error.message`가 「막힘」으로 시작함
  - `profile update is denied`: player1이 `from('qz_profiles').update({role:'setter'}).eq('user_id', 자기 id)` → 바뀐 행 0개 또는 오류. 다시 읽어도 `player`
- [ ] **Step 2:** `npm run test:db -- auth` → FAIL
- [ ] **Step 3:** 1안(Before User Created 훅)을 Supabase 대시보드에서 쓸 수 있는지 사용자와 확인함. 쓸 수 없으면 2안(`auth.users`의 `before insert` 트리거)으로 함. 어느 쪽인지 커밋 메시지와 README에 적음
- [ ] **Step 4:** `0002`, `0003` 작성 → 사용자 승인 → MCP로 적용 → `node scripts/seed-graders.mjs`
- [ ] **Step 5:** `npm run test:db -- auth` → PASS
- [ ] **Step 6:** 커밋 + 태그 `QZ_05_01`

## Task 6: 앱 로그인(이메일, 깃허브), 역할 선택, 로그아웃

**Files:**
- Create: `lib/supabase/server.ts`, `lib/supabase/browser.ts`, `proxy.ts`, `app/login/page.tsx`, `app/login/actions.ts`, `app/auth/callback/route.ts`, `app/onboarding/page.tsx`, `app/onboarding/actions.ts`, `components/ResultBox.tsx`, `tests/e2e/auth.spec.ts`, `playwright.config.ts`
- Modify: `app/layout.tsx`(머리말: 표시 이름, `logout`)

**Interfaces:**
- Produces: `createServerSupabase(): Promise<SupabaseClient>`(쿠키 `getAll`/`setAll`), `createBrowserSupabase(): SupabaseClient`, `getProfile(): Promise<{ user_id: string; display_name: string; role: 'setter'|'player' } | null>`
- Produces: `<ResultBox message?: string />` — `<p data-testid="result" role="status">`

- [ ] **Step 1: 실패하는 시험 작성**(`tests/e2e/auth.spec.ts`, `BASE_URL` 기본 `http://localhost:3000`)
  - `email login shows display name and logout`: `/login`에서 `login-email`, `login-password`를 채우고 `login-submit` → 첫 화면에 「출제자1」과 `logout`이 보임
  - `wrong password shows 막힘`: `result`가 「막힘」으로 시작함
  - `github button goes to github`: `login-github`를 누르면 주소가 `github.com`으로 바뀜
  - `logout returns to anonymous`: `logout` → `/login` 링크가 보임
  - `callback ignores next param`: `/auth/callback?next=//example.com`이 외부로 보내지 않음(주소의 출처가 그대로임)
- [ ] **Step 2:** `npx playwright test auth` → FAIL
- [ ] **Step 3:** 구현. `proxy.ts`는 `getClaims()`로 세션을 갱신하고, 프로필이 없는 로그인 사용자를 `/`, `/login`, `/auth/*`, `/contests/*/leaderboard`, `/api/health`를 뺀 화면에서 `/onboarding`으로 보냄. 온보딩의 표시 이름 기본값은 `user_metadata.user_name`만 씀
- [ ] **Step 4:** 사용자가 깃허브 OAuth App과 Supabase GitHub 공급자, URL Configuration을 설정함(강의 8.5.2.1목. Client secret은 대시보드에만 붙여 넣음. 보고서용으로 설정 화면을 캡처함)
- [ ] **Step 5:** `npx playwright test auth` → PASS. 사용자가 배포 앱에서 자기 깃허브 계정으로 로그인해 역할을 고르는 화면을 캡처함(공고 3.3-7)
- [ ] **Step 6:** 커밋 + 태그 `QZ_06_01`

## Task 7: 대회 개최와 대회 목록

**Files:**
- Create: `supabase/migrations/0004_contests.sql`, `tests/db/contests.test.ts`, `app/contests/new/page.tsx`, `app/contests/actions.ts`, `app/contests/[id]/page.tsx`(공개 부분), `tests/e2e/contest.spec.ts`
- Modify: `app/page.tsx`(대회 목록, `contest-link`의 글자는 대회 제목, 출제자에게 `contest-new`)

**Interfaces:**
- Produces(DB): `qz_create_contest(p_title text, p_starts_at timestamptz, p_ends_at timestamptz) returns uuid`, `qz_update_contest(p_id uuid, p_title text, p_starts_at timestamptz, p_ends_at timestamptz) returns void`, `qz_contest_info(p_contest_id uuid) returns jsonb`(`id, title, starts_at, ends_at, reveal_at, status('before'|'running'|'ended'|'revealed'), approved_count, is_setter, my_attempt: {id, submitted} | null, server_now`)
- Produces(app): `createContest(formData): Promise<{ message: string; id?: string }>`

- [ ] **Step 1: 실패하는 시험 작성**(`tests/db/contests.test.ts`)
  - `player cannot create contest` → 「막힘」
  - `anon cannot create contest` → 오류(실행 권한 없음 또는 「막힘」)
  - `starts_at must be in the future`: `now() - 1분` → 「막힘」
  - `duration bounds`: 5분 59초 → 「막힘」, 6분 → 성공, 24시간 → 성공, 24시간 1초 → 「막힘」
  - `other setter cannot update`: setter2가 setter1의 대회를 수정 → 「막힘」
  - `started contest cannot be moved to the future`: `shiftContest(id, -60, 600)` 뒤 setter1이 시작을 내일로 수정 → 「막힘」
  - `contest_info works for anon` → `status`가 있고 `approved_count`가 0
- [ ] **Step 2:** `npm run test:db -- contests` → FAIL
- [ ] **Step 3:** `0004` 작성 → 승인 → MCP로 적용. `qz_create_contest`는 빈 `qz_contest_sources` 행도 만듦
- [ ] **Step 4:** 화면 구현. 시각 칸은 `datetime-local`, 서버에서 `parseKstInput`. 저장 뒤 대회 화면으로 감. 대회 화면은 제목, 시각(KST), 상태, `leaderboard-link`를 보임
- [ ] **Step 5:** e2e `setter creates contest with KST times`: `contest-starts`에 `2026-12-15T09:00`을 넣어 저장하면 대회 화면에 `2026-12-15 09:00`이 보임(로컬 `TZ=UTC`로 서버를 띄워도 같음)
- [ ] **Step 6:** `npm run test:db -- contests`, `npx playwright test contest` → PASS
- [ ] **Step 7:** 커밋 + 태그 `QZ_07_01`

## Task 8: 자료, 문항, 승인 검사

**Files:**
- Create: `supabase/migrations/0005_questions.sql`, `tests/db/questions.test.ts`, `app/contests/[id]/SetterPanel.tsx`, `app/contests/[id]/questions/actions.ts`, `tests/e2e/questions.spec.ts`

**Interfaces:**
- Produces(DB): `qz_save_source(p_contest_id uuid, p_text text) returns void`, `qz_save_question(p_contest_id uuid, p_body text, p_choices text[], p_correct smallint, p_criterion text, p_evidence text, p_evidence_source text, p_origin text default 'manual') returns uuid`, `qz_update_question(p_id uuid, p_body text, p_choices text[], p_correct smallint, p_criterion text, p_evidence text, p_evidence_source text) returns void`, `qz_delete_question(p_id uuid) returns void`, `qz_approve_question(p_id uuid) returns void`
- Produces(app): `saveQuestion(formData)` — `source-text` 값이 비어 있지 않으면 먼저 `qz_save_source`를 부른 뒤 문항을 저장함

- [ ] **Step 1: 실패하는 시험 작성**(자료 `S = '서울은 대한민국의 수도이다.\n  인구는 약 940만 명이다.'`)
  - `approve ok`: 근거 `'인구는   약 940만 명이다.'`(공백이 여러 개), 출처 `'통계청 2025'` → 승인됨
  - `evidence not in source` → 「막힘」
  - `empty source blocks approval` → 「막힘」
  - `superlative needs criterion`: 본문 `'가장 큰 도시는?'`, 기준 빈 값 → 「막힘」. 선택지에 「최초」가 있어도 같음. 기준을 넣으면 승인됨
  - `empty evidence_source` → 「막힘」
  - `duplicate choices`: `['A','a ','B','C']` → 「막힘」. 빈 선택지 → 「막힘」
  - `player cannot read qz_questions`: player1의 `from('qz_questions').select('*')`와 `from('qz_responses').select('*, qz_questions(*)')`에 정답이 없음(빈 결과 또는 오류)
  - `other setter cannot save/approve` → 「막힘」
  - `after start: save/update/delete/approve/source are blocked`: `shiftContest(id, -60, 600)` 뒤 다섯 함수 모두 「막힘」
  - `update cannot move question`: `qz_update_question`에 `contest_id` 인자가 없음(호출하면 오류)
  - `editing approved question returns it to draft`
  - `source change revokes approval when evidence disappears`
  - `21 approvals allowed`: 승인 21개 성공(C8)
- [ ] **Step 2:** `npm run test:db -- questions` → FAIL
- [ ] **Step 3:** `0005` 작성(승인 검사는 `private` 도우미로) → 승인 → MCP로 적용
- [ ] **Step 4:** `SetterPanel`: `source-text`, `source-save`, `ai-draft`, 문항 양식(`question-body`, `question-choice-1`~`4`, `question-correct`, `question-criterion`, `question-evidence`, `question-evidence-source`, `question-save`), 초안 목록(초안마다 본문과 `question-approve`를 한 상자에), 승인한 문항 목록(승인 단추 없음), 「응시 목록」 링크. 시작 뒤에는 양식 대신 「대회가 시작되어 고칠 수 없음」
- [ ] **Step 5:** e2e `grader-style question entry`: 자료 칸만 채우고(`source-save`를 누르지 않음) 문항 양식 6칸을 채워 `question-save` → 그 본문이 보이는 초안의 `question-approve` → `result`가 「승인됨」, 승인 목록에 보임
- [ ] **Step 6:** 시험 모두 PASS → 커밋 + 태그 `QZ_08_01`

## Task 9: 응시 시작, 이어 풀기, 답 저장, 제출

**Files:**
- Create: `supabase/migrations/0006_attempts.sql`, `tests/db/attempts.test.ts`, `app/contests/[id]/PlayerPanel.tsx`, `app/contests/[id]/attempt/page.tsx`, `app/contests/[id]/attempt/AttemptClient.tsx`, `app/contests/[id]/attempt/actions.ts`, `tests/e2e/attempt.spec.ts`

**Interfaces:**
- Produces(DB): `qz_start_attempt(p_contest_id uuid) returns uuid`, `qz_get_attempt(p_attempt_id uuid) returns jsonb`(`id, contest_id, started_at, server_now, submitted, leave_count, questions: [{ question_id, body, choices: text[4](보이는 순서), my_shown_pos: int | null }]`), `qz_save_answer(p_attempt_id uuid, p_question_id uuid, p_shown_pos smallint) returns void`, `qz_submit(p_attempt_id uuid) returns jsonb`(`status: 'submitted'|'late', score int, elapsed_sec int`)
- Consumes: Task 4 `shiftContest`, `backdateAttempt`

- [ ] **Step 1: 실패하는 시험 작성**(승인 문항 5개인 대회를 시작 상태로 옮겨 씀)
  - `setter cannot attempt own contest` → 「막힘」
  - `before start / after end` → 「막힘」(`starts_at <= now() < ends_at`)
  - `needs 5..20 approved`: 4개 → 「막힘」, 21개 → 「막힘」, 5개와 20개 → 성공
  - `start twice` → 두 번째 「막힘」. `start twice concurrently`: `Promise.all`로 동시에 2번 → 응시 행 1개
  - `get_attempt hides answers`: 응답 JSON 어디에도 `correct_choice`, `evidence`, `criterion` 키가 없음
  - `other player cannot get/save/submit/leave` → 「막힘」
  - `resume keeps order and answers`: `save_answer` 뒤 `get_attempt`를 다시 부르면 같은 순서, 같은 `my_shown_pos`
  - `shown_pos maps to original`: 보이는 위치로 저장한 값이 `qz_responses.choice`(admin으로 읽음)에서 섞기 전 번호임
  - `question not in attempt` → 「막힘」. `shown_pos 0 or 5` → 「막힘」
  - `submit on time`: `backdateAttempt(id, 290)` 뒤 제출 → `submitted`(호출 지연을 감안해 290초로 둠. 정확히 300초 경계는 판정식 `now() - started_at <= interval '300 seconds'`을 코드 리뷰로 확인함). 정답 3개를 고른 경우 `score = 3`
  - `submit late`: `backdateAttempt(id, 301)` → `late`, `score = 0`
  - `submit after contest end within limit`: 대회 종료 뒤, 응시 시작 200초 뒤 제출 → `submitted`
  - `double submit` → 두 번째 「막힘」. `save after submit` → 「막힘」
  - `elapsed_sec floors`: `backdateAttempt(id, 61.9)` 뒤 바로 제출 → `elapsed_sec`가 61 또는 62(호출 지연), 소수점이 없음
- [ ] **Step 2:** `npm run test:db -- attempts` → FAIL
- [ ] **Step 3:** `0006` 작성 → 승인 → MCP로 적용. 섞기는 `qz_start_attempt` 안에서 `random()`으로 함
- [ ] **Step 4:** `PlayerPanel`: 응시한 적 없으면 `start-attempt`, 진행 중이면 「이어 풀기」 링크(표지 없음), 제출했으면 `my-answers-link`. `AttemptClient`: `attempt-question`(보이는 순서), 문항마다 `answer-choice` 단추 4개(누르면 저장), 서버 시각 기준 남은 시간, 5분 뒤 안내 문구(제출 단추는 그대로), `submit-answers`, `result`(「제출: 점수 N」 / 「지각: …」)
- [ ] **Step 5:** e2e `full attempt flow`와 `refresh resumes same attempt`
- [ ] **Step 6:** 시험 모두 PASS → 커밋 + 태그 `QZ_09_01`

## Task 10: 이탈 기록, 내 답안, 순위표, 응시 목록

**Files:**
- Create: `supabase/migrations/0007_results.sql`, `tests/db/results.test.ts`, `app/contests/[id]/my/page.tsx`, `app/contests/[id]/leaderboard/page.tsx`, `app/contests/[id]/attempts/page.tsx`, `tests/e2e/results.spec.ts`
- Modify: `AttemptClient.tsx`(이탈 감지)

**Interfaces:**
- Produces(DB): `qz_record_leave(p_attempt_id uuid) returns int`, `qz_my_result(p_contest_id uuid) returns jsonb`(`score, elapsed_sec, is_late, revealed, reveal_at, rows: [{ position, body, my_choice_text, correct_choice_text | null }]`), `qz_leaderboard(p_contest_id uuid) returns table(rank int, display_name text, score int, elapsed_sec int)`, `qz_attempt_list(p_contest_id uuid) returns table(display_name text, status text, score int, leave_count int)`

- [ ] **Step 1: 실패하는 시험 작성**
  - `leaderboard ties`: admin으로 응시 3개의 `started_at`, `submitted_at`, `score`, `is_late`를 직접 넣어 준비함: (5점, 61.2초), (5점, 61.9초), (4점, 30초) → 순위 `[1, 1, 3]`, 걸린 시간 `[61, 61, 30]`
  - `leaderboard excludes late and unsubmitted`
  - `leaderboard has no email or user_id`: 반환 열이 정확히 `rank, display_name, score, elapsed_sec`
  - `anon can read leaderboard`
  - `my_result before reveal has no correctness`: `correct_choice_text`가 모두 null, `revealed = false`
  - `my_result after reveal`: `shiftContest`로 종료 + 5분이 지나게 옮기면 `correct_choice_text`가 채워짐
  - `other setter cannot read attempt_list`, `player cannot read attempt_list` → 「막힘」
  - `leave increments only while in progress`: 제출 뒤 `record_leave` → 「막힘」
  - `player cannot read others' attempts`: player2의 `from('qz_attempts').select('*')`에 player1의 행이 없음
- [ ] **Step 2:** `npm run test:db -- results` → FAIL
- [ ] **Step 3:** `0007` 작성 → 승인 → MCP로 적용. 순위는 `floor(extract(epoch from submitted_at - started_at))::int`를 먼저 구한 뒤 `rank()`
- [ ] **Step 4:** 화면: 내 답안(`my-answers`, `my-score`, `my-answer-row`, `my-choice`, 공개 뒤 `correct-choice`. 공개 전 안내 문구는 행 밖), 순위표(`leaderboard-row` 안 `rank`, `name`, `score`, `elapsed`에 숫자만), 응시 목록(`leave-count`). 이탈 감지: `visibilitychange`(hidden)와 `blur` 가운데 먼저 온 것만 세고, `focus`/`visible`로 돌아올 때까지 다시 세지 않음. 안내 「응시 화면을 N번 벗어났습니다. 이 횟수는 출제자에게 보입니다.」
- [ ] **Step 5:** e2e `leave counted once per departure`(새 탭을 열었다 닫기 → 안내가 1번), `outsider reaches leaderboard from home`(비로그인으로 `/` → `contest-link` → `leaderboard-link` → `leaderboard-row`가 보임), `my-answer-row has no correctness words before reveal`
- [ ] **Step 6:** 시험 모두 PASS → 커밋 + 태그 `QZ_10_01`

## Task 11: AI 문항 초안

**Files:**
- Create: `supabase/migrations/0008_ai.sql`, `lib/ai/openrouter.ts`, `lib/ai/prompt.ts`, `app/api/ai-draft/route.ts`, `tests/unit/openrouter.test.ts`, `tests/db/ai.test.ts`

**Interfaces:**
- Produces: `type Draft = { body: string; choices: [string, string, string, string]; correct: 1|2|3|4; criterion: string; evidence: string; evidence_source: string }`
- Produces: `parseDrafts(text: string): Draft[]` — 형식이 틀리면 throw
- Produces: `generateDrafts(source: string, opts: { models: string[]; perModelMs: number; totalMs: number; fetchImpl?: typeof fetch }): Promise<{ ok: true; model: string; drafts: Draft[]; tries: Try[] } | { ok: false; tries: Try[] }>`, `type Try = { model: string; status: 'ok'|'timeout'|'http_error'|'empty'|'bad_format'; http_status?: number; duration_ms: number }`
- Produces(DB): `qz_ai_begin(p_contest_id uuid) returns uuid`, `qz_ai_finish(p_log_id uuid, p_model text, p_status text, p_http_status int, p_duration_ms int, p_draft_count int) returns void`

- [ ] **Step 1: 실패하는 단위 시험**(가짜 `fetchImpl`)
  - `falls back to next model on 429/empty/bad json/timeout`, `all fail returns ok:false with 3 tries`, `stops within totalMs`(각 모델이 응답하지 않을 때 `totalMs` 안에 끝남), `rejects openrouter/free in models`
- [ ] **Step 2:** 실패하는 DB 시험: `ai_begin: player/other setter/started contest → 막힘`, `per-user limit 3/min`, `ai_finish only once on own row`
- [ ] **Step 3:** FAIL 확인 → 구현(모델마다 20000ms, 전체 60000ms, `route.ts`의 `maxDuration = 90`, 모델 목록은 `OPENROUTER_MODELS`). 자료는 `qz_save_source` 뒤 DB에서 다시 읽음
- [ ] **Step 4:** 실제 호출로 무료 모델 후보를 시험해 1차~3차를 고르고 `.env.local`과 Vercel에 넣음(사용자가 Vercel 환경 변수 입력)
- [ ] **Step 5:** e2e `ai draft creates drafts or shows 실패`: `ai-draft`를 누르면 초안이 생기거나 `result`가 「실패」로 시작하고 손으로 넣는 칸 안내가 보임
- [ ] **Step 6:** 시험 모두 PASS → 커밋 + 태그 `QZ_11_01`

## Task 12: DB 깨우기

**Files:** Create: `app/api/health/route.ts`, `vercel.json`, `tests/unit/health.test.ts`

- [ ] **Step 1:** 실패하는 시험 `health returns ok and touches db`(Supabase 클라이언트를 가짜로 바꿔 `qz_contests`를 1건 읽는지 확인)
- [ ] **Step 2:** 구현. `vercel.json`: `{"crons":[{"path":"/api/health","schedule":"0 18 * * *"}]}`(매일 03:00 KST)
- [ ] **Step 3:** 배포 뒤 Vercel의 Cron 화면에서 수동 실행 → 응답 `ok` 확인
- [ ] **Step 4:** 커밋 + 태그 `QZ_12_01`

## Task 13: 화면 전체 시험(채점 프로그램처럼)

**Files:** Create: `tests/e2e/grader-flow.spec.ts`, `tests/e2e/xss.spec.ts`

- [ ] **Step 1:** 공고 3.1.1항 기본 기능 ①~⑧을 표지만으로 실행하는 시험 8개(채점용 계정 사용, 대회는 시험마다 새로 만들고 `shiftContest`로 시작 상태로 옮김)
- [ ] **Step 2:** `escapes html in names and bodies`: 문항 본문 `<img src=x onerror="window.__x=1">` → 화면에 글자로 보이고 `window.__x`가 undefined
- [ ] **Step 3:** 로컬(`npm run dev`)과 배포 주소(`BASE_URL=https://…`)에서 모두 PASS
- [ ] **Step 4:** `/check-testids`로 화면마다 표지를 점검하고 ② 줄이 「없음」인지 확인
- [ ] **Step 5:** 커밋 + 태그 `QZ_13_01`

## Task 14: 거절 확인과 리뷰

**Files:** Modify: `scripts/deny-check.mjs`

- [ ] **Step 1:** DESIGN 10장과 TEST-PLAN의 거절 항목을 모두 넣음(publishable 키 + 채점용 계정 로그인만 사용. secret 키를 읽지 않음). 항목마다 `PASS/FAIL 항목 이름 — 응답 요약(status, code)`을 한 줄로 출력함
- [ ] **Step 2:** `npm run deny` → 원문을 그대로 보고함. FAIL이 있으면 **고치기 전에 커밋**하고 사용자에게 알림
- [ ] **Step 3:** `security-reviewer`, `rule-checker` 에이전트로 전체를 검토함. 지적마다 직접 실행한 확인 결과를 붙여 받아들일지 정함
- [ ] **Step 4:** 고친 뒤 `npm run deny`, `npm run test:db`, `npx playwright test` 모두 PASS → 커밋 + 태그 `QZ_14_01`

## Task 15: 마감 준비 문서와 DB 정의

**Files:** Create: `README.md`, `db/schema.sql`

- [ ] **Step 1:** Supabase MCP로 현재 테이블, 제약, 정책, 함수를 SQL로 내보내 `db/schema.sql`에 둠
- [ ] **Step 2:** `README.md`: 앱 주소, 역할마다 3줄 안팎의 쓰는 법, 접근 제한 방식 「2가지 방식을 함께 씀」과 그 설명, 2.7.3항에서 더하거나 바꾼 테이블과 열(DESIGN 4.1절의 ★), 가입 제한 방식(1안 또는 2안), 문서 경로
- [ ] **Step 3:** PRD 9.1절 목록과 저장소를 대조함(빠진 파일 0개)
- [ ] **Step 4:** 커밋 + 태그 `QZ_15_01`

## Task 16: 마감(12/14, 사용자와 함께)

- [ ] PRD 9.2절 절차대로 `final` 태그, `git push origin main --tags`, `git clone . ../제출용`, `tar`로 zip, `.git/HEAD` 확인
- [ ] 배포 주소에서 `build-sha`가 `final`의 커밋과 같은지 확인
- [ ] 마감 뒤: 아무것도 바꾸지 않음. 12/15 08:00 전에 저장소 공개 전환, Supabase가 깨어 있는지 확인
