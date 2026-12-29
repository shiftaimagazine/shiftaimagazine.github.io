// SHIFT AI 무료 도구 — 스캔 PDF 글자 인식(PDF OCR). 쪽을 PDF.js 로 그림으로 그린 뒤 /lib/tesseract/(tesseract.js 7, 한국어·영어)로 읽는다.
// '글자 검색되는 PDF'는 원래 PDF 쪽은 그대로 두고, 읽은 낱말을 같은 자리에 투명(opacity 0)한 글자로 깐다(공용 /assets/pdf-kit.js: pdf-lib + 프리텐다드).
// 파일은 이 브라우저 안에서만 다룬다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("poDrop")) return;
const KIT = "/assets/pdf-kit.js", TESS = "/lib/tesseract/", MAXP = 50;
const kit = ()=>new Promise((ok,no)=>{ if(window.SHIFT_PK) return ok(window.SHIFT_PK); const s = document.createElement("script"); s.src = KIT; s.onload = ()=>ok(window.SHIFT_PK); s.onerror = ()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
let K = null, file = null, bytes = null, jsDoc = null, busy = false, stop = false, worker = null, wLang = "", res = null;
// res: {pages:[{p, W, H, words:[{t, x0,y0,x1,y1(화면 pt)}], text}], lang}
const say = m=>{ $("poStatus").innerHTML = m; };
const prog = m=>{ $("poProg").textContent = m; };
const toast = m=>K && K.toast(m);
const bar = r=>{ $("poBar").hidden = r==null; if(r!=null) $("poBar").firstElementChild.style.width = Math.round(Math.max(0, Math.min(1, r))*100) + "%"; };

async function open(fs){
  K = K || await kit();
  const f = fs.find(K.isPdf); if(!f){ toast("PDF 파일만 넣을 수 있습니다"); return; }
  if(fs.length>1) toast("PDF는 한 번에 하나만 씁니다. 첫 파일을 넣었습니다");
  if(busy) return;
  file = null; bytes = null; res = null; showResult(); $("poHasText").hidden = true; say("PDF 여는 중…");
  try{
    const b = new Uint8Array(await f.arrayBuffer());
    if(K.encrypted(b)) throw Object.assign(new Error(K.LOCKED), {locked:true});
    if(jsDoc){ jsDoc.destroy(); jsDoc = null; }
    jsDoc = await K.openJs(b); file = f; bytes = b;
    say(`${K.esc(f.name)} · ${jsDoc.numPages}쪽`);
    // 이미 글자가 든 PDF 인지 앞 3쪽만 살핀다
    let chars = 0; for(let i=1;i<=Math.min(3, jsDoc.numPages);i++){ const tc = await (await jsDoc.getPage(i)).getTextContent(); chars += tc.items.reduce((a,x)=>a + (x.str||"").trim().length, 0); }
    if(chars > 80){ $("poHasText").hidden = false; $("poHasText").innerHTML = `이 PDF에는 이미 글자가 들어 있습니다(앞쪽에서 ${chars}자). <a href="/tools/pdf-to-text/">PDF 글자 뽑기</a>가 더 빠르고 정확합니다. 스캔한 쪽이 섞여 있으면 여기서 읽어도 됩니다.`; }
  }catch(e){ say(e.locked || /password/i.test(String(e && (e.name+e.message))) ? K.LOCKED : "PDF를 열지 못했습니다. 손상되었거나 PDF가 아닌 파일입니다."); }
  draw();
}
function list(){
  const n = jsDoc ? jsDoc.numPages : 0; if(!n) return null;
  const s = $("poRange").value.trim() ? K.pages($("poRange").value, n) : new Set(Array.from({length:n}, (_,i)=>i+1));
  return s && s.size ? [...s].sort((a,b)=>a-b) : null;
}
function draw(){
  const ps = jsDoc ? list() : null;
  $("poRange").classList.toggle("bad", !!jsDoc && !!$("poRange").value.trim() && !ps);
  $("poRun").disabled = busy || !ps;
  $("poRun").textContent = ps ? `${Math.min(ps.length, MAXP)}쪽 글자 읽기 시작` : "글자 읽기 시작";
  $("poStop").hidden = !busy;
}
// ---------- 읽기 ----------
const loadTess = ()=>window.Tesseract ? Promise.resolve() : new Promise((ok,no)=>{ const s = document.createElement("script"); s.src = TESS + "tesseract.min.js"; s.onload = ok; s.onerror = ()=>no(new Error("글자 인식 엔진을 받지 못했습니다")); document.head.appendChild(s); });
let cur = {i:0, n:1};
async function getWorker(lang){
  if(worker && wLang===lang) return worker;
  if(worker){ await worker.terminate(); worker = null; }
  await loadTess();
  worker = await Tesseract.createWorker(lang.split("+"), 1, {workerPath: TESS + "worker.min.js", corePath: TESS, langPath: TESS + "lang", gzip: true,
    logger: m=>{ if(m.status==="recognizing text") bar((cur.i + (m.progress||0))/cur.n); else if(/loading|initializ/.test(m.status||"")) prog("글자 인식 데이터를 준비하는 중입니다… (처음 한 번만 오래 걸립니다)"); }});
  // tesseract.js 기본 '한 덩어리 글(PSM 6)'은 표 칸을 건너뛰고, '자동(PSM 3)'은 쪽 끝까지 가는 긴 줄의 뒷부분을 떼어 버리는 일이 있었다(12/15 시험).
  // '크기가 다른 글이 한 단으로(PSM 4)'가 본문·표 모두 가장 잘 읽었다. 대신 2단 문서는 줄이 섞일 수 있다(페이지에 적어 둠).
  await worker.setParameters({tessedit_pageseg_mode: "4", preserve_interword_spaces: "1"});
  wLang = lang; return worker;
}
function tidy(t){
  t = t.replace(/ㆍ/g, "·").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if($("poJoin").checked) t = t.split(/\n{2,}/).map(par=>par.split("\n").reduce((acc, ln)=>{
    if(!acc) return ln;
    return /[.!?。:;)\]」』"']$|다$|요$/.test(acc.trim()) || /^\s*(?:[-•·*]|\d+[.)])\s/.test(ln) ? acc + "\n" + ln : acc + " " + ln.trim();
  }, "")).join("\n\n");
  return t;
}
async function run(){
  const ps0 = list(); if(busy || !ps0) return;
  const ps = ps0.slice(0, MAXP); if(ps0.length > MAXP) toast(`한 번에 ${MAXP}쪽까지 읽습니다. 앞의 ${MAXP}쪽만 읽습니다`);
  busy = true; stop = false; res = null; showResult(); draw(); bar(0);
  const lang = document.querySelector("input[name=poLang]:checked").value, dpi = +$("poDpi").value, t0 = Date.now(), pages = [];
  try{
    prog("글자 인식 엔진을 여는 중입니다…");
    const w = await getWorker(lang); cur.n = ps.length;
    for(let k=0;k<ps.length;k++){
      if(stop) break;
      cur.i = k; const p = ps[k];
      prog(`${k+1} / ${ps.length}쪽 읽는 중… (${p}쪽)`);
      const pg = await jsDoc.getPage(p), vp1 = pg.getViewport({scale:1});
      const s = Math.min(dpi/72, 3500/Math.max(vp1.width, vp1.height)), vp = pg.getViewport({scale:s}), cv = document.createElement("canvas");
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
      await pg.render({canvasContext:x, viewport:vp}).promise;
      await w.setParameters({user_defined_dpi: String(Math.round(s*72))});   // 그린 해상도를 알려 줘야 엔진이 글자 크기를 잘못 짐작하지 않는다
      const r = await w.recognize(cv, {}, {text:true, blocks:true}); cv.width = cv.height = 0;
      // 숨은 글자는 줄 단위로 깐다(한국어는 낱말이 글자 하나씩 쪼개져 나오는 일이 있어, 낱말마다 깔면 찾기에서 '근 로'처럼 끊긴다)
      const words = [], kx = vp1.width/vp.width;
      for(const b of r.data.blocks||[]) for(const pa of b.paragraphs||[]) for(const l of pa.lines||[]){
        const t = (l.text||"").replace(/\s+/g, " ").trim(); if(!t || l.confidence < 25) continue;
        words.push({t, x0: l.bbox.x0*kx, y0: l.bbox.y0*kx, x1: l.bbox.x1*kx, y1: l.bbox.y1*kx});
      }
      pages.push({p, W: vp1.width, H: vp1.height, words, text: tidy(r.data.text||""), conf: r.data.confidence||0});
      res = {pages, lang}; showResult(t0);
    }
    bar(1);
    prog(stop ? `멈췄습니다. 읽은 ${pages.length}쪽까지 결과를 쓸 수 있습니다.` : `다 읽었습니다(${pages.length}쪽, ${((Date.now()-t0)/1000).toFixed(0)}초).`);
  }catch(e){
    prog("읽지 못했습니다. " + toolErr(e, "잠시 뒤 다시 해 보세요.")); try{ if(worker) await worker.terminate(); }catch(_){}
    worker = null; wLang = "";
  }
  busy = false; draw(); setTimeout(()=>bar(null), 600);
}
function showResult(t0){
  const has = !!(res && res.pages.length);
  ["poPdf","poCopy","poTxt","poAi"].forEach(id=>$(id).disabled = !has);
  if(!has){ $("poOut").value = ""; $("poSum").textContent = ""; $("poHint").textContent = ""; return; }
  const multi = res.pages.length > 1 || jsDoc.numPages > 1;
  $("poOut").value = res.pages.map(pg=>multi ? `--- ${pg.p}쪽 ---\n${pg.text}` : pg.text).join("\n\n");
  const chars = res.pages.reduce((a,pg)=>a + pg.text.replace(/\s/g,"").length, 0), avg = Math.round(res.pages.reduce((a,pg)=>a + pg.conf, 0)/res.pages.length);
  $("poSum").innerHTML = chars ? `${res.pages.length}쪽에서 <b>${chars.toLocaleString("ko-KR")}자</b>를 읽었습니다 · 인식 엔진이 매긴 확신도 평균 ${avg}점` + (t0 ? ` · ${((Date.now()-t0)/1000).toFixed(0)}초` : "")
    : "글자를 찾지 못했습니다. 스캔이 흐리거나 글자가 아주 작은지 확인하고 '정밀(300dpi)'로 다시 읽어 보세요.";
}
// ---------- 글자 검색되는 PDF ----------
async function makePdf(){
  if(!res || busy) return; const btn = $("poPdf"), t = btn.textContent; btn.disabled = true; btn.textContent = "만드는 중…"; $("poHint").textContent = "";
  try{
    const L = await K.lib(), doc = await K.load(bytes), font = await K.font(doc, "Regular"), fk = font.embedder && font.embedder.font;
    const ok = s=>[...s].filter(ch=>!fk || fk.hasGlyphForCodePoint(ch.codePointAt(0))).join("");
    let n = 0;
    for(const pg of res.pages){
      const page = doc.getPage(pg.p - 1), F = K.frame(page), sx = F.W/pg.W, sy = F.H/pg.H;   // PDF.js 쪽 크기와 pdf-lib 쪽 크기가 다르면 맞춘다
      for(const w of pg.words){
        const t = ok(w.t); if(!t) continue;
        const bw = (w.x1 - w.x0)*sx, bh = (w.y1 - w.y0)*sy, w1 = font.widthOfTextAtSize(t, 1); if(bw <= 0 || bh <= 0 || !w1) continue;
        const size = Math.max(1, Math.min(bw/w1, bh*1.3)), at = F.at(w.x0*sx, w.y1*sy - bh*0.18);
        page.drawText(t, {x: at.x, y: at.y, size, font, opacity: 0, rotate: L.degrees(F.rot)}); n++;
      }
    }
    doc.setProducer("SHIFT AI 무료 도구");
    const out = await doc.save(), name = K.safeName(file.name.replace(/\.pdf$/i, "") + "-글자검색", "스캔-글자검색") + ".pdf";
    K.save(out, name);
    $("poHint").textContent = `읽은 글 ${n.toLocaleString("ko-KR")}줄을 숨겨 깐 PDF를 내려받았습니다(${K.kb(out.length)}). 읽은 쪽(${res.pages.length}쪽)만 찾기가 됩니다.`;
  }catch(e){ $("poHint").innerHTML = e.locked ? K.LOCKED : K.esc(toolErr(e, "PDF를 만들지 못했습니다.")); }
  btn.textContent = t; btn.disabled = false;
}
async function copy(text, done){
  try{ await navigator.clipboard.writeText(text); toast(done); }
  catch(_){ const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try{ document.execCommand("copy"); toast(done); }catch(__){ toast("길게 눌러 복사해 주세요"); } ta.remove(); }
}
// ---------- 이벤트 ----------
kit().then(k=>{ K = k; K.dropZone($("poDrop"), $("poFile"), open); }).catch(()=>say("프로그램을 받지 못했습니다. 새로 고침해 주세요."));
$("poRange").addEventListener("input", draw);
$("poRun").addEventListener("click", run);
$("poStop").addEventListener("click", ()=>{ stop = true; prog("지금 읽는 쪽까지 마치고 멈춥니다…"); });
$("poPdf").addEventListener("click", makePdf);
$("poCopy").addEventListener("click", ()=>{ const t = $("poOut").value.trim(); if(t) copy(t, "복사했습니다"); });
$("poTxt").addEventListener("click", ()=>{ const t = $("poOut").value.trim(); if(!t) return; K.save(new Blob(["﻿" + t], {type:"text/plain;charset=utf-8"}), K.safeName(file.name.replace(/\.pdf$/i,""), "스캔") + "-글자.txt"); });
$("poAi").addEventListener("click", ()=>{
  const t = $("poOut").value.trim(); if(!t) return;
  const p = "아래는 스캔한 PDF에서 글자 인식(OCR)으로 뽑은 글입니다. 인식 과정에서 생긴 오탈자와 잘못 끊긴 줄을 바로잡아 읽기 좋게 정리해 주세요.\n"
    + "1) 원래 있던 문장과 숫자는 바꾸지 말고, 확실한 인식 오류만 고쳐 주세요.\n"
    + "2) '--- N쪽 ---' 구분은 그대로 두세요.\n"
    + "3) 무엇인지 확실하지 않은 글자나 숫자는 고치지 말고 [확인 필요]라고 표시해 주세요.\n\n"
    + "뽑은 글:\n" + t;
  copy(p, "프롬프트로 복사했습니다. 챗GPT·클로드·제미나이에 붙여 넣으세요");
});
draw();
})();
