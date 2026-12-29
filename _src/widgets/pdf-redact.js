// SHIFT AI 무료 도구 — PDF 개인정보 가리기. 공용 /assets/pdf-kit.js(SHIFT_PK: PDF.js + pdf-lib).
// 글자가 든 쪽은 PDF.js 글자 조각(자리·너비)에서 개인정보 규칙을 찾아 칸을 잡고, 스캔 쪽은 /lib/tesseract/ 로 읽어 낱말 자리에서 찾는다.
// 저장: 칸이 있는 쪽은 200dpi 그림으로 그린 뒤 칸을 칠해 새 쪽으로(밑의 글자가 남지 않음), 칸이 없는 쪽은 원래 쪽을 그대로 옮긴다.
// 다 만든 뒤 결과 PDF 를 다시 읽어 가린 글자가 남았는지 확인한다. 찾기 규칙은 /assets/redact.js(개인정보 자동 가리기)와 같게 둔다 — 고칠 때 함께.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("rdDrop")) return;
const KIT = "/assets/pdf-kit.js", TESS = "/lib/tesseract/", DPI = 200;
const kit = ()=>new Promise((ok,no)=>{ if(window.SHIFT_PK) return ok(window.SHIFT_PK); const s = document.createElement("script"); s.src = KIT; s.onload = ()=>ok(window.SHIFT_PK); s.onerror = ()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
let K = null, pdfjs = null, file = null, bytes = null, doc = null, pages = [], busy = false, obs = null, uid = 0, worker = null;
// pages: {n, W, H(화면 pt), pg, el, runs:[글자 조각], text, map, scanned, ocr:[낱말], boxes:[{id, x,y,w,h(pt), kind:'auto'|'hand', label, v, on}]}

// ---------- 찾기 규칙(/assets/redact.js 와 같음) ----------
const digits = s=>s.replace(/\D/g,"");
const luhn = n=>{ let s=0, alt=false; for(let i=n.length-1;i>=0;i--){ let d=+n[i]; if(alt){ d*=2; if(d>9) d-=9; } s+=d; alt=!alt; } return s%10===0; };
const bizOk = n=>{ const w=[1,3,7,1,3,7,1,3,5]; let s=0; for(let i=0;i<9;i++) s+=(+n[i])*w[i]; s+=Math.floor((+n[8])*5/10); return (10-(s%10))%10===+n[9]; };
const dateOk = (yy,mm,dd)=>{ const m=+mm, d=+dd; if(m<1||m>12||d<1) return false; return d<=[31,29,31,30,31,30,31,31,30,31,30,31][m-1]; };
const TYPES = [
  {k:"rrn", name:"주민·외국인등록번호", re:/(?<![\d-])(\d{2})(\d{2})(\d{2})\s?[-–]?\s?([1-8])(\d{6})(?![\d-])/g, ok:m=>dateOk(m[1],m[2],m[3])},
  {k:"phone", name:"전화번호", re:/(?:\+82(?:[ \t]?[-.)][ \t]?|\s)?(?:\(0\)[ \t]?)?(?:0?1[016789]|0?[2-6]\d?)(?:[ \t]?[-.)][ \t]?|\s)?\d{3,4}(?:[ \t]?[-.)][ \t]?|\s)?\d{4}|(?<![\d-])(?:\((?:01[016789]|02|0[3-6][1-5]|070|050\d)\)[ \t]?|(?:01[016789]|02|0[3-6][1-5]|070|050\d)(?:[ \t]?[-.)][ \t]?|\s)?)\d{3,4}(?:[ \t]?[-.)][ \t]?|\s)?\d{4})(?![\d-])/g},
  {k:"email", name:"이메일", re:/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g},
  {k:"biz", name:"사업자등록번호", re:/(?<![\d-])(\d{3})-(\d{2})-(\d{5})(?![\d-])/g, ok:m=>bizOk(digits(m[0]))},
  {k:"lic", name:"운전면허번호", re:/(?<![\d-])(1[1-9]|2[0-8])-\d{2}-\d{6}-\d{2}(?![\d-])/g},
  {k:"card", name:"카드번호", re:/(?<![\d-])\d{4}[- ]?\d{4,6}[- ]?\d{4,5}(?:[- ]?\d{1,4})?(?![\d-])/g, ok:m=>{ const d=digits(m[0]); return d.length>=13 && d.length<=19 && luhn(d); }},
  {k:"acct", name:"계좌번호", re:/(?<![\d-])\d{2,6}-\d{2,6}-\d{2,7}(?:-\d{1,3})?(?![\d-])/g, ok:m=>{ const d=digits(m[0]); if(d.length<10||d.length>15) return false; return !/^(19|20)\d{2}-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])(?:$|-)/.test(m[0]); }},
  {k:"pass", name:"여권번호", re:/(?<![A-Za-z0-9])[MSRODG](?:\d{8}|\d{3}[A-Z]\d{4})(?![A-Za-z0-9])/g},
  {k:"ip", name:"IP 주소", re:/(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g},
];
const on = Object.fromEntries(TYPES.map(t=>[t.k, true]));
const ZW = /[​-‍⁠﻿­]/, DASH = /[‐-―−﹘﹣－]/, SP = /[  -   　]/;
const norm = ch=>DASH.test(ch) ? "-" : SP.test(ch) ? " " : (ch >= "！" && ch <= "～") ? String.fromCharCode(ch.charCodeAt(0) - 0xFEE0) : ch;
const words = ()=>($("rdWords").value||"").split(/[,\n]/).map(s=>s.trim()).filter(s=>s.length>=2);
// 글 + 자리표(map[i] = {r: 조각 번호, o: 조각 안 글자 위치} | null)에서 찾은 범위 → [{a, b, label, v}]
function find(text){
  const out = [], used = new Uint8Array(text.length + 1);
  const free = (a,b)=>{ for(let i=a;i<b;i++) if(used[i]) return false; return true; }, take = (a,b)=>{ for(let i=a;i<b;i++) used[i] = 1; };
  for(const t of TYPES){ if(!on[t.k]) continue; t.re.lastIndex = 0; let m;
    while((m = t.re.exec(text))){ const a = m.index, b = a + m[0].length; if(t.ok && !t.ok(m)) continue; if(!free(a,b)) continue; take(a,b); out.push({a, b, label:t.name, k:t.k, v:m[0]}); } }
  const low = text.toLowerCase();
  for(const w of words().sort((x,y)=>y.length-x.length)){ const lw = w.toLowerCase(); let i = 0;
    while((i = low.indexOf(lw, i)) !== -1){ const a = i, b = i + lw.length; i = b; if(free(a,b)){ take(a,b); out.push({a, b, label:"직접 넣은 말", k:"word", v:text.slice(a,b)}); } } }
  return out;
}
// ---------- 글자 조각 → 글 ----------
let mctx = null;
const meas = (s, f)=>{ if(!mctx) mctx = document.createElement("canvas").getContext("2d"); mctx.font = `100px ${f||"sans-serif"}`; return mctx.measureText(s).width; };
async function readText(P){
  // 글자 너비는 PDF 에 든 글꼴로 잰다: PDF.js 가 쪽을 해석하면 그 글꼴을 document.fonts 에 '글꼴 이름(fontName)'으로 올려 둔다
  try{ await P.pg.getOperatorList(); }catch(_){}
  const tc = await P.pg.getTextContent(), vp = P.pg.getViewport({scale:1}), U = pdfjs.Util;
  const runs = [];
  for(const it of tc.items){
    if(!it.str) { if(it.hasEOL && runs.length) runs[runs.length-1].eol = true; continue; }
    const tx = U.transform(vp.transform, it.transform), h = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]);
    const dl = Math.hypot(tx[0], tx[1]) || 1, ul = Math.hypot(tx[2], tx[3]) || 1;
    const fam = tc.styles && tc.styles[it.fontName] && tc.styles[it.fontName].fontFamily;
    runs.push({s: it.str, x: tx[4], y: tx[5], w: it.width * vp.scale, h, d: [tx[0]/dl, tx[1]/dl], up: [tx[2]/ul, tx[3]/ul], eol: !!it.hasEOL,
      font: `"${it.fontName}", ${fam || "sans-serif"}`});
  }
  let text = ""; const map = [];
  runs.forEach((r, ri)=>{
    for(let o=0;o<r.s.length;o++){ const ch = r.s[o]; if(ZW.test(ch)) continue; text += norm(ch); map.push({r: ri, o}); }
    const nx = runs[ri+1];
    if(r.eol || !nx){ text += "\n"; map.push(null); }
    else { const across = (nx.x - r.x)*r.up[0] + (nx.y - r.y)*r.up[1], along = (nx.x - r.x)*r.d[0] + (nx.y - r.y)*r.d[1];
      const same = Math.abs(across) < r.h*0.5, gap = along - r.w;
      if(!same){ text += "\n"; map.push(null); } else if(gap > r.h*0.25){ text += " "; map.push(null); } }
  });
  P.runs = runs; P.text = text; P.map = map;
  P.scanned = text.replace(/\s/g, "").length < 8;
}
// 찾은 범위 → 조각마다 칸(같은 조각 안에서는 하나로)
function boxesFromRuns(P, hit){
  const seg = new Map();
  for(let i=hit.a;i<hit.b;i++){ const m = P.map[i]; if(!m) continue; const s = seg.get(m.r) || {a: m.o, b: m.o + 1}; s.a = Math.min(s.a, m.o); s.b = Math.max(s.b, m.o + 1); seg.set(m.r, s); }
  const out = [];
  for(const [ri, s] of seg){
    // 조각 안 글자 자리: 앞부분 너비 ÷ 전체 너비(같은 글꼴로 잼) × 조각 너비. 글 방향(d)·위쪽(up)을 따라 네 꼭짓점을 잡아 감싼다(돌린 쪽·세로 글도)
    const r = P.runs[ri], full = meas(r.s, r.font) || 1, x0 = meas(r.s.slice(0, s.a), r.font)/full, x1 = meas(r.s.slice(0, s.b), r.font)/full;
    const pad = r.h*0.2, a0 = r.w*x0 - pad, a1 = r.w*x1 + pad, lo = -r.h*0.28, hi = r.h*0.98;
    const pts = [[a0,lo],[a0,hi],[a1,lo],[a1,hi]].map(([al, up])=>[r.x + r.d[0]*al + r.up[0]*up, r.y + r.d[1]*al + r.up[1]*up]);
    const xs = pts.map(p=>p[0]), ys = pts.map(p=>p[1]);
    out.push({x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys)});
  }
  return out;
}
function boxesFromOcr(P, hit){
  const ws = new Set(); for(let i=hit.a;i<hit.b;i++){ const m = P.map[i]; if(m) ws.add(m.r); }
  const byLine = new Map(); for(const wi of ws){ const w = P.ocr[wi], L = byLine.get(w.line) || {x0:1e9, y0:1e9, x1:-1e9, y1:-1e9};
    L.x0 = Math.min(L.x0, w.x0); L.y0 = Math.min(L.y0, w.y0); L.x1 = Math.max(L.x1, w.x1); L.y1 = Math.max(L.y1, w.y1); byLine.set(w.line, L); }
  return [...byLine.values()].map(L=>{ const pad = (L.y1 - L.y0)*0.25; return {x: L.x0 - pad, y: L.y0 - pad, w: L.x1 - L.x0 + pad*2, h: L.y1 - L.y0 + pad*2}; });
}
function detect(P){
  const keep = P.boxes.filter(b=>b.kind==="hand"), off = new Set(P.boxes.filter(b=>b.kind==="auto" && !b.on).map(b=>b.key));
  const auto = [];
  if(P.text){
    for(const h of find(P.text)){
      const bx = P.ocr ? boxesFromOcr(P, h) : boxesFromRuns(P, h);
      bx.forEach((b, j)=>{ const key = `${h.k}|${h.a}|${j}`; auto.push({...b, id: ++uid, kind:"auto", label: h.label, v: h.v, key, on: !off.has(key)}); });
    }
  }
  P.boxes = auto.concat(keep);
}
function detectAll(){ pages.forEach(P=>{ detect(P); drawBoxes(P); }); summary(); }
function summary(){
  const cnt = {}; let n = 0, hand = 0;
  pages.forEach(P=>P.boxes.forEach(b=>{ if(!b.on) return; if(b.kind==="hand"){ hand++; return; } cnt[b.label] = (cnt[b.label]||0) + 1; n++; }));
  $("rdCount").textContent = !doc ? "" : (n || hand) ? Object.entries(cnt).map(([k,v])=>`${k} ${v}`).concat(hand ? [`직접 그린 칸 ${hand}`] : []).join(" · ") : "찾은 개인정보가 없습니다";
  const scanned = pages.filter(P=>P.scanned && !P.ocr).length;
  $("rdScanRow").hidden = !scanned; if(scanned) $("rdOcrMsg").textContent = `글자가 그림으로만 든 쪽이 ${scanned}쪽 있습니다. 글자 인식으로 찾거나 아래에서 칸을 직접 그리세요.`;
  $("rdGo").disabled = busy || !doc || (!pages.some(P=>P.boxes.some(b=>b.on)) && !$("rdAll").checked);
}
// ---------- 열기 ----------
async function open(fs){
  K = K || await kit();
  const f = fs.find(K.isPdf); if(!f){ K.toast("PDF 파일만 넣을 수 있습니다"); return; }
  if(fs.length>1) K.toast("PDF는 한 번에 하나만 씁니다. 첫 파일을 넣었습니다");
  if(busy) return;
  $("rdStatus").textContent = "PDF 여는 중…"; $("rdHint").textContent = ""; $("rdPages").innerHTML = ""; pages = []; doc = null; summary();
  try{
    const b = new Uint8Array(await f.arrayBuffer());
    if(K.encrypted(b)) throw Object.assign(new Error(K.LOCKED), {locked:true});
    pdfjs = await K.js();
    const d = await K.openJs(b);
    file = f; bytes = b; doc = d;
    for(let n=1;n<=d.numPages;n++){ const pg = await d.getPage(n), vp = pg.getViewport({scale:1}); const P = {n, W: vp.width, H: vp.height, pg, boxes: []}; await readText(P); pages.push(P); }
    $("rdStatus").textContent = `${f.name} · ${d.numPages}쪽`;
    if(!$("rdName").dataset.touched) $("rdName").value = f.name.replace(/\.pdf$/i, "") + "-가림";
    build(); detectAll();
  }catch(e){ doc = null; $("rdStatus").innerHTML = e.locked || /password/i.test(String(e && (e.name+e.message))) ? K.LOCKED : "PDF를 열지 못했습니다. 손상되었거나 PDF가 아닌 파일입니다."; summary(); }
}
// ---------- 쪽 화면 ----------
function build(){
  const box = $("rdPages"); box.innerHTML = ""; if(obs) obs.disconnect();
  obs = new IntersectionObserver(es=>es.forEach(en=>{ if(en.isIntersecting){ obs.unobserve(en.target); paint(pages[+en.target.dataset.i]); } }), {rootMargin:"600px"});
  pages.forEach((P, i)=>{
    const el = document.createElement("div"); el.className = "rdpage"; el.dataset.i = i; el.style.aspectRatio = `${P.W} / ${P.H}`;
    el.innerHTML = `<canvas aria-hidden="true"></canvas><div class="rdbx"></div><span class="psno">${P.n} / ${pages.length}쪽</span>`;
    box.appendChild(el); P.el = el; obs.observe(el);
  });
}
async function paint(P){
  const cv = P.el.querySelector("canvas"), W = P.el.clientWidth || 700, dpr = Math.min(2, Math.max(1.5, window.devicePixelRatio||1));
  const vp = P.pg.getViewport({scale: W/P.W*dpr}); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
  try{ await P.pg.render({canvasContext: cv.getContext("2d"), viewport: vp}).promise; P.el.classList.add("done"); }catch(_){}
}
function drawBoxes(P){
  if(!P.el) return;
  P.el.querySelector(".rdbx").innerHTML = P.boxes.map(b=>`<button type="button" class="rdb ${b.kind}${b.on ? "" : " off"}" data-id="${b.id}" style="left:${b.x/P.W*100}%;top:${b.y/P.H*100}%;width:${b.w/P.W*100}%;height:${b.h/P.H*100}%" title="${K.esc(b.label || "직접 그린 칸")}" aria-label="${K.esc(b.label || "직접 그린 칸")}${b.kind==="auto" ? (b.on ? ", 누르면 가리지 않음" : ", 누르면 다시 가림") : ", 누르면 지움"}"></button>`).join("");
}
// 칸 누르기 = 켜고 끄기(자동)·지우기(직접), 빈 곳 끌기 = 새 칸
let drag = null;
$("rdPages").addEventListener("pointerdown", e=>{
  const el = e.target.closest(".rdpage"); if(!el) return; const P = pages[+el.dataset.i];
  if(e.target.closest(".rdb")){ drag = {tap: e.target.closest(".rdb"), P, sx: e.clientX, sy: e.clientY}; return; }
  if(e.pointerType!=="mouse" && !$("rdPages").classList.contains("draw")) return;   // 손가락은 '칸 그리기'를 켰을 때만(스크롤과 겹치지 않게)
  e.preventDefault(); const r = el.getBoundingClientRect(), g = document.createElement("i"); g.className = "rdghost"; el.querySelector(".rdbx").appendChild(g);
  el.setPointerCapture(e.pointerId); drag = {P, el, r, g, sx: e.clientX, sy: e.clientY};
});
$("rdPages").addEventListener("pointermove", e=>{
  if(!drag || drag.tap) return; const d = drag, x0 = Math.min(d.sx, e.clientX) - d.r.left, y0 = Math.min(d.sy, e.clientY) - d.r.top;
  Object.assign(d.g.style, {left: x0 + "px", top: y0 + "px", width: Math.abs(e.clientX - d.sx) + "px", height: Math.abs(e.clientY - d.sy) + "px"});
});
const up = e=>{
  if(!drag) return; const d = drag; drag = null;
  if(d.tap){ if(Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8) return; const b = d.P.boxes.find(x=>x.id===+d.tap.dataset.id); if(!b) return;
    if(b.kind==="hand") d.P.boxes = d.P.boxes.filter(x=>x!==b); else b.on = !b.on; drawBoxes(d.P); summary(); return; }
  d.g.remove(); const w = Math.abs(e.clientX - d.sx), h = Math.abs(e.clientY - d.sy); if(w < 6 || h < 6) return;
  const k = d.P.W / d.r.width, x = (Math.min(d.sx, e.clientX) - d.r.left)*k, y = (Math.min(d.sy, e.clientY) - d.r.top)*k;
  d.P.boxes.push({id: ++uid, kind:"hand", x: Math.max(0, x), y: Math.max(0, y), w: Math.min(w*k, d.P.W - x), h: Math.min(h*k, d.P.H - y), on: true, label: ""});
  drawBoxes(d.P); summary();
};
$("rdPages").addEventListener("pointerup", up); $("rdPages").addEventListener("pointercancel", ()=>{ if(drag && drag.g) drag.g.remove(); drag = null; });
// ---------- 스캔 쪽 글자 인식 ----------
const loadTess = ()=>window.Tesseract ? Promise.resolve() : new Promise((ok,no)=>{ const s = document.createElement("script"); s.src = TESS + "tesseract.min.js"; s.onload = ok; s.onerror = ()=>no(new Error("글자 인식 엔진을 받지 못했습니다")); document.head.appendChild(s); });
async function ocrScanned(){
  const todo = pages.filter(P=>P.scanned && !P.ocr); if(!todo.length || busy) return;
  busy = true; summary(); const btn = $("rdOcr"); btn.disabled = true;
  try{
    await loadTess();
    if(!worker){ worker = await Tesseract.createWorker(["kor","eng"], 1, {workerPath: TESS + "worker.min.js", corePath: TESS, langPath: TESS + "lang", gzip: true});
      await worker.setParameters({tessedit_pageseg_mode: "4"}); }
    for(let k=0;k<todo.length;k++){
      const P = todo[k]; $("rdOcrMsg").textContent = `${P.n}쪽 글자 읽는 중… (${k+1}/${todo.length})`;
      const s = Math.min(300/72, 3500/Math.max(P.W, P.H)), vp = P.pg.getViewport({scale: s}), cv = document.createElement("canvas");
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
      await P.pg.render({canvasContext: x, viewport: vp}).promise;
      await worker.setParameters({user_defined_dpi: String(Math.round(s*72))});
      const r = await worker.recognize(cv, {}, {blocks: true}); cv.width = cv.height = 0;
      const ocr = [], map = []; let text = "", line = 0;
      for(const b of r.data.blocks||[]) for(const pa of b.paragraphs||[]) for(const l of pa.lines||[]){
        line++; for(const w of l.words||[]){ const t = (w.text||"").trim(); if(!t) continue;
          const wi = ocr.length; ocr.push({x0: w.bbox.x0/s, y0: w.bbox.y0/s, x1: w.bbox.x1/s, y1: w.bbox.y1/s, line});
          if(text && !text.endsWith("\n")){ text += " "; map.push(null); }
          for(const ch of t){ text += norm(ch); map.push({r: wi}); } }
        text += "\n"; map.push(null);
      }
      P.ocr = ocr; P.text = text; P.map = map; detect(P); drawBoxes(P);
    }
    $("rdOcrMsg").textContent = "";
  }catch(e){ $("rdOcrMsg").textContent = "글자를 읽지 못했습니다. " + toolErr(e, "잠시 뒤 다시 해 보세요."); }
  busy = false; btn.disabled = false; summary();
}
// ---------- 저장 ----------
async function go(){
  if(busy || !doc) return; busy = true; summary(); $("rdBar").hidden = false; $("rdHint").textContent = "만드는 중…";
  try{
    const L = await K.lib(), src = await K.load(bytes), out = await L.PDFDocument.create(), all = $("rdAll").checked, color = $("rdColor").value, S = DPI/72;
    let flat = 0;
    for(let i=0;i<pages.length;i++){
      const P = pages[i], bx = P.boxes.filter(b=>b.on);
      if(!bx.length && !all){ const [cp] = await out.copyPages(src, [i]); out.addPage(cp); }
      else {
        const vp = P.pg.getViewport({scale: S}), cv = document.createElement("canvas"); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
        await P.pg.render({canvasContext: x, viewport: vp}).promise;
        x.fillStyle = color; bx.forEach(b=>x.fillRect(Math.floor(b.x*S), Math.floor(b.y*S), Math.ceil(b.w*S) + 1, Math.ceil(b.h*S) + 1));
        const jpg = await new Promise(r=>cv.toBlob(r, "image/jpeg", 0.9)); cv.width = cv.height = 0;
        const im = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
        out.addPage([P.W, P.H]).drawImage(im, {x: 0, y: 0, width: P.W, height: P.H}); flat++;
      }
      $("rdBar").firstElementChild.style.width = Math.round((i+1)/pages.length*90) + "%";
    }
    out.setProducer("SHIFT AI 무료 도구"); out.setCreator("SHIFT AI 무료 도구");
    const data = await out.save();
    // 확인: 결과 PDF 를 다시 읽어 가린 글자가 남았는지 찾는다
    const vals = [...new Set(pages.flatMap(P=>P.boxes.filter(b=>b.on && b.v).map(b=>b.v)))], chk = await K.openJs(data);
    let left = [];
    for(let n=1;n<=chk.numPages;n++){ const tc = await (await chk.getPage(n)).getTextContent(), t = tc.items.map(it=>it.str).join("").replace(/\s/g, "");
      for(const v of vals){ const vv = v.replace(/\s/g, ""); if(vv && t.includes(vv)) left.push(v); } }
    chk.destroy(); left = [...new Set(left)];
    const name = K.safeName($("rdName").value, "문서-가림") + ".pdf"; K.save(data, name);
    $("rdBar").firstElementChild.style.width = "100%";
    $("rdHint").innerHTML = left.length ? `<b>주의:</b> 결과 PDF에 가린 글자 ${left.length}개가 아직 글자로 남아 있습니다(${left.map(K.esc).join(", ")}). 그 쪽의 칸을 확인해 주세요.`
      : `${flat}쪽을 그림으로 바꿔 가린 PDF를 내려받았습니다(${K.kb(data.length)}). 결과 PDF에서 가린 글자 ${vals.length}개를 다시 찾아봤고, 남아 있지 않습니다.`;
  }catch(e){ $("rdHint").innerHTML = e.locked ? K.LOCKED : K.esc(toolErr(e, "만들지 못했습니다.")); }
  busy = false; setTimeout(()=>{ $("rdBar").hidden = true; $("rdBar").firstElementChild.style.width = "0"; }, 600); summary();
}
// ---------- 이벤트 ----------
$("rdTypes").innerHTML = TYPES.map(t=>`<label><input type="checkbox" data-k="${t.k}" checked> ${t.name}</label>`).join("");
$("rdTypes").addEventListener("change", e=>{ const c = e.target.closest("input[data-k]"); if(!c) return; on[c.dataset.k] = c.checked; if(doc) detectAll(); });
let wT; $("rdWords").addEventListener("input", ()=>{ clearTimeout(wT); wT = setTimeout(()=>{ if(doc) detectAll(); }, 250); });
$("rdOcr").addEventListener("click", ocrScanned);
$("rdAll").addEventListener("change", summary);
$("rdName").addEventListener("input", ()=>{ $("rdName").dataset.touched = "1"; });
$("rdGo").addEventListener("click", go);
// 휴대폰: 쪽 위 끌기는 스크롤이므로 '칸 그리기'를 켜야 그린다
const tg = document.createElement("button"); tg.type = "button"; tg.className = "ghost rddraw"; tg.textContent = "손가락으로 칸 그리기: 꺼짐"; tg.setAttribute("aria-pressed", "false");
tg.addEventListener("click", ()=>{ const onNow = $("rdPages").classList.toggle("draw"); tg.setAttribute("aria-pressed", String(onNow)); tg.textContent = `손가락으로 칸 그리기: ${onNow ? "켜짐(끄면 쪽을 넘길 수 있음)" : "꺼짐"}`; });
$("rdPages").before(tg);
let rzT; window.addEventListener("resize", ()=>{ clearTimeout(rzT); rzT = setTimeout(()=>pages.forEach(P=>{ if(P.el && P.el.classList.contains("done")) paint(P); }), 200); });
kit().then(k=>{ K = k; K.dropZone($("rdDrop"), $("rdFile"), open); }).catch(()=>{ $("rdStatus").textContent = "프로그램을 받지 못했습니다. 새로 고침해 주세요."; });
summary();
})();
