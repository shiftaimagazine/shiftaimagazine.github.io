// 주간 메일 그림 만들기(한 번 만들어 저장소에 두고 매주 같이 씀):
//   img/newsletter/weekly-hero.gif  메일 맨 위 움직이는 머리 그림(600px 폭으로 보임, 2배 해상도)
//   (로고는 머리 그림 안에 넣음: 화살표·'AI' 는 빨강, 어두운 바탕이라 다크모드에서도 보임)
// 실행: node _src/newsletter/assets/make.mjs <Pretendard-ExtraBold.otf> <Pretendard-Bold.otf> <프레임 폴더>
//   → 프레임 PNG 를 만든 뒤 python3 _src/newsletter/assets/gif.py <프레임 폴더> img/newsletter/weekly-hero.gif
// 메일 프로그램은 CSS 애니메이션을 거의 못 보여 줘서 움직임은 GIF 로 넣는다(네이버·지메일 모두 GIF 재생).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
import path from 'path';

const [, , fontXB, fontB, outDir] = process.argv;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const mark = fs.readFileSync(path.join(ROOT, 'img/brand/mark.svg'), 'utf8').replace('#111111', '#D06A58');
const logoSrc = fs.readFileSync(path.join(ROOT, 'img/brand/logo.svg'), 'utf8');
// 로고 색 나누기(12/8 사용자): 화살표와 'AI' 는 대표 빨강, 'SHIFT'·'MAGAZINE' 은 글자색.
// logo.svg 는 path 3개(화살표 · 'SHIFT AI' · 'MAGAZINE'). 'SHIFT AI' 는 조각 8개이고 마지막 3개(A 바깥·A 구멍·I)가 'AI'.
function colorLogo(ink, red) {
  const paths = [...logoSrc.matchAll(/<path\b[^>]*>/g)].map(m => m[0]);
  if (paths.length !== 3) throw new Error('logo.svg 모양이 바뀜: path ' + paths.length);
  const [arrow, word, mag] = paths;
  const d = word.match(/ d="([^"]+)"/)[1], tf = (word.match(/transform="([^"]+)"/) || [, ''])[1];
  const subs = d.split(/(?=M)/).filter(x => x.trim());
  if (subs.length !== 8) throw new Error("'SHIFT AI' 조각 수가 바뀜: " + subs.length);
  const head = logoSrc.match(/<svg[^>]*>/)[0];
  return head + `<path fill="${red}"` + arrow.slice(5) + `<path fill="${ink}" transform="${tf}" d="${subs.slice(0, 5).join('')}"/>`
    + `<path fill="${red}" transform="${tf}" d="${subs.slice(5).join('')}"/>` + `<path fill="${ink}"` + mag.slice(5) + '</svg>';
}
const logoOnDark = colorLogo('#ffffff', '#D06A58');    // 어두운 바탕용(사이트 다크모드 --brand)
const f64 = p => fs.readFileSync(p).toString('base64');
const RED = '#A23B2C', INK = '#16171a';

const css = `@font-face{font-family:P;font-weight:800;src:url(data:font/otf;base64,${f64(fontXB)})}
@font-face{font-family:P;font-weight:700;src:url(data:font/otf;base64,${f64(fontB)})}
*{margin:0;padding:0;box-sizing:border-box}body{font-family:P;background:${INK}}`;

const W = 1200, H = 476, FPS = 20, ANIM = 2.2;  // 2.2초 움직이고 마지막 장면에서 멈춤
const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

const heroHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${css}
#c{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${INK}}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:48px 48px}
.glow{position:absolute;width:760px;height:760px;right:-260px;top:-300px;border-radius:50%;background:radial-gradient(circle,rgba(162,59,44,.55),rgba(162,59,44,0) 65%)}
.mark{position:absolute;width:300px;height:300px;right:70px;top:96px}
.mark svg{width:100%;height:100%}
.logo{position:absolute;left:72px;top:50px;height:58px}.logo svg{height:58px;width:auto;display:block}
.kick{position:absolute;left:372px;top:62px;font-weight:800;font-size:22px;letter-spacing:.18em;color:#D06A58;border-left:2px solid rgba(255,255,255,.25);padding-left:22px;line-height:34px}
.l{position:absolute;left:72px;font-weight:800;font-size:92px;line-height:1;color:#fff;letter-spacing:-.03em;white-space:nowrap}
.bar{position:absolute;left:72px;top:372px;height:8px;background:${RED};border-radius:4px}
.chips{position:absolute;left:72px;top:404px;display:flex;gap:12px}
.chip{font-weight:700;font-size:24px;color:#fff;border:2px solid rgba(255,255,255,.35);border-radius:999px;padding:6px 18px}
</style></head><body><div id="c"><div class="grid"></div><div class="glow"></div><div class="mark" id="m">${mark}</div>
<div class="logo" id="g">${logoOnDark}</div><div class="kick" id="k">WEEKLY</div>
<div class="l" id="l1" style="top:146px">이번 주 AI,</div><div class="l" id="l2" style="top:254px">이것만 보세요</div>
<div class="bar" id="b"></div>
<div class="chips"><span class="chip" id="c0">뉴스</span><span class="chip" id="c1">무료 도구</span><span class="chip" id="c2">튜토리얼</span><span class="chip" id="c3">한 줄 소식</span></div>
</div><script>
const ease=${ease.toString()};
window.frame=t=>{
 const m=document.getElementById('m');const a=ease(t/1.2);
 m.style.transform='translate('+(-90*(1-a))+'px,'+(90*(1-a))+'px)';m.style.opacity=.25+.2*a;
 document.getElementById('k').style.opacity=ease(t/.4);document.getElementById('g').style.opacity=ease(t/.3);
 [['l1',.15],['l2',.45]].forEach(([id,d])=>{const e=ease((t-d)/.5),el=document.getElementById(id);el.style.opacity=e;el.style.transform='translateY('+(40*(1-e))+'px)'});
 document.getElementById('b').style.width=(140*ease((t-.85)/.5))+'px';
 for(let i=0;i<4;i++){const e=ease((t-1.1-i*.18)/.35),el=document.getElementById('c'+i);el.style.opacity=e;el.style.transform='translateY('+(16*(1-e))+'px)'}
};</script></body></html>`;

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
await p.setContent(heroHtml); await p.evaluate(() => document.fonts.ready);
fs.mkdirSync(outDir, { recursive: true });
const n = Math.round(ANIM * FPS);
for (let i = 0; i <= n; i++) {
  await p.evaluate(t => window.frame(t), i / FPS);
  await p.screenshot({ path: path.join(outDir, `f${String(i).padStart(3, '0')}.png`), clip: { x: 0, y: 0, width: W, height: H } });
}
await b.close();
console.log('프레임', n + 1, '장 →', outDir);
