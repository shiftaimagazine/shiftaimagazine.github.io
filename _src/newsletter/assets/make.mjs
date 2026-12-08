// 주간 메일 그림 만들기(한 번 만들어 저장소에 두고 매주 같이 씀):
//   img/newsletter/weekly-hero.gif  메일 맨 위 움직이는 머리 그림(600px 폭으로 보임, 2배 해상도)
//   img/brand/logo-mail@2x.png      메일 머리 로고(여백 넉넉히, 2배 해상도)
// 실행: node _src/newsletter/assets/make.mjs <Pretendard-ExtraBold.otf> <Pretendard-Bold.otf> <프레임 폴더>
//   → 프레임 PNG 를 만든 뒤 python3 _src/newsletter/assets/gif.py <프레임 폴더> img/newsletter/weekly-hero.gif
// 메일 프로그램은 CSS 애니메이션을 거의 못 보여 줘서 움직임은 GIF 로 넣는다(네이버·지메일 모두 GIF 재생).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
import path from 'path';

const [, , fontXB, fontB, outDir] = process.argv;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const mark = fs.readFileSync(path.join(ROOT, 'img/brand/mark.svg'), 'utf8').replace('#111111', '#ffffff');
const logo = fs.readFileSync(path.join(ROOT, 'img/brand/logo.svg'), 'utf8');
const f64 = p => fs.readFileSync(p).toString('base64');
const RED = '#A23B2C', INK = '#16171a';

const css = `@font-face{font-family:P;font-weight:800;src:url(data:font/otf;base64,${f64(fontXB)})}
@font-face{font-family:P;font-weight:700;src:url(data:font/otf;base64,${f64(fontB)})}
*{margin:0;padding:0;box-sizing:border-box}body{font-family:P;background:${INK}}`;

const W = 1200, H = 460, FPS = 20, ANIM = 2.2;  // 2.2초 움직이고 마지막 장면에서 멈춤
const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

const heroHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${css}
#c{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${INK}}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:48px 48px}
.glow{position:absolute;width:760px;height:760px;right:-260px;top:-300px;border-radius:50%;background:radial-gradient(circle,rgba(162,59,44,.55),rgba(162,59,44,0) 65%)}
.mark{position:absolute;width:300px;height:300px;right:70px;top:80px}
.mark svg{width:100%;height:100%}
.kick{position:absolute;left:72px;top:64px;font-weight:800;font-size:26px;letter-spacing:.16em;color:#E07A68}
.l{position:absolute;left:72px;font-weight:800;font-size:92px;line-height:1;color:#fff;letter-spacing:-.03em;white-space:nowrap}
.bar{position:absolute;left:72px;top:356px;height:8px;background:${RED};border-radius:4px}
.chips{position:absolute;left:72px;top:388px;display:flex;gap:12px}
.chip{font-weight:700;font-size:24px;color:#fff;border:2px solid rgba(255,255,255,.35);border-radius:999px;padding:6px 18px}
</style></head><body><div id="c"><div class="grid"></div><div class="glow"></div><div class="mark" id="m">${mark}</div>
<div class="kick" id="k">SHIFT AI WEEKLY</div>
<div class="l" id="l1" style="top:128px">이번 주 AI,</div><div class="l" id="l2" style="top:236px">이것만 보세요</div>
<div class="bar" id="b"></div>
<div class="chips"><span class="chip" id="c0">뉴스</span><span class="chip" id="c1">무료 도구</span><span class="chip" id="c2">튜토리얼</span><span class="chip" id="c3">한 줄 소식</span></div>
</div><script>
const ease=${ease.toString()};
window.frame=t=>{
 const m=document.getElementById('m');const a=ease(t/1.2);
 m.style.transform='translate('+(-90*(1-a))+'px,'+(90*(1-a))+'px)';m.style.opacity=.18+.12*a;
 document.getElementById('k').style.opacity=ease(t/.4);
 [['l1',.15],['l2',.45]].forEach(([id,d])=>{const e=ease((t-d)/.5),el=document.getElementById(id);el.style.opacity=e;el.style.transform='translateY('+(40*(1-e))+'px)'});
 document.getElementById('b').style.width=(140*ease((t-.85)/.5))+'px';
 for(let i=0;i<4;i++){const e=ease((t-1.1-i*.18)/.35),el=document.getElementById('c'+i);el.style.opacity=e;el.style.transform='translateY('+(16*(1-e))+'px)'}
};</script></body></html>`;

const logoHtml = `<!doctype html><html><head><style>*{margin:0}body{background:transparent}#c{display:inline-block;padding:10px 8px}#c svg{display:block;height:64px;width:auto}</style></head>
<body><div id="c">${logo}</div></body></html>`;

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
await p.setContent(heroHtml); await p.evaluate(() => document.fonts.ready);
fs.mkdirSync(outDir, { recursive: true });
const n = Math.round(ANIM * FPS);
for (let i = 0; i <= n; i++) {
  await p.evaluate(t => window.frame(t), i / FPS);
  await p.screenshot({ path: path.join(outDir, `f${String(i).padStart(3, '0')}.png`), clip: { x: 0, y: 0, width: W, height: H } });
}
const q = await b.newPage({ viewport: { width: 600, height: 200 }, deviceScaleFactor: 2 });
await q.setContent(logoHtml);
await (await q.$('#c')).screenshot({ path: path.join(ROOT, 'img/brand/logo-mail@2x.png'), omitBackground: true });
await b.close();
console.log('프레임', n + 1, '장 →', outDir);
