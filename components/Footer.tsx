// 생성: 2026-11-27 13:02 KST
// 모든 화면 아래의 커밋 번호와 제출자(공고 2.6.9). 비로그인 첫 화면에도 보여야 함
import { buildSha, SUBMITTER } from '@/lib/build-info';

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-zinc-200 px-4 py-3 text-sm text-zinc-500">
      <span>
        판 <span data-testid="build-sha">{buildSha()}</span>
      </span>
      <span className="ml-4" data-testid="submitter">
        {SUBMITTER}
      </span>
    </footer>
  );
}
