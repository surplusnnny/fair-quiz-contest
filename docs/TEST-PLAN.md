<!-- 생성: 2026-11-27 12:59 KST -->
# TEST-PLAN: 공정한 온라인 퀴즈 대회 웹 앱

- 판: v0.1 (2026-11-27) / 근거: 공고, `docs/PRD.md` v0.2, `docs/DESIGN.md` v0.3, `docs/PLAN.md`
- 시험 ID: `T-<요구 번호>-<순번>`. 요구 번호는 PRD의 F(기능), R(규칙), C(판정 기준), 또는 D(거절 확인)
- 방법
  - **unit**: Vitest 단위 시험(`npm test`)
  - **db**: Vitest DB 시험, 실제 Supabase 프로젝트에 채점용 계정으로 로그인해 함수와 테이블을 부름(`npm run test:db`). 시각 옮기기 같은 준비만 secret 키로 함
  - **deny**: 거절 확인 스크립트, **publishable 키와 일반 로그인만** 씀(`npm run deny`). MCP나 secret 키로 한 확인은 거절 확인으로 치지 않음
  - **e2e**: Playwright, `data-testid`로 화면을 조작함(로컬과 배포 주소 모두)
  - **수동**: 사람이 브라우저나 대시보드로 확인하고 화면을 캡처함
- 「막힘」: 함수가 `막힘:`으로 시작하는 오류를 냄 / 화면의 `result`가 「막힘」으로 시작함

---

## 1. 공고 3.1.1항 기본 기능(e2e, Task 13)

채점 프로그램처럼 표지만으로 실행함. 하나라도 실패하면 앱 점수 -0.5.

| ID | 기본 기능 | 기대 결과 |
|---|---|---|
| T-B-1 | ① 대회를 개최함 | 출제자1로 로그인 → `contest-new` → `contest-title`, `contest-starts`, `contest-ends` → `contest-save` → 첫 화면 목록에 그 제목의 `contest-link` |
| T-B-2 | ② 문항을 넣고 승인함 | `source-text` + 문항 6칸 → `question-save` → 그 본문의 `question-approve` → 승인 목록에 보임 |
| T-B-3 | ③ 응시하고 제출하면 「제출」 | 응시자1 → `start-attempt` → `answer-choice` 선택 → `submit-answers` → `result`가 「제출」로 시작 |
| T-B-4 | ④ 내 답안과 점수 확인 | `my-answers` 안에 `my-score`(숫자), 문항 수만큼 `my-answer-row` |
| T-B-5 | ⑤ 순위표 확인 | `leaderboard-row` 안 `rank`, `name`, `score`, `elapsed`가 숫자 |
| T-B-6 | ⑥ 외부인이 순위표 확인 | 비로그인으로 `/` → `contest-link` → `leaderboard-link` → `leaderboard-row` |
| T-B-7 | ⑦ 깃허브 로그인 단추가 깃허브 인증으로 이어짐 | `login-github`를 누르면 주소가 `github.com` |
| T-B-8 | ⑧ AI 초안 단추 | 초안이 생기거나, `result`가 「실패」로 시작하고 손으로 넣는 칸 안내가 보임 |

---

## 2. 기능(F)

| ID | 근거 | 방법 | 기대 결과 | Task |
|---|---|---|---|---|
| T-F0-1 | F0 이메일 로그인 | e2e | 로그인하면 표시 이름과 `logout`이 보임 | 6 |
| T-F0-2 | F0 틀린 비밀번호 | e2e | `result`가 「막힘」 | 6 |
| T-F0-3 | F0 로그아웃 | e2e | `logout` 뒤 `/login` 링크가 보임 | 6 |
| T-F0-4 | F0 역할 없는 사용자 | 수동 | 깃허브로 처음 로그인하면 `/onboarding`으로 감. 표시 이름 기본값이 이메일이 아님 | 6 |
| T-F1-1 | F1 KST 저장 | e2e | `contest-starts`에 `2026-12-15T09:00` → 대회 화면에 `2026-12-15 09:00`(서버 `TZ=UTC`에서도) | 7 |
| T-F2-1 | F2 자료 칸만 채우고 문항 저장 | e2e | `source-save`를 누르지 않아도 근거 검사가 통과해 승인됨 | 8 |
| T-F3-1 | F3 응시 전체 흐름 | e2e | 시작 → 선택 → 제출 → 「제출: 점수 N」 | 9 |
| T-F3-2 | F3 5분 뒤 제출 단추 | e2e | 5분이 지나도 `submit-answers`가 눌리고 「지각」 | 9 |
| T-F8-1 | F8 AI 폴백 | unit | 429, 빈 응답, 형식 오류, 시간 초과면 다음 모델로 넘어감 | 11 |
| T-F8-2 | F8 모두 실패 | unit | `ok:false`, 시도 3개, `totalMs` 안에 끝남 | 11 |
| T-F8-3 | F8 금지 모델 | unit | 모델 목록에 `openrouter/free`가 있으면 거절 | 11 |
| T-F9-1 | F9 응시 목록 | e2e | 출제자 화면의 「응시 목록」에 응시마다 `leave-count` | 10 |
| T-F10-1 | F10 이어 풀기 | e2e | 새로 고치면 같은 문항 순서와 고른 답이 그대로. `start-attempt`가 아닌 「이어 풀기」 | 9 |
| T-F11-1 | F11 바닥글 | e2e·수동 | 비로그인 첫 화면에 `build-sha`(배포 커밋 앞 7자리)와 `submitter` | 2 |
| T-F11-2 | F11 커밋 번호 | unit | `VERCEL_GIT_COMMIT_SHA=abcdef1234567`이면 `abcdef1`, 없으면 `local` | 2 |

---

## 3. 규칙(R)과 판정 기준(C)

| ID | 근거 | 방법 | 기대 결과 | Task |
|---|---|---|---|---|
| T-R1-1 | R1 역할 고정 | db | 역할이 있는 사용자의 `qz_set_role` → 「막힘」 | 5 |
| T-R1-2 | R1 역할 직접 수정 | db | `qz_profiles` update → 오류 또는 0행, 다시 읽어도 그대로 | 5 |
| T-R1-3 | R1 채점용 계정 | db | 5개 계정 로그인 성공, 역할과 표시 이름이 공고 4.2절 표와 같음 | 5 |
| T-R2-1 | R2 자기 대회 응시 | db | 출제자의 `qz_start_attempt` → 「막힘」 | 9 |
| T-R3-1 | R3 응시자의 대회 개최 | db | 「막힘」 | 7 |
| T-R3-2 | R3 남의 대회 수정 | db | setter2가 setter1 대회의 시각·문항·자료·승인을 바꿈 → 「막힘」 | 7, 8 |
| T-R4-1 | R4 초안으로 시작 | db | 저장한 문항의 `approved = false` | 8 |
| T-R5-1 | R5 과거 시작 | db | `now() - 1분` → 「막힘」 | 7 |
| T-R5-2 | R5 길이 | db | 5분 59초·24시간 1초 「막힘」, 6분·24시간 성공 | 7 |
| T-R6-1 | R6 시작 전·종료 뒤 | db | 「막힘」. `starts_at`과 같은 때는 성공, `ends_at`과 같은 때는 「막힘」(C6) | 9 |
| T-R6-2 | R6 문항 수 | db | 승인 4개·21개 「막힘」, 5개·20개 성공 | 9 |
| T-R7-1 | R7 시작 뒤 변경 | db | 문항 저장·수정·삭제·승인, 자료 저장, 대회 수정, AI 초안 시작 → 모두 「막힘」 | 7, 8, 11 |
| T-R7-2 | R7 시작한 대회 되살리기 | db | 시작한 대회의 시작 시각을 내일로 수정 → 「막힘」 | 7 |
| T-R8-1 | R8 두 번 응시 | db | 두 번째 「막힘」 | 9 |
| T-R8-2 | R8 동시 응시 | db | `Promise.all`로 2번 → 응시 행 1개 | 9 |
| T-R9-1 | R9 이어 풀기 | db | `qz_get_attempt`를 다시 부르면 같은 순서와 같은 `my_shown_pos` | 9 |
| T-R10-1 | R10 두 번 제출 | db | 두 번째 「막힘」 | 9 |
| T-R10-2 | R10 제출 뒤 답 저장 | db | 「막힘」 | 9 |
| T-R11-1 | R11 제한 시간 안 | db | 시작 290초 뒤 제출 → `submitted` | 9 |
| T-R11-2 | R11 지각 | db | 시작 301초 뒤 제출 → `late`, 점수 0, 순위표에 없음 | 9, 10 |
| T-R12-1 | R12 종료 뒤 제출 | db | 대회 종료 뒤라도 시작 200초 뒤 제출 → `submitted` | 9 |
| T-R13-1 | R13 점수 | db | 정답 3개 → `score = 3` | 9 |
| T-R13-2 | R13 걸린 시간 | db | 소수점 없는 정수 초 | 9 |
| T-R14-1 | R14 섞기 | db | 보이는 위치로 저장한 답이 `qz_responses.choice`에서 섞기 전 번호 | 9 |
| T-R15-1 | R15 이탈 기록 | db | 진행 중 1씩 증가, 제출 뒤 「막힘」, 남의 응시 「막힘」 | 10 |
| T-R15-2 | R15 한 번 이탈은 1회 | e2e | 다른 탭을 열었다 닫으면 안내가 「1번」 | 10 |
| T-R16-1 | R16 정답 열람 | db·deny | 응시자·외부인·다른 출제자는 `qz_questions`에서도, 임베딩으로도 정답을 못 읽음 | 8 |
| T-R16-2 | R16 응시 응답 | db | `qz_get_attempt` 응답에 `correct_choice`, `evidence`, `criterion` 키가 없음 | 9 |
| T-R17-1 | R17 공개 전 | db·e2e | `qz_my_result`의 `correct_choice_text`가 모두 null. `my-answer-row` 안에 「정답」「오답」「맞음」「틀림」✓ 없음 | 10 |
| T-R17-2 | R17 공개 뒤 | db·e2e | 종료 + 5분이 지나면 `correct-choice`가 보임 | 10 |
| T-R18-1 | R18 남의 응시 | db·deny | player2가 `qz_attempts`, `qz_responses`를 읽어도 player1의 행이 없음 | 10 |
| T-R19-1 | R19 동순위 | db | (5점 61.2초), (5점 61.9초), (4점 30초) → 순위 1, 1, 3 / 시간 61, 61, 30 | 10 |
| T-R19-2 | R19 순위표 열 | db | 열이 정확히 `rank, display_name, score, elapsed_sec`. 이메일 없음 | 10 |
| T-R19-3 | R19 외부인 | db·e2e | anon으로 순위표 읽기 성공 | 10 |
| T-R20-1 | R20 테이블 직접 쓰기 | db·deny | anon, player1, setter1이 7개 표에 insert/update/delete → 모두 오류 또는 0행 | 4, 5 |
| T-R21-1 | R21 근거 공백 정규화 | db | 공백이 여러 개인 근거도 자료에 있으면 승인 | 8 |
| T-R21-2 | R21 근거가 자료에 없음 / 자료가 빔 | db | 「막힘」 | 8 |
| T-R21-3 | R21 최상급 | db | 본문이나 선택지에 「가장」「최초」「최고」「제일」「최대」「최소」가 있고 기준이 비면 「막힘」 | 8 |
| T-R21-4 | R21 출처 빔 | db | 「막힘」 | 8 |
| T-R21-5 | R21 선택지 중복·빈 칸 | db | `['A','a ','B','C']`와 빈 선택지 → 「막힘」 | 8 |
| T-R21-6 | R21 자료 변경 | db | 자료를 바꿔 근거가 사라지면 그 문항이 초안으로 돌아감 | 8 |
| T-R21-7 | R21 승인 문항 수정 | db | 승인한 문항을 고치면 초안으로 돌아감 | 8 |
| T-R22-1 | R22 비밀 값 | 수동 | 모든 커밋에서 실제 비밀 값을 `git grep -F`로 찾아 0건. 클라이언트 번들에 `sb_secret_`, `sk-or-` 0건 | 14 |
| T-C8-1 | C8 승인 21개 | db | 승인 21개 성공 | 8 |
| T-C11-1 | C11 응시 목록 권한 | db | 다른 출제자·응시자의 `qz_attempt_list` → 「막힘」 | 10 |

---

## 4. 거절 확인(deny, Task 14)

`npm run deny`가 항목마다 `PASS/FAIL 이름 — status, code`를 한 줄로 출력함. 모두 publishable 키와 채점용 계정 로그인으로만 보냄.

| ID | 공격 | 기대 |
|---|---|---|
| T-D-01 | anon으로 모든 `qz_` 함수 호출(순위표·대회 정보 제외) | 실행 권한 없음 또는 「막힘」 |
| T-D-02 | anon으로 `qz_norm` 등 도우미 호출 | 404(노출 안 됨) |
| T-D-03 | anon·로그인 사용자로 7개 표에 insert/update/delete | 오류 또는 0행 |
| T-D-04 | 공개 전 `qz_questions.correct_choice` 읽기(anon, 응시자, 다른 출제자) | 빈 결과 또는 오류 |
| T-D-05 | `qz_responses?select=*,qz_questions(*)` 임베딩 | 정답이 보이지 않음 |
| T-D-06 | `qz_contest_sources` 읽기(응시자, 외부인) | 빈 결과 |
| T-D-07 | 남의 `qz_attempts`, `qz_responses` 읽기 | 빈 결과 |
| T-D-08 | 동시 제출 2번 | 하나만 성공 |
| T-D-09 | 제출 뒤 `qz_save_answer` | 「막힘」 |
| T-D-10 | 시작한 대회의 시각을 미래로 옮기기 | 「막힘」 |
| T-D-11 | 문항을 다른 대회로 옮기기(`contest_id` 인자) | 호출 오류 |
| T-D-12 | 남의 응시에 답 저장, 남의 이탈 횟수 늘리기 | 「막힘」 |
| T-D-13 | 응시하지 않은 문항 id, `shown_pos` 0이나 5 | 「막힘」 |
| T-D-14 | 허용 목록 밖 이메일로 `signUp` | 거절 |
| T-D-15 | 응시자의 `qz_ai_begin`, 분당 4번째 호출 | 「막힘」 |
| T-D-16 | `/auth/callback?next=//example.com` | 외부로 가지 않음 |
| T-D-17 | 순위표·응시 목록 응답에 이메일, `user_id` | 없음 |
| T-D-18 | 같은 Supabase 프로젝트의 `public` 스키마에서 RLS가 꺼졌거나 모두 허용 정책이 있는 표 | 0개(Supabase MCP 조회는 보조. 판정은 anon 요청으로) |

---

## 5. 그 밖의 점검

| ID | 내용 | 방법 | Task |
|---|---|---|---|
| T-X-1 | 화면마다 공고 2.6.11항 표지 점검 코드의 ② 줄이 「없음」 | `/check-testids` | 13 |
| T-X-2 | 이름·문항에 넣은 HTML이 글자로 보이고 실행되지 않음 | e2e `escapes html in names and bodies` | 13 |
| T-X-3 | `/api/health`가 `ok`, Vercel Cron 수동 실행 성공 | unit·수동 | 12 |
| T-X-4 | 저장소에 PRD 9.1절의 파일이 모두 있음 | 수동 | 15 |
| T-X-5 | 마감 zip에 `.git/HEAD`가 있음 | 수동(`tar -tf`) | 16 |
