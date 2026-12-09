// 튜토리얼 단계 그림 렌더러: 폴더의 *.html 을 같은 이름 .png 로 찍는다(CSS 가로 600 × 2배 = 1200px, 높이는 내용만큼).
// 실행: node _src/tut_cards/render.js <html 폴더>   (playwright 는 전역 설치된 것을 씀)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const dir = process.argv[2];
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.html'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  for (const f of files) {
    await p.goto('file://' + path.resolve(dir, f));
    await p.evaluate(() => document.fonts.ready);
    const h = await p.evaluate(() => Math.ceil(document.querySelector('.card').getBoundingClientRect().height));
    await p.setViewportSize({ width: 600, height: h });
    await p.screenshot({ path: path.resolve(dir, f.replace(/\.html$/, '.png')), clip: { x: 0, y: 0, width: 600, height: h } });
  }
  await b.close();
})();
