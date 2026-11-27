// 생성: 2026-11-27 14:16 KST
// 결과 안내(공고 2.6.6). 첫 낱말은 「제출」「지각」「막힘」「실패」 가운데 하나
export default function ResultBox({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p data-testid="result" role="status" className="mt-3 rounded border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm">
      {message}
    </p>
  );
}
