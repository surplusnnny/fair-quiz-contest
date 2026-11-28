// 생성: 2026-11-28 22:40 KST
// 보고서 마크다운을 A4 PDF로 바꿈: pandoc(마크다운 → HTML) + Playwright 크롬(HTML → PDF)
// 쓰는 법: npm run report:pdf -- [입력.md] [출력.pdf]
//   기본값: report/report-draft.md → 같은 이름의 .pdf
//   그림은 마크다운 파일 기준 상대 경로로 넣음. 예: ![그림 1 첫 화면](img/그림1.png)
//   pandoc이 PATH에 없으면 환경 변수 PANDOC에 pandoc.exe 경로를 줌
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const input = path.resolve(process.argv[2] ?? 'report/report-draft.md');
const output = path.resolve(process.argv[3] ?? input.replace(/\.md$/i, '.pdf'));
if (!existsSync(input)) throw new Error(`입력 파일이 없음: ${input}`);

const dir = path.dirname(input);
// 그림의 상대 경로가 그대로 맞도록 HTML을 마크다운과 같은 폴더에 잠시 만들고, 끝나면 지움
const html = path.join(dir, `.${path.basename(input, '.md')}.tmp.html`);
const css = path.resolve('report/report.css');
const pandoc = process.env.PANDOC ?? 'pandoc';

try {
  execFileSync(pandoc, [input, '-f', 'gfm', '-t', 'html5', '-s',
    '--metadata', 'pagetitle=기말 과제 수행 보고서', '-c', pathToFileURL(css).href, '-o', html], { stdio: 'inherit' });

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
  const broken = await page.$$eval('img', (imgs) => imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')));
  await page.pdf({
    path: output, format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;text-align:center;font-size:8pt;font-family:Malgun Gothic">- <span class="pageNumber"></span> / <span class="totalPages"></span> -</div>',
  });
  await browser.close();
  console.log(`PDF: ${path.relative(process.cwd(), output)}`);
  if (broken.length) {
    console.error(`열리지 않은 그림 ${broken.length}개: ${broken.join(', ')}`);
    process.exitCode = 1;
  }
} finally {
  rmSync(html, { force: true });
}
