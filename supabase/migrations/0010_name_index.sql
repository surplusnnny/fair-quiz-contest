-- 생성: 2026-11-27 19:25 KST
-- 0010: 0009의 표시 이름 유일 색인 고침
-- 0009는 색인 식에 private.qz_norm을 써서, private 함수 실행 권한이 없는 역할(service_role 등)이
-- qz_profiles를 바꿀 때 색인 식을 평가하지 못해 42501(권한 없음)이 남. 기본 함수만 쓰는 같은 정규화로 바꿈
-- (앞뒤 공백 제거, 연속 공백을 공백 1개로, 소문자)

drop index public.qz_profiles_display_name_key;

create unique index qz_profiles_display_name_key
  on public.qz_profiles (pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(display_name, '[[:space:]]+', ' ', 'g'))));
