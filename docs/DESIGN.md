<!-- 생성: 2026-11-27 12:45 KST -->
# DESIGN: 공정한 온라인 퀴즈 대회 웹 앱

- 판: v0.3 (2026-11-27, 이메일 가입 제한 결정 반영. v0.2는 다른 클로드 세션의 허점·공고 대조 검토를 반영한 판이며, 검토 전 판은 커밋 `cce6175`) / 근거: `docs/PRD.md` v0.2, 공고(`docs/공고/기말 과제 공고 261126.md`)
- 우선순위: 공고 > CLAUDE.md > PRD > 이 문서. R·F·C 번호는 PRD의 번호임
- 기술 확인(2026-11-27): Next.js 16.4, React 19.3, @supabase/ssr 0.12, @supabase/supabase-js 2.119. Next.js 16에서 `middleware.ts`는 `proxy.ts`로 이름이 바뀜(공식 문서)

---

## 1. 설계 결정

### A1 규칙을 판정하는 곳 → **DB 함수(Supabase RPC)**
| 방식 | 장점 | 단점 |
|---|---|---|
| **DB 함수(선택)** | 판정하는 곳이 한 곳임. 채점 프로그램이 publishable 키와 로그인 토큰으로 함수를 직접 불러도 같은 검사를 거침. 서버가 secret 키를 거의 쓰지 않음. 동시 요청은 DB 제약과 트랜잭션이 막음 | 규칙을 SQL(PL/pgSQL)로 써야 함 |
| Next.js 서버 코드 | TypeScript로 씀 | secret 키가 RLS를 무시하므로 서버 코드 실수가 곧 허점이 됨. 동시 요청을 따로 다뤄야 함 |
| 섞어 쓰기 | — | 규칙마다 판정하는 곳이 달라 빈틈이 생기고 보고서에 설명하기 어려움 |

- 사용자가 1번(DB 함수)을 골랐음(2026-11-27)
- 이 결정에 따라 접근 제한은 아래처럼 나뉨(README에는 「2가지 방식을 함께 씀」으로 적음)
  - **DB(강의 8장 방식)**: 모든 `qz_` 테이블에 RLS를 켬. 브라우저와 서버 모두 테이블에 직접 쓰지 못함. 쓰기와 민감한 읽기는 `security definer` 함수만 함
  - **서버(강의 7장 방식)**: Next.js 서버가 로그인 사용자의 세션으로 함수를 부르고, 화면에 필요한 값만 골라 내려보냄. 비밀 값(오픈라우터 키)을 쓰는 AI 호출은 서버에서만 함

### A2 secret 키를 쓰는 곳
- **채점용 계정 생성 스크립트 1곳만**(로컬에서 실행함. Vercel에는 secret 키를 넣지 않음)
- 앱(Next.js)은 publishable 키와 로그인 세션만 씀. 따라서 앱 코드에 실수가 있어도 DB 규칙을 넘을 수 없음

---

## 2. 시스템 구조

```
[브라우저]
  │  publishable 키 + 로그인 쿠키
  │  (화면에서는 공개 읽기와 함수 호출만 함)
  ▼
[Next.js on Vercel]
  ├─ proxy.ts ─────────── 세션 갱신(getClaims), 역할이 없으면 /onboarding으로 보냄
  ├─ Server Components ── 사용자 세션으로 RPC나 공개 읽기를 하고 필요한 값만 그림
  ├─ Server Actions ───── 폼 제출 → RPC 호출 → 결과 문구(제출/지각/막힘)를 돌려줌
  └─ /api/ai-draft ────── 오픈라우터 호출(키는 서버 환경 변수) → 초안을 RPC로 저장
  │  publishable 키 + 사용자 JWT
  ▼
[Supabase]
  ├─ Auth: 이메일/비밀번호(확인 메일 끔), 깃허브 OAuth
  ├─ qz_ 테이블: RLS 켬, anon과 authenticated에 insert/update/delete 권한 없음
  └─ qz_ 함수(security definer, search_path 고정): 모든 규칙(R1~R21)을 판정함
```

- 브라우저에서 Supabase를 직접 부르는 곳은 최소로 줄임. 로그인과 로그아웃, 깃허브 OAuth 시작만 브라우저 클라이언트를 씀. 그 밖에는 모두 Server Component나 Server Action에서 부름
- 그래도 채점 프로그램은 publishable 키로 테이블과 함수를 직접 부를 수 있다고 가정함. 그래서 DB 쪽이 마지막 방어선임

---

## 3. 인증과 역할

### 3.1 로그인
- `@supabase/ssr`로 브라우저 클라이언트와 서버 클라이언트를 만듦. 서버 쿠키는 `getAll`/`setAll`로 다룸(구현 때 공식 문서로 다시 확인함)
- `proxy.ts`가 요청마다 세션을 갱신함. 서버 쪽 보호는 `supabase.auth.getClaims()`로 하고 `getSession()`을 믿지 않음
- 이메일/비밀번호: Supabase Auth의 `Confirm email`을 끔(채점용 계정이 바로 로그인되어야 함. 공고 4.2-1)
- 깃허브: Supabase GitHub 공급자 + 깃허브 OAuth App(강의 8.5.2절). `redirectTo`는 배포 주소의 `/auth/callback`이고, 콜백에서 세션을 교환한 뒤 첫 화면으로 보냄
  - 콜백은 `next` 인자와 `x-forwarded-host` 헤더를 쓰지 않음. 언제나 같은 출처의 `/`로 보냄(열린 리디렉션 방지)
  - Supabase의 `Site URL`과 `Redirect URLs`에는 배포 주소만 정확히 넣음(`*.vercel.app` 같은 와일드카드를 쓰지 않음)
- **이메일 가입 제한(Q1, 사용자 결정 2026-11-27)**: 이메일/비밀번호 계정은 채점용 5개 주소(공고 4.2절 표)만 만들 수 있음. 깃허브 가입은 열어 둠
  - 이유: 누구나 publishable 키로 `signUp`을 불러 계정을 늘리면, 다른 계정으로 응시해 문항을 미리 보거나 AI 한도를 우회할 수 있음. 채점은 채점용 계정 5개로만 하므로(공고 3.1.3) 영향이 없음
  - 1안: Supabase Auth의 **Before User Created 훅**(Postgres 함수)이 공급자가 이메일이고 주소가 허용 목록에 없으면 거절함. 허용 목록은 `private` 스키마의 표에 둠(주소는 공고에 공개된 값이라 비밀이 아님)
  - 2안(1안을 무료 요금제에서 쓸 수 없을 때): `auth.users`에 대한 `before insert` 트리거가 같은 검사를 함. 어느 쪽을 썼는지 README에 적음
  - 확인: publishable 키로 허용 목록 밖의 주소로 `signUp`을 불러 거절되는지 거절 확인 스크립트에 넣음
- 로그인 칸은 `/login`에 둠(`login-email`, `login-password`, `login-submit`, `login-github`). 첫 화면에는 `/login` 링크를 둠. 로그아웃(`logout`)은 화면 위쪽 머리말에 둠

### 3.2 역할(D2, R1)
- `qz_profiles` 행이 없는 로그인 사용자 = 역할을 아직 정하지 않은 사용자. `proxy.ts`가 공개 화면을 뺀 모든 화면에서 `/onboarding`으로 보냄
- `/onboarding`에서 표시 이름과 역할을 골라 `qz_set_role(p_role, p_display_name)`를 부름
  - 표시 이름은 깃허브 아이디(`user_name`)가 있을 때만 미리 채우고, 없으면 비워 둠. **이메일이나 이메일 앞부분으로 채우지 않음**(순위표에 이메일이 보이면 안 됨. 공고 2.3-4)
  - 역할과 권한 판정에 `auth.jwt()`의 `user_metadata`를 쓰지 않음. 사용자가 직접 바꿀 수 있기 때문임. 역할은 언제나 `qz_profiles.role`에서 읽음
  - 함수는 행이 없을 때만 넣음. 행이 이미 있으면 「막힘: 역할은 바꿀 수 없음」
  - `role`은 `setter`/`player`만 허용함(check 제약)
- 표시 이름은 처음 정한 뒤 바꾸지 않음(바꾸는 기능을 두지 않음)
- 채점용 계정 5개는 스크립트가 계정과 프로필을 함께 만듦(9장)

---

## 4. 데이터 모델

공고 2.7.3항의 테이블과 열 이름은 그대로 둠. 더한 열과 표는 ★로 표시하고 README에 적음.

### 4.1 테이블

**`qz_profiles`**
| 열 | 형 | 제약 |
|---|---|---|
| `user_id` | uuid | PK, `auth.users(id)` 참조, on delete cascade |
| `display_name` | text | not null, 앞뒤 공백 제거 뒤 1~30자 |
| `role` | text | not null, check in (`setter`, `player`) |
| ★`created_at` | timestamptz | default now() |

**`qz_contests`**
| 열 | 형 | 제약 |
|---|---|---|
| `id` | uuid | PK, default gen_random_uuid() |
| `setter_id` | uuid | not null, `qz_profiles(user_id)` 참조 |
| `title` | text | not null, 1~100자 |
| `starts_at`, `ends_at` | timestamptz | not null, check `ends_at - starts_at between 6분 and 24시간`(C7) |
| ★`created_at` | timestamptz | default now() |
- `starts_at > now()`는 시각에 따라 바뀌므로 제약이 아니라 저장 함수에서 검사함

**★`qz_contest_sources`**(대회 자료. 응시자와 외부인이 자료를 보고 답을 찾지 못하게 대회 표와 나눔)
| 열 | 형 | 제약 |
|---|---|---|
| `contest_id` | uuid | PK, `qz_contests(id)` 참조, on delete cascade |
| `source_text` | text | not null, default '' |
| `updated_at` | timestamptz | |

**`qz_questions`**
| 열 | 형 | 제약 |
|---|---|---|
| `id` | uuid | PK |
| `contest_id` | uuid | not null, 참조 |
| `body` | text | not null, 1자 이상 |
| `choices` | text[] | not null, check `array_length(choices, 1) = 4` |
| `correct_choice` | smallint | not null, check 1~4 |
| `approved` | boolean | not null, default false |
| ★`criterion` | text | 판단 기준(빈 값 허용. 승인 때 검사함) |
| ★`evidence` | text | 근거 문장 |
| ★`evidence_source` | text | 근거의 출처 |
| ★`origin` | text | check in (`manual`, `ai`) |
| ★`created_at`, `approved_at` | timestamptz | |

**`qz_attempts`**
| 열 | 형 | 제약 |
|---|---|---|
| `id` | uuid | PK |
| `contest_id` | uuid | not null |
| `player_id` | uuid | not null |
| `started_at` | timestamptz | not null, default now() |
| `submitted_at` | timestamptz | null이면 미제출 |
| `score` | int | null이면 미제출 |
| ★`is_late` | boolean | 제출할 때 정함 |
| ★`leave_count` | int | not null, default 0, check ≥ 0 |
| ★`question_order` | uuid[] | 응시 시작 때 섞은 문항 순서 |
| ★`choice_orders` | jsonb | 문항 id → 보여 줄 선택지 순서(예: `[3,1,4,2]`) |
- unique (`contest_id`, `player_id`) → 한 대회에 한 번만 응시함(R8). 동시에 두 번 눌러도 1개만 생김

**`qz_responses`**
| 열 | 형 | 제약 |
|---|---|---|
| `attempt_id` | uuid | `qz_attempts(id)` 참조 |
| `question_id` | uuid | `qz_questions(id)` 참조 |
| `choice` | smallint | check 1~4, **섞기 전 번호**(공고 2.7.3) |
| ★`updated_at` | timestamptz | |
- PK (`attempt_id`, `question_id`)

**★`qz_ai_logs`**(AI 호출 기록. 보고서 근거와 호출 횟수 제한에 씀)
- `id`, `contest_id`, `setter_id`, `model`, `status`(`ok`/`timeout`/`http_error`/`empty`/`bad_format`), `http_status`, `duration_ms`, `draft_count`, `created_at`

### 4.2 파생 값
- 정답 공개 시각 = `ends_at + interval '5 minutes'`(R16)
- 걸린 시간 = `floor(extract(epoch from submitted_at - started_at))`초(R13)
- 지각 = `submitted_at - started_at > interval '5 minutes'`(C5: 정확히 300초는 제한 시간 안임)

---

## 5. 권한(RLS와 테이블 권한)

### 5.1 원칙
- 모든 `qz_` 테이블에 RLS를 켬
- **테이블 권한**: Supabase는 `public` 스키마의 새 테이블과 함수에 `anon`, `authenticated`에게 직접 권한을 줌. 그래서 테이블마다 `revoke all ... from anon, authenticated` 뒤 5.2절의 `select`만 다시 줌(insert, update, delete, truncate, references, trigger는 없음). 쓰기는 함수만 함
- **함수 권한**: 함수마다 `revoke execute ... from public, anon, authenticated` 뒤 6장 표의 「호출자」 역할에만 grant함. `revoke ... from public`만으로는 막히지 않음
- **도우미 함수는 `private` 스키마**에 둠(`qz_norm`, 정답·점수 계산 도우미 등). `private`는 API에 노출하지 않으므로 RPC로 부를 수 없음
- 함수는 `security definer`이고 `set search_path = ''`로 고정하고, 모든 객체를 스키마 이름과 함께 씀(`public.qz_attempts`)
- `public`에 뷰를 두지 않음. 뷰는 기본으로 소유자 권한으로 실행되어 RLS를 건너뜀. 꼭 필요하면 `security_invoker = true`로 만듦
- `supabase_realtime` publication에 `qz_` 테이블을 넣지 않음
- **함수의 공통 머리**(모든 함수의 첫 부분)
  1. `if auth.uid() is null then raise` — 로그인이 필요한 함수
  2. 역할은 `if not exists (select 1 from public.qz_profiles where user_id = auth.uid() and role = 'setter') then raise` 꼴로 검사함. `if v_role <> 'setter'`는 `v_role`이 NULL이면 통과되므로 쓰지 않음
  3. 대상 행(대회 또는 응시)을 `select ... for update`로 잠근 뒤 소유자와 상태를 검사함
- 서버에서 받은 사용자 id를 인자로 받지 않음. 호출자는 언제나 `auth.uid()`임

### 5.2 읽기 정책(select)
| 테이블 | anon | authenticated |
|---|---|---|
| `qz_profiles` | 없음 | 자기 행만 |
| `qz_contests` | 모두(대회 목록, 화면) | 모두 |
| `qz_contest_sources` | 없음 | 그 대회 출제자만 |
| `qz_questions` | 없음 | 그 대회 출제자만(응시자는 함수로만 받음. C1, R16) |
| `qz_attempts` | 없음 | 자기 응시만 |
| `qz_responses` | 없음 | 자기 응시의 답만 |
| `qz_ai_logs` | 없음 | 자기 기록만 |
- 다른 사람의 표시 이름은 순위표와 응시 목록 함수로만 내려감(이메일은 어디에도 내려가지 않음)
- **`qz_questions`에 응시자용 정책을 절대 두지 않음.** RLS는 행 단위라서 응시자에게 행을 열면 `correct_choice`, `evidence`, `criterion`이 REST로 그대로 읽힘(`qz_responses?select=*,qz_questions(*)` 같은 임베딩 포함). 응시자는 `qz_get_attempt` 함수로 본문과 선택지만 받음
- `evidence`, `criterion`, `evidence_source`는 정답과 같은 등급으로 다룸. 응시자와 외부인에게 내려가는 응답에 넣지 않음

---

## 6. DB 함수(RPC)

오류는 `raise exception`으로 던지고, 메시지는 「막힘: 이유」 꼴로 씀. 서버가 그 문구를 `result`에 그대로 보임.

| 함수 | 호출자 | 하는 일 | 규칙 |
|---|---|---|---|
| `qz_set_role(role, display_name)` | authenticated | 프로필이 없을 때만 만듦 | R1 |
| `qz_create_contest(title, starts_at, ends_at)` | setter | `starts_at > now()`, 길이 6분~24시간을 검사하고 만듦. 빈 자료 행도 함께 만듦 | R3, R5, C7 |
| `qz_update_contest(id, title, starts_at, ends_at)` | 그 대회 setter | 대회 행을 잠그고 **저장된(옛) `starts_at > now()`** 를 검사함(이미 시작한 대회를 미래로 옮겨 되살리지 못하게 함). 새 값도 R5로 검사 | R3, R5, R7 |
| `qz_save_source(contest_id, text)` | 그 대회 setter | 시작 전에만. 저장한 뒤 승인한 문항의 근거를 다시 검사해, 새 자료에 근거가 없으면 그 문항을 초안으로 돌림 | R3, R7, R21 |
| `qz_save_question(contest_id, body, choices, correct, criterion, evidence, evidence_source, origin)` | 그 대회 setter | 초안(`approved=false`)으로 넣음. 시작 전에만. 입력 형식(선택지 4개, 정답 1~4)을 검사함 | R3, R4, R7 |
| `qz_update_question(id, …)` / `qz_delete_question(id)` | 그 대회 setter | 문항이 속한 대회의 소유자와 시작 전 여부를 검사함. **`contest_id`는 바꿀 수 없음**(인자로 받지 않음). 승인한 문항을 고치면 다시 초안으로 돌림 | R3, R7 |
| `qz_approve_question(id)` | 그 대회 setter | 시작 전에만. 승인 검사 4가지(C2~C4)를 모두 통과해야 승인함. 실패하면 「막힘: 이유」 | R7, R21 |
| `qz_contest_info(contest_id)` | anon, authenticated | 제목, 시각, 상태(시작 전, 진행 중, 종료, 정답 공개), 승인 문항 수, 호출자의 관계(출제자인지, 응시했는지) | — |
| `qz_start_attempt(contest_id)` | player | 출제자가 아니어야 함, `starts_at ≤ now() < ends_at`, 승인 문항 5~20개, 응시한 적 없어야 함. 문항 순서와 선택지 순서를 섞어 저장함 | R2, R6, R8, R14, C6, C8 |
| `qz_get_attempt(attempt_id)` | 그 응시의 player | 섞은 순서의 문항 본문과 선택지(정답 없음), 저장한 답(보이는 위치로 바꿈), 시작 시각, 서버 현재 시각, 이탈 횟수, 제출 여부 | R9, R14, R16 |
| `qz_save_answer(attempt_id, question_id, shown_pos)` | 그 응시의 player | 응시 행을 `for update`로 잠근 뒤 미제출일 때만. `question_id`가 그 응시의 `question_order`에 있는지, `shown_pos`가 1~4인지 검사함. 보이는 위치를 섞기 전 번호로 바꿔 저장함 | R10, R14 |
| `qz_submit(attempt_id)` | 그 응시의 player | `update ... where id = … and player_id = auth.uid() and submitted_at is null returning`으로 1회만. `submitted_at = now()`, 지각 판정, 점수 계산(지각이면 0). 「제출」 또는 「지각」 | R10~R13, C5 |
| `qz_record_leave(attempt_id)` | 그 응시의 player | 소유자 검사, 미제출일 때만 1 늘림 | R15 |
| `qz_my_result(contest_id)` | player | 자기 응시만. 자기 점수, 걸린 시간, 지각 여부, 문항별 내 선택. **정답 공개 시각이 지난 뒤에만** 정답을 넣음 | R17, R18 |
| `qz_leaderboard(contest_id)` | anon, authenticated | 제한 시간 안에 제출한 응시만. 걸린 시간을 **내림한 정수 초**로 먼저 구한 뒤 `rank() over (order by score desc, elapsed_sec asc)`(같은 점수, 같은 초는 같은 순위. 공고 2.3-4). 표시 이름, 점수, 걸린 시간 | R19 |
| `qz_attempt_list(contest_id)` | 그 대회 setter | 응시마다 표시 이름, 상태, 점수, 이탈 횟수(답안은 없음) | C11, R15 |
| `qz_ai_begin(contest_id)` / `qz_ai_finish(log_id, …)` | 그 대회 setter | 호출 전: 권한, 시작 전 여부, **사용자당 분당 3회·하루 30회와 앱 전체 하루 200회** 한도를 검사하고 기록 행을 만들어 id를 돌려줌. 호출 뒤: `qz_ai_begin`이 만든 자기 행만 한 번 갱신함 | C9, 허점 21 |

- 승인 검사(C2~C4)는 SQL 도우미 함수 `qz_norm(text)`(앞뒤 공백 제거, 연속 공백을 공백 1개로)를 씀
  - 최상급: 본문이나 선택지에 「가장」「최초」「최고」「제일」「최대」「최소」 가운데 하나가 있으면 `qz_norm(criterion) <> ''`여야 함
  - 근거: `qz_norm(evidence) <> ''`이고, `qz_norm(source_text)` 안에 `qz_norm(evidence)`가 부분 문자열로 있어야 함
  - 출처: `qz_norm(evidence_source) <> ''`
  - 선택지: `lower(qz_norm(choice))` 4개가 모두 비어 있지 않고 서로 달라야 함
- 섞기는 함수 안에서 `random()`으로 함. 섞기가 판정 결과(점수, 지각, 순위)에 영향을 주지 않으므로 채점을 두 번 해도 결과가 같음(공고 3.1.3)

---

## 7. 화면과 흐름

### 7.1 주소
| 주소 | 볼 수 있는 사람 | 내용 |
|---|---|---|
| `/` | 모두 | 대회 목록(`contest-link`), 로그인 링크 또는 내 이름과 `logout`, 출제자에게 `contest-new` |
| `/login` | 비로그인 | `login-email`, `login-password`, `login-submit`, `login-github`, `result` |
| `/auth/callback` | — | 깃허브 OAuth 세션 교환 |
| `/onboarding` | 역할이 없는 사용자 | 표시 이름, 역할 선택 |
| `/contests/new` | setter | `contest-title`, `contest-starts`, `contest-ends`, `contest-save`, `result` |
| `/contests/[id]` | 모두 | 제목, 시각(KST), 상태, `leaderboard-link`. 출제자: 자료(`source-text`, `source-save`, `ai-draft`), 문항 양식(`question-*`), 초안 목록과 `question-approve`, 「응시 목록」 링크. 응시자: `start-attempt`(응시한 적 없을 때만) 또는 「이어 풀기」 링크, `my-answers-link`. 공통 `result` |
| `/contests/[id]/attempt` | 그 대회 응시자 | `attempt-question`(보이는 순서), 문항마다 `answer-choice` 4개, 남은 시간, 이탈 안내, `submit-answers`, `result` |
| `/contests/[id]/my` | 응시자 | `my-answers` 안에 `my-score`, `my-answer-row`마다 `my-choice`, 공개 뒤에만 `correct-choice` |
| `/contests/[id]/leaderboard` | 모두 | `leaderboard-row`마다 `rank`, `name`, `score`, `elapsed`(숫자만) |
| `/contests/[id]/attempts` | 그 대회 setter | 응시마다 이름, 상태, 점수, `leave-count` |
- 모든 화면 아래(루트 레이아웃): `build-sha`, `submitter`

### 7.1.1 출제 화면의 배치(공고 2.6.4, 2.6.5, 2.6.10)
- 자료 칸(`source-text`)과 문항 양식은 같은 대회 화면에 둠
- **`question-save`와 `ai-draft`를 누르면, `source-text` 칸이 비어 있지 않을 때 먼저 `qz_save_source`로 자료를 저장함.** 채점 프로그램이 `source-save`를 누르지 않아도 근거 검사가 자료를 볼 수 있게 함. 칸이 비어 있으면 저장된 자료를 덮어쓰지 않음. `source-save` 단추도 따로 둠
- 초안 목록: 초안마다 한 상자 안에 본문과 `question-approve`를 함께 둠(채점 프로그램은 「그 본문이 보이는 초안」의 승인 단추를 누름)
- 승인한 문항은 별도 목록에 두고 `question-approve`를 두지 않음
- `contest-link`의 글자에는 대회 제목을 넣음(채점할 때마다 새 대회가 생기므로 제목으로 찾을 수 있게 함)

### 7.1.2 결과 문구(`result`)
- Server Action은 **모든 실패를 「막힘: 이유」로 바꿔** 보여 줌. AI 초안 실패만 「실패: 이유」로 보임. DB 오류 문구(`duplicate key`, `permission denied` 등)나 네트워크 오류를 그대로 보이지 않음
- 성공은 「제출」, 「지각」 등 정해진 첫 낱말로 시작함. 그 밖의 성공(저장, 승인)은 「저장됨」, 「승인됨」으로 씀

### 7.2 금지 동작의 화면 처리(공고 2.4)
- 역할에 맞지 않는 양식(응시자에게 문항 양식 등)은 숨김
- 시작 시각이 지난 대회는 출제 양식을 숨기고 「대회가 시작되어 고칠 수 없음」을 보임
- 승인 단추는 모든 초안에 보이고, 검사를 통과하지 못하면 누를 때 `result`에 「막힘: 이유」를 보임
- 응시 시작이 안 되는 경우(시작 전, 종료 뒤, 문항 수, 출제자 본인, 이미 응시함)에는 `start-attempt`를 보이되 누르면 「막힘: 이유」를 보임. 다만 진행 중인 응시가 있으면 `start-attempt` 대신 「이어 풀기」를 보임
- 어떤 경우든 DB 함수가 다시 검사함. 화면 처리는 보조임

### 7.3 응시 화면
- 한 화면에 모든 문항을 보임. 문항마다 선택지 4개를 단추(`answer-choice`)로 둠. 고르면 `qz_save_answer`로 바로 저장함(새로 고쳐도 고른 답이 남음)
- 남은 시간은 서버가 준 `started_at`과 서버 현재 시각의 차이로 계산함(브라우저 시계는 쓰지 않음)
- 5분이 지나면 「제한 시간이 지났습니다. 지금 제출하면 지각으로 기록됩니다.」를 보이고, **제출 단추는 그대로 둠**(자동 제출하지 않음)
- 이탈 기록: `visibilitychange`(hidden)와 `window` `blur`를 듣고, 한 번 벗어난 것을 1회로 셈(다시 돌아올 때까지 중복으로 세지 않음). `qz_record_leave`를 부르고 「응시 화면을 N번 벗어났습니다. 이 횟수는 출제자에게 보입니다.」를 보임
- 제출하면 `result`에 「제출: 점수 N」 또는 「지각: 제한 시간이 지나 0점으로 기록됨」을 보이고, 내 답안 링크를 보임

### 7.4 시각(공고 2.6.10)
- 입력: `datetime-local`. 서버(Server Action)가 문자열을 받아, 시간대가 없으면 `+09:00`을 붙이고(`2026-12-15T09:00` → `2026-12-15T09:00:00+09:00`) 시간대가 있으면 그대로 해석함. 초가 있는 형식(`…T09:00:00`)과 없는 형식을 모두 받음. 브라우저의 `new Date()`로 바꾸지 않음
- 표시: `Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul' })`
- 판정: 모두 DB `now()` 기준

### 7.4.1 내 답안(공고 2.6.7)
- 정답 공개 전 안내(「정답은 ○시 ○분에 공개됩니다」)는 `my-answer-row` **밖**에 둠. 행 안에는 「정답」, 「오답」, 「맞음」, 「틀림」 같은 낱말이나 ✓를 두지 않음

### 7.4.2 화면에 그리는 방법
- 사용자가 넣은 글(표시 이름, 대회 제목, 문항, AI 출력)은 React의 기본 이스케이프로만 그림. `dangerouslySetInnerHTML`을 쓰지 않고, 마크다운이나 HTML로 렌더하지 않음(XSS 방지)

### 7.5 화면 아래 정보
- `build-sha`: `process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA`의 앞 7자리. 서버 컴포넌트에서 읽음. 로컬에서는 `local`을 보임
  - Vercel의 「System Environment Variables 접근」 설정이 켜져 있어야 함. 첫 배포 뒤 화면에서 실제 커밋 번호가 보이는지 확인함
- `submitter`: 「학번 끝 4자리 박신우」(학번은 구현 전에 받음)

---

## 8. AI 문항 초안(F8, D4)

- 경로: `POST /api/ai-draft`(Route Handler, `maxDuration = 90`)
  1. 화면의 `source-text` 값이 비어 있지 않으면 먼저 `qz_save_source`로 저장함(공고 2.6.4: 「누르면 `source-text`의 자료로 초안을 만듦」)
  2. 서버가 사용자 세션으로 `qz_ai_begin(contest_id)`를 부름(출제자 본인, 시작 전, 호출 한도)
  3. 자료는 요청 본문이 아니라 **DB에서 다시 읽어** 씀. 오픈라우터에 1차 → 2차 → 3차 모델 순으로 요청함. 모델마다 `AbortController`로 20초, 전체 60초(C10)
  4. 응답에서 JSON(문항 배열: 본문, 선택지 4개, 정답 번호, 판단 기준, 근거 문장, 근거 출처)을 꺼내고 형식을 검사함. 빈 응답, 형식 오류, 429, 5xx, 시간 초과는 실패로 보고 다음 모델로 넘어감
  5. 성공하면 각 초안을 `qz_save_question(…, origin='ai')`로 저장함(승인 검사는 승인할 때 똑같이 적용됨)
  6. 3개 모두 실패하면 `result`에 「실패: AI 초안을 만들지 못했습니다. 아래 칸에 문항을 직접 넣어 주세요.」
  7. 모든 시도를 `qz_ai_finish`로 남김
- 모델 목록은 서버 환경 변수 `OPENROUTER_MODELS`(쉼표로 구분)로 둠. 구현 때 시험 호출로 고름. `openrouter/free`는 막음
- 프롬프트는 근거 문장을 자료에서 **그대로** 따오고, 최상급 표현을 쓰면 판단 기준을 적게 함

---

## 9. 채점용 계정과 운영

### 9.1 채점용 계정 스크립트
- `scripts/seed-graders.mjs`(로컬에서만 실행함)
  - `.env.grader`(계정)와 `.env.local`의 `SUPABASE_SECRET_KEY`를 읽음
  - `auth.admin.createUser({ email, password, email_confirm: true })`로 만들고, 이미 있으면 비밀번호와 확인 상태를 맞춤
  - `qz_profiles`에 `display_name`과 `role`을 넣음(출제자1·2 = `setter`, 응시자1~3 = `player`)
  - 출력에는 이메일과 결과만 쓰고 **비밀번호는 출력하지 않음**
- 실행 뒤 각 계정으로 `/login`에서 실제로 로그인되는지 확인함

### 9.2 DB 일시정지 막기
- `GET /api/health`: publishable 키로 `qz_contests`를 1건 읽고 `ok`를 돌려줌
- Vercel Cron(`vercel.json`, 하루 1회)이 `/api/health`를 부름. 커밋이나 배포를 만들지 않음
- 마감 전에 설정을 끝내고, Vercel의 Cron 실행 기록과 Supabase 대시보드로 확인함. 마감 직후와 12/15 아침에 대시보드를 직접 봄

### 9.3 환경 변수
| 이름 | 어디에 | 비밀 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel, `.env.local` | 아님 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel, `.env.local` | 아님 |
| `OPENROUTER_API_KEY` | Vercel, `.env.local` | **비밀** |
| `OPENROUTER_MODELS` | Vercel, `.env.local` | 아님 |
| `SUPABASE_SECRET_KEY` | **`.env.local`만**(Vercel에 넣지 않음) | **비밀** |
- 저장소에는 값을 비운 `.env.example`만 둠

---

## 10. 시험 전략(자세한 목록은 TEST-PLAN)
- 단위 시험(Vitest): KST 해석, 결과 문구, AI 응답 파싱
- DB 시험: 함수마다 정상과 거절 경우를 SQL로 시험함(로컬 시험용 대회와 계정)
- 거절 확인(가장 중요): `scripts/deny-check`가 **publishable 키와 일반 사용자 로그인만으로** 금지 요청(허점 목록)을 보내고, 모두 거절되는지 출력함. MCP나 secret 키로 한 확인은 거절 확인으로 치지 않음
  - 반드시 넣을 항목: anon으로 모든 `qz_` 함수 호출, 모든 테이블에 insert/update/delete, `qz_questions`와 임베딩으로 정답 읽기, 남의 응시·답안 읽기, 동시 제출과 제출 뒤 답 저장, 시작한 대회의 시각을 미래로 옮기기, 다른 대회로 문항 옮기기
- 화면 시험(Playwright): 배포 앱에서 공고 3.1.1항의 기본 기능 8가지를 채점 프로그램처럼 표지로 실행함. 공고 2.6.11항의 표지 점검 코드도 화면마다 실행함

---

## 11. 저장소 구조(예정)
```
app/            화면(App Router), Server Actions, /api/ai-draft, /api/health
lib/            supabase 클라이언트, KST 시각, 결과 문구, AI 호출
proxy.ts        세션 갱신, /onboarding 안내
supabase/migrations/  DB 변경 SQL(순서대로)
db/schema.sql   마감 판의 테이블·제약·정책(내보낸 것)
scripts/        seed-graders.mjs, deny-check
tests/          단위 시험, Playwright 시험
docs/           PRD, DESIGN, PLAN, TEST-PLAN, 공고
.claude/agents/ 리뷰어 등 서브에이전트
.claude/skills/ 점검 스킬(예: 표지 점검, 거절 확인)
.claude/commands/ 커스텀 명령어
report/         보고서 PDF
```

---

## 12. 구현자에게 맡기는 것
- 화면의 꾸밈(색, 배치)과 문구의 세부. 단 표지, `result`의 첫 낱말, 안내 문구의 뜻은 지킴
- 서버 컴포넌트와 클라이언트 컴포넌트의 경계
- SQL 함수의 내부 구현(위 규칙과 반환 값을 지키는 한)
- 오픈라우터 모델의 구체 이름(시험 호출로 고름)

## 13. 열린 질문
- ~~Q1 이메일 가입을 누구에게나 열어 둘지~~ → **결정함**: 채점용 5개 주소만 허용(3.1절)
- **Q2 채점 프로그램이 `source-text`를 채우는지**: 공고 2.6.10의 문항 입력 목록에는 자료 칸이 없음. 자료 없이 승인을 시도하면 근거 검사(공고 2.5-3)로 모두 막힘. 7.1.1의 방법(문항 저장 때 자료도 저장)으로 자료를 채우는 경우는 대비했으나, 채우지 않는 경우는 공고만으로 알 수 없음 → 교수에게 물을지 사용자가 정함

## 14. 위험과 대응
| 위험 | 대응 |
|---|---|
| 표지 하나가 틀려 뒤의 시험이 모두 실패함 | 화면마다 공고의 표지 점검 코드, Playwright로 기본 흐름 시험 |
| Vercel(UTC)에서 시각이 9시간 어긋남 | 서버에서만 해석, 배포 앱에서 직접 확인 |
| `security definer` 함수의 실수(권한 검사 누락) | 리뷰어 에이전트 + 거절 확인 스크립트. 함수마다 호출자 검사를 첫 줄에 둠 |
| 무료 AI 모델 실패 | 3단 시도, 시간 제한, 「실패」 안내. 기본 기능 ⑧은 실패 안내로도 통과함 |
| DB 일시정지 | Vercel Cron + 직접 확인 |
