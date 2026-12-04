<!-- 생성: 2026-11-27 18:40 KST -->
# 공정한 온라인 퀴즈 대회

출제자가 대회를 열고 4지선다 문항을 넣어 승인하면, 응시자가 대회 시간 안에 한 번 응시해 5분 안에 답안을 내는 웹 앱입니다. 점수와 걸린 시간으로 순위를 매기고, 정답은 대회 종료 5분 뒤에 공개합니다.

- **앱 주소**: https://fair-quiz-contest.vercel.app
- **제출자**: 1296 박신우(화면 아래 `submitter`)

## 쓰는 법

**출제자**
1. 로그인한 뒤 첫 화면의 「대회 열기」에서 대회 이름과 시작·종료 시각(한국 시각)을 넣어 대회를 엽니다.
2. 대회 화면에 자료를 붙여 넣고, 문항(본문, 선택지 4개, 정답, 판단 기준, 근거 문장, 근거의 출처)을 손으로 넣거나 「AI로 초안 만들기」로 초안을 만듭니다.
3. 초안마다 「승인」을 누릅니다(승인 문항 5~20개여야 응시할 수 있음). 대회가 시작되면 고칠 수 없고, 「응시 목록」에서 응시마다 화면을 벗어난 횟수를 봅니다.

**응시자**
1. 로그인한 뒤 첫 화면에서 대회를 골라, 대회 시간 안에 「응시 시작」을 누릅니다(한 대회에 한 번).
2. 문항마다 선택지를 누르면 바로 저장되고, 5분 안에 「답안 제출」을 누릅니다(5분이 지나면 지각으로 0점).
3. 「내 답안 보기」에서 점수와 내 답을 보고, 정답은 대회 종료 5분 뒤에 공개됩니다.

**외부인(로그인하지 않음)**: 첫 화면의 대회 목록에서 대회 화면을 거쳐 「순위표」를 봅니다.

로그인은 깃허브 계정이나 채점용 이메일 계정으로 합니다. 깃허브로 처음 로그인하면 표시 이름과 역할(출제자/응시자)을 한 번 정하고, 나중에 바꿀 수 없습니다.

## 접근 제한 방식: 2가지 방식을 함께 씀

- **DB(강의 8장 방식)**: 모든 `qz_` 테이블(`public` 7개, `private`의 허용 목록 1개)에 RLS를 켜고, `anon`과 `authenticated`의 insert/update/delete 권한을 모두 회수했습니다. 허용 목록 표는 API에 노출되지 않고, 가입 제한 훅을 돌리는 `supabase_auth_admin`만 읽습니다. 브라우저(publishable 키)에는 공개해도 되는 읽기만 열어 두었습니다(대회 목록, 자기 프로필·응시·답안, 출제자에게 자기 대회의 자료·문항). 쓰기와 정답·순위 같은 민감한 읽기는 모두 `security definer` DB 함수(RPC)가 규칙을 검사한 뒤 합니다. 함수는 `search_path = ''`로 고정하고, 호출자는 언제나 `auth.uid()`로 판단합니다. 시각 판정은 DB `now()`로 합니다.
- **서버(강의 7장 방식)**: Next.js 서버(Server Component, Server Action, Route Handler)가 로그인 사용자의 세션으로 DB 함수를 부르고, 화면에 필요한 값만 골라 내려보냅니다. 오픈라우터 키를 쓰는 AI 초안 호출(`/api/ai-draft`)은 서버에서만 합니다. 시각 칸은 서버가 한국 시각(+09:00)으로 해석합니다.
- 화면에서 단추를 숨기는 것은 보조이고, 금지한 요청은 publishable 키와 로그인 토큰으로 직접 보내도 DB 함수와 RLS가 거절합니다. 확인 스크립트: `npm run deny`(publishable 키와 채점용 계정만 씀).

## DB 구조(공고 2.7.3항에서 더하거나 바꾼 것)

공고 2.7.3항의 테이블과 열 이름은 그대로 두고, 아래를 더했습니다. 전체 정의는 [`db/schema.sql`](db/schema.sql), 바꾼 순서는 [`supabase/migrations/`](supabase/migrations/)에 있습니다.

| 테이블 | 더한 것 | 쓰임 |
|---|---|---|
| `qz_profiles` | `created_at` | 만든 시각. `display_name`에 같은 이름 금지 유일 색인(대소문자·공백 무시) |
| `qz_contests` | `created_at` | 만든 시각(첫 화면 목록 순서) |
| `qz_contest_sources` | **새 테이블**: `contest_id`, `source_text`, `updated_at` | 대회 자료. 응시자와 외부인이 읽지 못하게 대회 표와 나눔 |
| `qz_questions` | `criterion`, `evidence`, `evidence_source`, `origin`, `created_at`, `approved_at` | 판단 기준, 근거 문장, 근거의 출처, 손 입력/AI 구분 |
| `qz_attempts` | `is_late`, `leave_count`, `question_order`, `choice_orders` | 지각 여부, 화면을 벗어난 횟수, 응시자마다 섞은 문항 순서와 선택지 순서 |
| `qz_responses` | `updated_at` | 답을 바꾼 시각. `choice`는 섞기 전 번호 |
| `qz_ai_logs` | **새 테이블**: `id`, `contest_id`, `setter_id`, `model`, `status`, `http_status`, `duration_ms`, `draft_count`, `created_at` | AI 호출 기록과 호출 한도 |
| `private.qz_signup_allowlist` | **새 테이블**(API에 노출되지 않는 `private` 스키마): `email` | 이메일 가입 허용 목록(채점용 주소 5개) |

## 가입 제한

이메일/비밀번호 가입은 채점용 주소 5개만 허용하고, 깃허브 가입은 열어 두었습니다. Supabase Auth의 **Before User Created 훅**(1안, `public.qz_before_user_created`)이 판단합니다.

## 문서와 도구

- 단계별 문서는 기본 경로에 있습니다: [`docs/PRD.md`](docs/PRD.md), [`docs/DESIGN.md`](docs/DESIGN.md), [`docs/PLAN.md`](docs/PLAN.md), [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md)
- 클로드 도구: 서브에이전트 [`.claude/agents/`](.claude/agents/)(security-reviewer, rule-checker, qa-tester), 스킬 [`.claude/skills/deny-check`](.claude/skills/deny-check/SKILL.md), 커스텀 명령어 [`.claude/commands/check-testids.md`](.claude/commands/check-testids.md)

## 개발과 시험

```
npm install
npm run dev          # 개발 서버
npm test             # 단위 시험(Vitest)
npm run test:db      # DB 시험(실제 Supabase 프로젝트, .env.local·.env.grader 필요)
npx playwright test  # 화면 시험(BASE_URL을 주면 그 주소를 시험)
npm run deny         # 거절 확인(publishable 키와 채점용 계정만 씀)
```

- 환경 변수 이름은 [`.env.example`](.env.example)에 있습니다. 값은 커밋하지 않습니다. `SUPABASE_SECRET_KEY`는 로컬 스크립트(채점용 계정 만들기, 시험 준비)에서만 쓰고 Vercel에는 넣지 않습니다.
- 채점용 계정은 `node scripts/seed-graders.mjs`로 만듭니다(비밀번호는 출력하지 않음).
- DB 변경 가운데 `0005`, `0009`, `0010`은 Supabase MCP의 `apply_migration`이 거절해(`declined`) Supabase 대시보드의 SQL Editor로 같은 파일을 실행해 적용했습니다. 그래서 Supabase의 마이그레이션 기록에는 이 셋이 없습니다.
- `/api/health`는 Vercel Cron이 매일 03:00(한국 시각)에 불러 DB가 일시정지되지 않게 합니다.
- 하루 1번으로는 부족하다는 Supabase 경고 메일(12/04)을 받아, 깃허브 Actions(`.github/workflows/keep-supabase-awake.yml`)가 3시간마다 publishable 키로 공개 읽기 3번과 `/api/health`를 부르게 했습니다. 데이터를 바꾸지 않고 커밋이나 배포를 만들지 않습니다.
