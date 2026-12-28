// 무료 도구 공통(12/29~). build.py 가 도구마다 위젯보다 먼저 싣는다. 파일은 어디에도 보내지 않는다.
//  1) 견본으로 해 보기 — /lib/samples/ 의 견본 파일을 받아 그 도구의 파일 칸에 넣는다(자기 견본이 있는 도구는 건너뜀).
//  2) 화면 아무 데나 파일 놓기 — 칸 밖에 놓으면 브라우저가 그 파일을 열며 하던 일이 사라지던 것을 막고, 첫 파일 칸에 넣는다.
//  3) 이어서 하기 — 내려받은 결과를 다시 고르지 않고 다음 도구에 넣는다. 누를 때만 이 브라우저(IndexedDB)에 잠깐 두고, 다음 도구가 읽는 즉시 지운다.
//  4) 결과가 화면 아래에 생기면 '결과 보기' 단추를 잠깐 띄운다.
// 못 했을 때 보여 줄 말: 우리가 쓴 한글 안내면 그대로, 라이브러리가 낸 영어 오류면 준비한 말로(12/29. 예전엔 "Corrupted zip ?" 같은 말이 그대로 나왔음)
window.toolErr = (e, ko)=>{ const t = String(e && e.message || ""); if(/[가-힣]/.test(t)) return t; if(e) console.warn(e); return ko; };
(function(){
"use strict";
const m = /^\/tools\/([^\/]+)\//.exec(location.pathname); if(!m) return;
const id = m[1], pane = document.getElementById("tpTool") || document.querySelector("main .tool"); if(!pane) return;
const $ = s=>pane.querySelector(s), esc = s=>String(s).replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const el = (t,c,h)=>{ const e = document.createElement(t); if(c) e.className = c; if(h!=null) e.innerHTML = h; return e; };
const shown = e=>!!(e && e.getClientRects().length);
document.querySelectorAll(".tksample,.tknext,.tkgot,.tkpill").forEach(e=>e.remove());   // 미리 그려 저장한 HTML(prerender)에 이미 든 것 — 두 번 나오지 않게

// 파일 칸에 넣기: 사람이 고른 것과 똑같이 change 를 보낸다
function feed(input, files){
  try{ const dt = new DataTransfer(); files.forEach(f=>dt.items.add(f)); if(!input.multiple && files.length>1){ dt.items.clear(); dt.items.add(files[0]); } input.files = dt.files; }catch(e){ return false; }
  input.dispatchEvent(new Event("change", {bubbles:true})); return true;
}
const dropInput = ()=>[...pane.querySelectorAll(".odrop input[type=file]")].find(i=>shown(i.closest(".odrop")) && !i.disabled);

/* ---------- 1) 견본 ---------- */
const T = {pdf:"application/pdf", jpg:"image/jpeg", png:"image/png", heic:"image/heic", mp4:"video/mp4", docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document", pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation"};
const REPORT = ["report.pdf","견본 보고서.pdf"], LAKE = ["photo-lake.jpg","견본 호수.jpg"], DESK = ["photo-desk.jpg","견본 책상.jpg"], VIDEO = ["lake.mp4","견본 영상.mp4"];
const SAMPLE = {
  "ppt-to-pdf":["견본 발표 자료로 해 보기",["slides.pptx","견본 발표 자료.pptx"]],
  "pdf-redact":["견본 PDF로 해 보기",REPORT], "pdf-password":["견본 PDF로 해 보기",REPORT], "watermark":["견본 PDF로 해 보기",REPORT],
  "pdf-page-number":["견본 PDF로 해 보기",REPORT], "pdf-to-jpg":["견본 PDF로 해 보기",REPORT], "pdf-to-text":["견본 PDF로 해 보기",REPORT],
  "pdf-merge":["견본 PDF로 해 보기",REPORT,["contract.pdf","견본 협약서.pdf"]], "pdf-sign":["견본 협약서로 해 보기",["contract.pdf","견본 협약서.pdf"]],
  "pdf-compress":["견본 PDF로 해 보기",["photos.pdf","견본 사진 보고서.pdf"]], "pdf-ocr":["견본 스캔 PDF로 해 보기",["scan.pdf","견본 스캔.pdf"]],
  "image-crop":["견본 사진으로 해 보기",LAKE,DESK], "image-resize":["견본 사진으로 해 보기",LAKE], "jpg-to-pdf":["견본 사진으로 해 보기",LAKE,DESK],
  "exif-remove":["위치 정보가 든 견본으로 해 보기",LAKE], "upscale":["작은 견본 사진으로 해 보기",["photo-small.jpg","견본 작은 사진.jpg"]],
  "heic-to-jpg":["견본 HEIC로 해 보기",["photo-desk.heic","견본 책상.heic"]], "ocr":["견본 안내문으로 해 보기",["notice.png","견본 안내문.png"]],
  "table-ocr":["견본 표 사진으로 해 보기",["table.png","견본 표.png"]], "doc-to-text":["견본 문서로 해 보기",["memo.docx","견본 회의 메모.docx"]],
  "mp4-to-mp3":["견본 영상으로 해 보기",VIDEO], "video-to-gif":["견본 영상으로 해 보기",VIDEO], "video-trim":["견본 영상으로 해 보기",VIDEO]
};
const sp = SAMPLE[id], first = $(".odrop");
if(sp && first){
  const row = el("div","trow tksample"), b = el("button","ghost",esc(sp[0])), st = el("span","meta"); b.type = "button"; st.setAttribute("aria-live","polite"); row.append(b, st); first.after(row);
  b.addEventListener("click", async ()=>{
    const input = dropInput() || first.querySelector("input[type=file]"); if(!input || b.disabled) return;
    b.disabled = true; st.textContent = "견본을 불러오는 중…";
    try{
      const fs = await Promise.all(sp.slice(1).map(async ([f,n])=>{ const r = await fetch("/lib/samples/"+f); if(!r.ok) throw 0; return new File([await r.blob()], n, {type:T[f.split(".").pop()]||"", lastModified:Date.now()}); }));
      st.textContent = ""; if(!feed(input, fs)) throw 0;
    }catch(e){ st.textContent = "견본을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요."; }
    b.disabled = false;
  });
}

/* ---------- 2) 화면 아무 데나 놓기 ---------- */
const hasFiles = e=>[...((e.dataTransfer && e.dataTransfer.types)||[])].includes("Files");
let hot = null, offT = 0;
const off = ()=>{ if(hot){ hot.classList.remove("on"); hot = null; } };
window.addEventListener("dragover", e=>{
  if(!hasFiles(e)) return; const own = e.defaultPrevented; e.preventDefault();
  if(own) return;
  const i = dropInput(); if(i){ const d = i.closest(".odrop"); if(hot!==d){ off(); hot = d; d.classList.add("on"); } e.dataTransfer.dropEffect = "copy"; } else e.dataTransfer.dropEffect = "none";
  clearTimeout(offT); offT = setTimeout(off, 260);
});
window.addEventListener("drop", e=>{
  if(!hasFiles(e)) return; if(e.defaultPrevented){ off(); return; }
  e.preventDefault(); off(); const i = dropInput(), fs = [...e.dataTransfer.files]; if(!i || !fs.length) return;
  if(feed(i, fs)) i.closest(".odrop").scrollIntoView({block:"center", behavior:"smooth"});
});

/* ---------- 3) 이어서 하기 ---------- */
const NAME = {"pdf-merge":"PDF 합치기·나누기","pdf-compress":"용량 줄이기","pdf-page-number":"쪽 번호 넣기","watermark":"워터마크 넣기","pdf-password":"암호 걸기","pdf-sign":"서명·도장 넣기","pdf-to-jpg":"JPG로 바꾸기","pdf-to-word":"워드로 바꾸기","pdf-redact":"개인정보 가리기","pdf-to-text":"글자 뽑기",
  "image-crop":"크기 조절·자르기","image-resize":"용량 줄이기·인스타 규격","jpg-to-pdf":"PDF로 묶기","exif-remove":"위치 정보 지우기","image-convert":"다른 형식으로 바꾸기","photo-mosaic":"얼굴·번호판 가리기","upscale":"화질 올리기","ocr":"글자 뽑기","word-to-pdf":"PDF로 바꾸기","excel-to-pdf":"PDF로 바꾸기","excel-to-csv":"CSV로 바꾸기","table-to-chart":"차트 만들기","table-to-markdown":"마크다운 표로 바꾸기","ppt-to-pdf":"PDF로 바꾸기",
  "video-trim":"자르기·용량 줄이기","video-to-gif":"움짤 만들기","mp4-to-mp3":"소리만 MP3로","gif-to-mp4":"MP4로 바꾸기","audio-to-text":"글자로 받아쓰기","excel-merge":"다른 파일과 합치기"};
const NEXT = {pdf:["pdf-compress","pdf-page-number","pdf-password","pdf-merge","watermark","pdf-sign"], jpg:["image-resize","image-crop","jpg-to-pdf","watermark"], png:["image-crop","image-convert","jpg-to-pdf","image-resize"], webp:["image-convert","image-crop","jpg-to-pdf"],
  docx:["word-to-pdf"], xlsx:["excel-to-pdf","table-to-chart","excel-to-csv","table-to-markdown"], csv:["table-to-chart","excel-to-csv","table-to-markdown"], pptx:["ppt-to-pdf"], mp4:["video-trim","video-to-gif","mp4-to-mp3"], gif:["gif-to-mp4"], mp3:["audio-to-text"]};
const PREF = {"jpg-to-pdf":["pdf-compress","pdf-page-number","pdf-password"], "pdf-sign":["pdf-password","pdf-compress","pdf-merge"], "pdf-redact":["pdf-password","pdf-compress","pdf-merge"], "id-photo":["jpg-to-pdf","image-convert"], "bg-remove":["image-crop","image-convert","upscale"], "pdf-to-jpg":["image-crop","image-resize","watermark"], "photo-mosaic":["exif-remove","image-resize","watermark"], "exif-remove":["photo-mosaic","image-resize","watermark"]};
const DB = "shift-next", TTL = 10*60*1000;
const idb = (mode, fn)=>new Promise((ok, no)=>{ let r; try{ r = indexedDB.open(DB, 1); }catch(e){ return no(e); }
  r.onupgradeneeded = ()=>r.result.createObjectStore("f"); r.onerror = ()=>no(r.error);
  r.onsuccess = ()=>{ const db = r.result, tx = db.transaction("f", mode), q = fn(tx.objectStore("f")); tx.oncomplete = ()=>{ db.close(); ok(q && q.result); }; tx.onerror = tx.onabort = ()=>{ db.close(); no(tx.error); }; }; });
const blobs = new Map(), mk = URL.createObjectURL, rv = URL.revokeObjectURL; let last = null, box = null;
URL.createObjectURL = function(o){ const u = mk.call(URL, o); if(o instanceof Blob){ blobs.set(u, o); if(blobs.size>400) blobs.delete(blobs.keys().next().value); } return u; };
URL.revokeObjectURL = function(u){ blobs.delete(u); return rv.call(URL, u); };
function took(a){
  if(!a || !a.hasAttribute || !a.hasAttribute("download") || !/^blob:/.test(a.href)) return;
  const b = blobs.get(a.href), n = a.getAttribute("download") || ""; if(!b || !n) return;
  const x = (n.split(".").pop()||"").toLowerCase().replace("jpeg","jpg"), to = (PREF[id] && NEXT[x] ? PREF[id] : NEXT[x]||[]).filter(t=>t!==id && NAME[t]).slice(0,4);
  if(!to.length) return; last = {b, n};
  if(!box){ box = el("nav","tknext"); box.setAttribute("aria-label","이어서 하기"); const at = a.isConnected && a.closest(".tstep") || [...pane.querySelectorAll(".tstep")].filter(shown).pop(); if(!at) return; at.append(box);
    box.addEventListener("click", async e=>{ const l = e.target.closest("a"); if(!l || !last || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); if(l.dataset.go) return; l.dataset.go = "1";
      try{ await idb("readwrite", s=>s.put({b:last.b, n:last.n, t:Date.now()}, "next")); location.href = l.pathname+"?from=next#use"; }catch(x){ location.href = l.pathname+"#use"; } }); }
  box.innerHTML = `<b>이어서 하기</b><p><i>${esc(n)}</i> 파일을 다시 고르지 않고 바로 넣습니다. 이 브라우저 안에서만 옮깁니다.</p><div>${to.map(t=>`<a href="/tools/${t}/#use">${esc(NAME[t])}</a>`).join("")}</div>`;
}
document.addEventListener("click", e=>{ const a = e.target.closest && e.target.closest("a[download]"); if(a) took(a); }, true);
const clk = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if(!this.isConnected) took(this); return clk.apply(this, arguments); };
// 다음 도구에서 받기: 주소의 ?from=next 는 바로 지우고, 두었던 파일도 읽는 즉시 지운다. 10분이 지난 것은 쓰지 않고 지운다.
(async ()=>{
  const come = new URLSearchParams(location.search).get("from")==="next";
  if(come) try{ history.replaceState(history.state, "", location.pathname+location.hash); }catch(e){}
  if(!come && !(indexedDB.databases && (await indexedDB.databases().catch(()=>[])).some(d=>d.name===DB))) return;
  let r = null; try{ r = await idb("readwrite", s=>{ const q = s.get("next"); if(come) s.delete("next"); return q; }); if(!come && r && Date.now()-r.t>TTL) await idb("readwrite", s=>s.delete("next")); }catch(e){ return; }
  if(!come || !r || Date.now()-r.t>TTL) return;
  const go = ()=>{ const i = dropInput() || $("input[type=file]"); if(!i) return; const say = el("p","tkgot",`방금 만든 <b>${esc(r.n)}</b> 파일을 넣었습니다.`); say.setAttribute("role","status");
    if(feed(i, [new File([r.b], r.n, {type:r.b.type, lastModified:Date.now()})])){ const d = i.closest(".odrop"); if(d) d.before(say); } };
  if(document.readyState==="complete") setTimeout(go, 60); else addEventListener("load", ()=>setTimeout(go, 60));
})();

/* ---------- 4) 결과 보기 ---------- */
let pill = null, pt = 0, seen = new WeakSet();
const hidePill = ()=>{ if(pill){ pill.remove(); pill = null; } clearTimeout(pt); };
new MutationObserver(ms=>{
  for(const mu of ms) for(const n of mu.addedNodes){
    if(n.nodeType!==1) continue; const a = n.matches("a[download]") ? n : n.querySelector && n.querySelector("a[download]"); if(!a) continue;
    const it = a.closest(".hitem,li,.exitem") || a; if(seen.has(it)) continue; seen.add(it);
    requestAnimationFrame(()=>{ if(pill || !shown(a)) return; const y = a.getBoundingClientRect(); if(y.top < innerHeight-20) return;
      pill = el("button","tkpill","결과 보기 ↓"); pill.type = "button"; document.body.append(pill);
      pill.addEventListener("click", ()=>{ const s = a.closest(".tstep")||a; hidePill(); s.scrollIntoView({block:"start", behavior:"smooth"}); }); pt = setTimeout(hidePill, 7000); });
  }
}).observe(pane, {childList:true, subtree:true});
addEventListener("scroll", ()=>{ if(pill){ const a = [...pane.querySelectorAll("a[download]")].filter(shown).pop(); if(a && a.getBoundingClientRect().top < innerHeight-20) hidePill(); } }, {passive:true});

// 묶음 바로가기(.pdfset)가 한 줄로 밀리는 휴대폰에서 지금 도구가 보이게
document.querySelectorAll(".pdfset,.cvset").forEach(n=>{ const c = n.querySelector("[aria-current]"); if(c && n.scrollWidth>n.clientWidth) n.scrollLeft = c.offsetLeft-(n.clientWidth-c.offsetWidth)/2; });
})();
