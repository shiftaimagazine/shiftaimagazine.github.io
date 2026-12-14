// SHIFT AI 무료 도구 공용(12/15) — 이미 있는 PDF 를 열고, 쪽 위에 글자·그림을 얹고, 내려받기까지.
// 쪽 번호 넣기·워터마크·PDF 개인정보 가리기·스캔 PDF 글자 인식·PPT → PDF 가 같이 쓴다(/assets/pdf-kit.js → window.SHIFT_PK).
// PDF 쓰기는 /lib/pdf-lib/(MIT), 쪽 그리기는 /lib/pdfjs/(PDF.js, Apache-2.0), 한국어 글자는 /lib/fonts/pretendard/(OFL-1.1, 원본 그대로)를
// /lib/fontkit/(@pdf-lib/fontkit, MIT)으로 넣되 쓴 글자만 담는다. 파일은 이 브라우저 안에서만 다룬다.
(function(){
"use strict";
if(window.SHIFT_PK) return;
const PDFLIB = "/lib/pdf-lib/pdf-lib.min.js", FONTKIT = "/lib/fontkit/fontkit.umd.min.js", FONT = "/lib/fonts/pretendard/Pretendard-", ZIP = "/lib/jszip/jszip.min.js";
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const lib = ()=>script(PDFLIB, ()=>!!window.PDFLib).then(()=>window.PDFLib);
const zip = ()=>script(ZIP, ()=>!!window.JSZip).then(()=>window.JSZip);
let pdfjs = null;
const js = async ()=>{ if(!pdfjs){ pdfjs = await import("/lib/pdfjs/pdf.min.js"); pdfjs.GlobalWorkerOptions.workerSrc = "/lib/pdfjs/pdf.worker.min.js"; } return pdfjs; };
const openJs = async (bytes, password)=>(await js()).getDocument({data: bytes.slice(0), password, cMapUrl:"/lib/pdfjs/cmaps/", cMapPacked:true, isEvalSupported:false}).promise;

// 글꼴: fontkit 1.1.1 의 글꼴 줄이기는 글자 모양 길이가 홀수면 한글이 빠진다 → pdf-write.js 와 같은 덧대기(라이브러리 파일은 그대로)
const fontBytes = {};
const getFont = w=>fontBytes[w] || (fontBytes[w] = fetch(FONT + w + ".ttf").then(r=>{ if(!r.ok) throw new Error("글꼴을 받지 못했습니다. 새로 고침해 주세요."); return r.arrayBuffer(); }));
let padded = false;
function padFix(bytes){
  if(padded) return; padded = true;
  const P = Object.getPrototypeOf(window.fontkit.create(bytes).createSubset()), add = P._addGlyph;
  if(typeof add!=="function" || add.__shiftPad) return;
  const f = function(gid){ const r = add.call(this, gid), b = this.glyf[r];
    if(b && b.length & 1){ const n = new b.constructor(b.length + 1); n.set(b, 0); this.glyf[r] = n; this.offset += 1; }
    return r; };
  f.__shiftPad = true; P._addGlyph = f;
}
async function font(doc, w="Regular"){
  await script(FONTKIT, ()=>!!window.fontkit);
  const b = await getFont(w); padFix(b); doc.registerFontkit(window.fontkit);
  return doc.embedFont(b, {subset:true});
}
// 캔버스(미리 보기·사진)에도 PDF 와 같은 글꼴을 쓴다 → 미리 본 모양과 결과가 같다. 이름: "SHIFT Pretendard"
const faces = {};
function canvasFont(w="Bold"){
  return faces[w] || (faces[w] = getFont(w).then(b=>{ const f = new FontFace("SHIFT Pretendard", b.slice(0), {weight: w==="Bold" ? "700" : "400"}); document.fonts.add(f); return f.load(); }).then(()=>"SHIFT Pretendard").catch(()=>"sans-serif"));
}
// 암호: pdf-lib 는 암호 PDF 를 열어도 내용을 못 읽는다. 열람 암호든 편집 제한이든 /Encrypt 가 있으면 먼저 알린다.
function encrypted(bytes){
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), d = new TextDecoder("latin1");
  return /\/Encrypt\s*\d+\s+\d+\s+R|\/Encrypt\s*<</.test(d.decode(u.subarray(Math.max(0, u.length - 131072)))) || /\/Encrypt\s*\d+\s+\d+\s+R/.test(d.decode(u.subarray(0, Math.min(u.length, 8192))));
}
const LOCKED = "암호가 걸린(보호된) PDF입니다. 먼저 <a href=\"/tools/pdf-password/\">PDF 암호 풀기</a>에서 아는 암호로 푼 뒤 넣어 주세요.";
async function load(bytes){
  const L = await lib();
  if(encrypted(bytes)) { const e = new Error(LOCKED); e.locked = true; throw e; }
  try{ return await L.PDFDocument.load(bytes, {updateMetadata:false}); }
  catch(e){ if(/encrypt/i.test(String(e))){ const x = new Error(LOCKED); x.locked = true; throw x; } throw new Error("PDF를 읽지 못했습니다. 손상되었거나 PDF가 아닌 파일입니다."); }
}
// 화면에 보이는 쪽(돌린 쪽은 돌린 대로, 왼쪽 위가 0, 아래로 갈수록 +) 좌표 → PDF 좌표.
// PDF 의 /Rotate 는 보여 줄 때 시계 방향으로 돌리는 각도. pdf-lib 의 rotate 는 기준점을 축으로 반시계 방향.
function frame(pg){
  const cb = pg.getCropBox(), rot = ((pg.getRotation().angle % 360) + 360) % 360;
  const W = rot % 180 ? cb.height : cb.width, H = rot % 180 ? cb.width : cb.height;
  const at = (u, v)=> rot===90 ? {x: cb.x + v, y: cb.y + u} : rot===180 ? {x: cb.x + cb.width - u, y: cb.y + v}
    : rot===270 ? {x: cb.x + cb.width - v, y: cb.y + cb.height - u} : {x: cb.x + u, y: cb.y + cb.height - v};
  return {W, H, rot, at, cb};
}
// 화면 좌표의 가운데(cu, cv)에 w×h 상자를 화면에서 반시계 deg 만큼 돌려 놓을 때, pdf-lib 에 넘길 기준점(상자 왼쪽 아래)과 각도
// up: 글자일 때 기준선이 상자 아래에서 얼마나 위에 있는지(0 = 그림)
function place(F, cu, cv, w, h, deg, up=0){
  const t = deg*Math.PI/180, d = [Math.cos(t), -Math.sin(t)], n = [Math.sin(t), Math.cos(t)];   // 글 방향, 아래 방향(화면)
  const u = cu - d[0]*w/2 + n[0]*(h/2 - up), v = cv - d[1]*w/2 + n[1]*(h/2 - up);
  return {...F.at(u, v), rotate: ((deg + F.rot) % 360 + 360) % 360};
}
function hex(c){ const m = /^#?([0-9a-f]{6})$/i.exec(c||""); const n = m ? parseInt(m[1],16) : 0; return window.PDFLib.rgb(((n>>16)&255)/255, ((n>>8)&255)/255, (n&255)/255); }
const safeName = (s, d)=>(String(s||"").trim() || d).replace(/[\\/:*?"<>|]/g,"_").replace(/\.pdf$/i,"");
function save(data, name, type="application/pdf"){
  const b = data instanceof Blob ? data : new Blob([data], {type});
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 8000); return b;
}
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let toastT;
const toast = m=>{ const t = document.getElementById("toast"); if(!t) return; t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(()=>t.classList.remove("on"), 2400); };
function dropZone(z, inp, cb){
  inp.addEventListener("change", e=>{ const fs = [...e.target.files]; e.target.value = ""; if(fs.length) cb(fs); });
  z.addEventListener("keydown", e=>{ if(e.target===z && (e.key==="Enter"||e.key===" ")){ e.preventDefault(); inp.click(); } });
  ["dragenter","dragover"].forEach(ev=>z.addEventListener(ev, e=>{ e.preventDefault(); z.classList.add("on"); }));
  ["dragleave","drop"].forEach(ev=>z.addEventListener(ev, e=>{ e.preventDefault(); z.classList.remove("on"); }));
  z.addEventListener("drop", e=>{ const fs = [...(e.dataTransfer.files||[])]; if(fs.length) cb(fs); });
}
const isPdf = f=>/\.pdf$/i.test(f.name) || f.type==="application/pdf";
// 쪽 범위 "1-3, 7, 10-" → 쪽 번호 집합(1부터). 잘못 적으면 null
function pages(s, n){
  s = String(s||"").replace(/\s/g,""); if(!s) return null;
  const set = new Set();
  for(const part of s.split(/[,，]/)){
    if(!part) continue;
    const m = part.match(/^(\d+)?(?:([-~])(\d+)?)?$/); if(!m || (!m[1] && !m[3])) return null;
    let a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : n) : a; if(a>b) [a,b] = [b,a];
    for(let i=Math.max(1,a); i<=Math.min(n,b); i++) set.add(i);
  }
  return set;
}
window.SHIFT_PK = {script, lib, zip, js, openJs, font, canvasFont, encrypted, load, frame, place, hex, safeName, save, kb, esc, toast, dropZone, isPdf, pages, LOCKED};
})();
