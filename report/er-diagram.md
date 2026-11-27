<!-- 생성: 2026-11-27 20:00 KST -->
# DB 설계(ER 다이어그램, 보고서 3.3-6)

실제 DB 정의는 [`db/schema.sql`](../db/schema.sql)에 있습니다. ★는 공고 2.7.3항 목록에 더한 표·열입니다. 깃허브에서 이 파일을 열면 아래 다이어그램이 그림으로 보이므로, 보고서에는 그 화면을 캡처해 넣으면 됩니다.

```mermaid
erDiagram
    AUTH_USERS ||--o| QZ_PROFILES : "가입한 사용자의 프로필(역할을 정하면 생김)"
    QZ_PROFILES ||--o{ QZ_CONTESTS : "출제자가 대회를 엶(setter_id)"
    QZ_CONTESTS ||--|| QZ_CONTEST_SOURCES : "대회마다 자료 1개"
    QZ_CONTESTS ||--o{ QZ_QUESTIONS : "대회의 문항"
    QZ_CONTESTS ||--o{ QZ_ATTEMPTS : "대회의 응시"
    QZ_PROFILES ||--o{ QZ_ATTEMPTS : "응시자의 응시(player_id)"
    QZ_ATTEMPTS ||--o{ QZ_RESPONSES : "응시의 답"
    QZ_QUESTIONS ||--o{ QZ_RESPONSES : "문항에 대한 답"
    QZ_CONTESTS ||--o{ QZ_AI_LOGS : "대회에서 부른 AI"
    QZ_PROFILES ||--o{ QZ_AI_LOGS : "AI를 부른 출제자(setter_id)"

    AUTH_USERS {
        uuid id PK
        text email
    }
    QZ_PROFILES {
        uuid user_id PK "FK auth.users.id"
        text display_name "1~30자, 같은 이름 금지"
        text role "setter 또는 player, 바꿀 수 없음"
        timestamptz created_at "★"
    }
    QZ_CONTESTS {
        uuid id PK
        uuid setter_id FK
        text title "1~100자"
        timestamptz starts_at
        timestamptz ends_at "길이 6분~24시간"
        timestamptz created_at "★"
    }
    QZ_CONTEST_SOURCES {
        uuid contest_id PK "★ 표, FK qz_contests.id"
        text source_text "대회 자료"
        timestamptz updated_at
    }
    QZ_QUESTIONS {
        uuid id PK
        uuid contest_id FK
        text body
        text_array choices "4개"
        smallint correct_choice "1~4"
        boolean approved
        text criterion "★ 판단 기준"
        text evidence "★ 근거 문장"
        text evidence_source "★ 근거의 출처"
        text origin "★ manual 또는 ai"
        timestamptz created_at "★"
        timestamptz approved_at "★"
    }
    QZ_ATTEMPTS {
        uuid id PK
        uuid contest_id FK "contest_id와 player_id는 함께 유일"
        uuid player_id FK
        timestamptz started_at
        timestamptz submitted_at "null이면 미제출"
        int score "null이면 미제출"
        boolean is_late "★ 300초 초과 제출"
        int leave_count "★ 화면을 벗어난 횟수"
        uuid_array question_order "★ 섞은 문항 순서"
        jsonb choice_orders "★ 문항별 선택지 순서"
    }
    QZ_RESPONSES {
        uuid attempt_id PK "FK qz_attempts.id"
        uuid question_id PK "FK qz_questions.id"
        smallint choice "섞기 전 번호 1~4"
        timestamptz updated_at "★"
    }
    QZ_AI_LOGS {
        uuid id PK "★ 표"
        uuid contest_id FK
        uuid setter_id FK
        text model "시도한 모델과 결과 요약"
        text status "ok, timeout, http_error, empty, bad_format"
        int http_status
        int duration_ms
        int draft_count
        timestamptz created_at
    }
    QZ_SIGNUP_ALLOWLIST {
        text email PK "★ private 스키마, 채점용 주소 5개"
    }
```

## 관계 설명
| 관계 | 종류 | 지우면 |
|---|---|---|
| `auth.users` → `qz_profiles` | 1 : 0..1. 로그인한 뒤 역할을 정해야 프로필이 생김 | 사용자를 지우면 프로필도 지움 |
| `qz_profiles` → `qz_contests` | 1 : N(출제자 한 명이 여러 대회) | 대회가 있으면 출제자를 지울 수 없음 |
| `qz_contests` → `qz_contest_sources` | 1 : 1. 대회를 만들 때 빈 자료 행을 함께 만듦 | 대회를 지우면 함께 지움 |
| `qz_contests` → `qz_questions` | 1 : N | 함께 지움 |
| `qz_contests` → `qz_attempts` ← `qz_profiles` | 대회와 응시자 사이의 N : M을 응시가 이음. (대회, 응시자) 유일 → 한 대회에 한 번만 응시 | 함께 지움 |
| `qz_attempts` → `qz_responses` ← `qz_questions` | 응시와 문항 사이의 N : M을 답안이 이음. 기본 키 (응시, 문항) → 문항마다 답 1개 | 함께 지움 |
| `qz_contests`, `qz_profiles` → `qz_ai_logs` | 1 : N | 함께 지움 |
| `private.qz_signup_allowlist` | 다른 표와 외래 키 없음. 가입 제한 훅이 이메일로 비교함 | — |

## 설계에서 정한 것
- **자료를 대회 표와 나눈 까닭**: 대회 표는 외부인도 읽어야 하는데(첫 화면 목록), 자료는 응시자가 보면 답을 찾을 수 있습니다. 그래서 자료는 따로 두고 그 대회 출제자만 읽게 했습니다.
- **답을 섞기 전 번호로 저장하는 까닭**: 응시자마다 선택지 순서가 달라도 채점은 `correct_choice`와 바로 비교할 수 있습니다(공고 2.7.3). 보이는 순서는 `qz_attempts.choice_orders`에 저장해, 새로 고쳐도 같은 순서로 보입니다.
- **점수와 걸린 시간**: 점수는 제출할 때 DB 함수가 `qz_attempts.score`에 저장합니다. 걸린 시간은 `submitted_at - started_at`을 초 단위로 내림해 순위표 함수가 계산합니다(따로 저장하지 않음).
- **쓰기 권한**: 모든 표에서 `anon`과 `authenticated`의 쓰기 권한을 회수했습니다. 쓰기는 `security definer` 함수만 합니다(README 「접근 제한 방식」).
