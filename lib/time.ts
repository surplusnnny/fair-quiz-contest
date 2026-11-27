// 생성: 2026-11-27 13:02 KST
// 시각 입력은 서버가 KST로 해석함(공고 2.6.10, DESIGN 7.4). 판정은 DB now()가 함

const INPUT_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

const BAD_INPUT = '막힘: 시각 형식이 올바르지 않음';

/** `YYYY-MM-DDTHH:mm[:ss][Z|±HH:MM]`을 읽음. 시간대가 없으면 KST(+09:00)로 봄 */
export function parseKstInput(raw: string): Date {
  const m = INPUT_RE.exec(raw.trim());
  if (!m) throw new Error(BAD_INPUT);
  const [, y, mo, d, h, mi, s = '00', zone] = m;
  const offset = zone ?? '+09:00';
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${offset}`);
  if (Number.isNaN(date.getTime())) throw new Error(BAD_INPUT);
  // 2026-02-30처럼 넘어간 날짜를 막음: 입력한 시간대로 되돌려 같은지 봄
  const back = new Date(date.getTime() + offsetMinutes(offset) * 60_000);
  const same =
    back.getUTCFullYear() === Number(y) &&
    back.getUTCMonth() + 1 === Number(mo) &&
    back.getUTCDate() === Number(d) &&
    back.getUTCHours() === Number(h) &&
    back.getUTCMinutes() === Number(mi);
  if (!same) throw new Error(BAD_INPUT);
  return date;
}

function offsetMinutes(zone: string): number {
  if (zone === 'Z') return 0;
  const sign = zone.startsWith('-') ? -1 : 1;
  const [hh, mm] = zone.slice(1).split(':').map(Number);
  return sign * (hh * 60 + mm);
}

const KST_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 화면 표시용 KST 「YYYY-MM-DD HH:mm」 */
export function formatKst(d: Date | string): string {
  const parts = Object.fromEntries(
    KST_PARTS.formatToParts(typeof d === 'string' ? new Date(d) : d).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
