// 생성: 2026-11-27 16:58 KST
// AI 문항 초안 프롬프트(DESIGN 8장). 근거 문장은 자료에서 그대로 따오고, 최상급 표현이면 판단 기준을 적게 함

export const DRAFT_COUNT = 3;

export function buildMessages(source: string) {
  const system = [
    '너는 퀴즈 대회 출제를 돕는 도우미다. 주어진 자료만 써서 4지선다 문항 초안을 만든다.',
    '규칙:',
    '1. evidence(근거 문장)는 자료에 있는 문장을 한 글자도 바꾸지 말고 그대로 복사한다. 요약하거나 고치지 않는다.',
    '2. 본문이나 선택지에 「가장」「최초」「최고」「제일」「최대」「최소」 가운데 하나라도 쓰면 criterion(판단 기준)에 무엇으로 잰 것인지, 언제 기준인지 적는다. 쓰지 않으면 criterion은 빈 문자열로 둔다.',
    '3. evidence_source(근거의 출처)에는 자료를 어디서 가져왔는지 적는다. 자료에 출처가 없으면 "출제자가 준 자료"라고 적는다.',
    '4. 선택지 4개는 서로 달라야 하고, 정답은 하나다. correct는 정답 선택지의 번호(1~4)다.',
    '5. 출력은 JSON 배열 하나만 쓴다. 설명이나 다른 글을 붙이지 않는다.',
    '형식: [{"body": "...", "choices": ["...", "...", "...", "..."], "correct": 1, "criterion": "", "evidence": "...", "evidence_source": "..."}]',
  ].join('\n');
  const user = `아래 자료로 문항 초안 ${DRAFT_COUNT}개를 만들어라.\n\n<자료>\n${source}\n</자료>`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}
