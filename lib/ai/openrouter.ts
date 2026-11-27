// 생성: 2026-11-27 16:58 KST
// 오픈라우터 호출(DESIGN 8장, C10): 1차 → 2차 → 3차 모델 순서, 모델마다 시간 제한, 전체 시간 제한.
// 빈 응답, 형식 오류, HTTP 오류(429, 5xx 등), 시간 초과는 실패로 보고 다음 모델로 넘어감. openrouter/free는 쓰지 않음
import { buildMessages } from './prompt';

export type Draft = {
  body: string;
  choices: [string, string, string, string];
  correct: 1 | 2 | 3 | 4;
  criterion: string;
  evidence: string;
  evidence_source: string;
};

export type Try = {
  model: string;
  status: 'ok' | 'timeout' | 'http_error' | 'empty' | 'bad_format';
  http_status?: number;
  duration_ms: number;
};

export type GenerateResult = { ok: true; model: string; drafts: Draft[]; tries: Try[] } | { ok: false; tries: Try[] };

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const BANNED = new Set(['openrouter/free']);
const MAX_DRAFTS = 5;

function toDraft(x: unknown): Draft | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  const body = str(o.body);
  const choices = Array.isArray(o.choices) ? o.choices : null;
  const correct = typeof o.correct === 'number' ? o.correct : Number(o.correct);
  if (!body?.trim() || !choices || choices.length !== 4 || !choices.every((c) => typeof c === 'string')) return null;
  if (!Number.isInteger(correct) || correct < 1 || correct > 4) return null;
  return {
    body: body.trim(),
    choices: choices as Draft['choices'],
    correct: correct as Draft['correct'],
    criterion: str(o.criterion) ?? '',
    evidence: str(o.evidence) ?? '',
    evidence_source: str(o.evidence_source) ?? '',
  };
}

/** 모델 출력에서 초안 배열을 꺼냄. 형식에 맞는 항목이 하나도 없으면 throw */
export function parseDrafts(text: string): Draft[] {
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1].trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    const s = t.indexOf('[');
    const e = t.lastIndexOf(']');
    if (s < 0 || e <= s) throw new Error('JSON 배열이 없음');
    parsed = JSON.parse(t.slice(s, e + 1));
  }
  const list = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { questions?: unknown }).questions)
      ? (parsed as { questions: unknown[] }).questions
      : null;
  if (!list) throw new Error('문항 배열이 아님');
  const drafts = list.map(toDraft).filter((d): d is Draft => d !== null).slice(0, MAX_DRAFTS);
  if (drafts.length === 0) throw new Error('형식에 맞는 문항이 없음');
  return drafts;
}

export async function generateDrafts(
  source: string,
  opts: { models: string[]; perModelMs: number; totalMs: number; fetchImpl?: typeof fetch; apiKey?: string },
): Promise<GenerateResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const apiKey = opts.apiKey ?? process.env.OPENROUTER_API_KEY ?? '';
  const models = opts.models.map((m) => m.trim()).filter((m) => m && !BANNED.has(m)).slice(0, 3);
  const tries: Try[] = [];
  if (!apiKey) return { ok: false, tries };

  const deadline = Date.now() + opts.totalMs;
  for (const model of models) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(opts.perModelMs, left));
    const t0 = Date.now();
    const done = (status: Try['status'], http_status?: number): Try => ({
      model,
      status,
      ...(http_status !== undefined ? { http_status } : {}),
      duration_ms: Date.now() - t0,
    });
    try {
      const res = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: buildMessages(source), temperature: 0.3 }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        tries.push(done('http_error', res.status));
        continue;
      }
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = json.choices?.[0]?.message?.content ?? '';
      if (!content.trim()) {
        tries.push(done('empty', res.status));
        continue;
      }
      let drafts: Draft[];
      try {
        drafts = parseDrafts(content);
      } catch {
        tries.push(done('bad_format', res.status));
        continue;
      }
      tries.push(done('ok', res.status));
      return { ok: true, model, drafts, tries };
    } catch (e) {
      const aborted = e instanceof Error && e.name === 'AbortError';
      tries.push(done(aborted ? 'timeout' : 'http_error'));
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, tries };
}
