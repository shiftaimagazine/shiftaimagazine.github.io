// SHIFT AI 무료 도구 — 이미지 크기 조절·자르기·회전. 캔버스만 쓴다(라이브러리 없음, ZIP 만 /lib/jszip/ MIT).
// 사진마다 방향 행렬 M(돌리기·뒤집기를 누른 차례대로 곱함)과 자르기 상자(돌린 뒤 사진 기준 0~1 비율)를 따로 가진다.
// 저장: 원래 해상도로 자른 부분을 먼저 그리고, 많이 줄일 때는 반씩 줄여 가며 마지막 크기로 맞춘다. 사진 정보(EXIF)는 새 파일에 남지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("ieDrop")) return;
const ZIP = "/lib/jszip/jszip.min.js", MAX = 30, LIM = 16000;
let items = [], cur = 0, busy = false, outs = [];
// item: {name, type, bmp, M:[a,b,c,d], crop:{x,y,w,h}|null, ar(자르기 비율, 0=자유)}
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다")); document.head.appendChild(s); });
const ID = [1,0,0,1], ROT_R = [0,1,-1,0], ROT_L = [0,-1,1,0], FLIP_H = [-1,0,0,1], FLIP_V = [1,0,0,-1];
const mul = (T, M)=>[T[0]*M[0] + T[2]*M[1], T[1]*M[0] + T[3]*M[1], T[0]*M[2] + T[2]*M[3], T[1]*M[2] + T[3]*M[3]];   // 먼저 M, 다음 T
const dims = it=>it.M[0]===0 ? [it.bmp.height, it.bmp.width] : [it.bmp.width, it.bmp.height];   // 돌린 뒤 가로·세로

// ---------- 사진 넣기 ----------
async function add(fs){
  const ok = fs.filter(f=>/^image\/(jpeg|png|webp|gif|bmp|avif)$/.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name||""));
  if(!ok.length){ toast(fs.some(f=>/\.hei[cf]$/i.test(f.name||"")) ? "아이폰 HEIC는 먼저 HEIC → JPG로 바꿔 주세요" : "JPG·PNG·WebP·GIF·BMP·AVIF 사진만 넣을 수 있습니다"); return; }
  const room = MAX - items.length; if(room<=0){ toast(`한 번에 ${MAX}장까지입니다`); return; }
  if(ok.length>room) toast(`한 번에 ${MAX}장까지입니다. 앞의 ${room}장만 넣었습니다`);
  $("ieStatus").textContent = "사진 여는 중…";
  const first = items.length;
  for(const f of ok.slice(0, room)){
    try{
      const bmp = await createImageBitmap(f, {imageOrientation:"from-image"});
      const t = /png/i.test(f.type) || /\.png$/i.test(f.name) ? "image/png" : /webp/i.test(f.type) || /\.webp$/i.test(f.name) ? "image/webp" : /jpe?g/i.test(f.type) || /\.jpe?g$/i.test(f.name) ? "image/jpeg" : "image/png";
      items.push({name: (f.name || "캡처").replace(/\.[^.]+$/,""), type: t, bmp, M: ID.slice(), crop: null, ar: 0});   // 새 사진은 돌리지 않은 채로
      const it = items[items.length-1]; setAspect(it, aspectVal(it));
    }catch(_){ toast(`${f.name}: 사진을 열지 못했습니다`); }
  }
  if(items.length>first) cur = first;
  $("ieStatus").textContent = items.length ? `사진 ${items.length}장` : "";
  clearOut(); refresh();
}
// ---------- 자르기 비율 ----------
function aspectVal(it){
  if($("ieMode").value==="exact"){ const w = +$("ieW").value, h = +$("ieH").value; return w>0 && h>0 ? w/h : 0; }
  const v = $("ieAspect").value; if(v==="orig"){ const [w,h] = dims(it); return w/h; } return +v || 0;
}
function setAspect(it, ar){   // 가장 큰 가운데 상자. 자유(0)면 자르지 않음
  it.ar = ar;
  if(!ar){ it.crop = null; return; }
  const [W, H] = dims(it); let w = W, h = W/ar; if(h > H){ h = H; w = H*ar; }
  it.crop = {x:(W-w)/2/W, y:(H-h)/2/H, w:w/W, h:h/H};
}
const cropPx = it=>{ const [W,H] = dims(it), c = it.crop || {x:0,y:0,w:1,h:1}; return {x:c.x*W, y:c.y*H, w:Math.max(1, c.w*W), h:Math.max(1, c.h*H)}; };
function outSize(it){
  const c = cropPx(it), m = $("ieMode").value; let w = c.w, h = c.h;
  if(m==="pct"){ const p = Math.max(1, +$("iePct").value || 100)/100; w *= p; h *= p; }
  else if(m==="w"){ const W = +$("ieW").value || w; h = h*W/w; w = W; }
  else if(m==="h"){ const H = +$("ieH").value || h; w = w*H/h; h = H; }
  else if(m==="long"){ const L = +$("ieW").value || Math.max(w,h); const k = L/Math.max(w,h); w *= k; h *= k; }
  else if(m==="exact"){ w = +$("ieW").value || w; h = +$("ieH").value || h; }
  return [Math.max(1, Math.min(LIM, Math.round(w))), Math.max(1, Math.min(LIM, Math.round(h)))];
}
// ---------- 그리기 ----------
function drawOriented(x, it, s, ox=0, oy=0){   // 돌린 사진을 배율 s 로, 돌린 뒤 좌표의 (ox, oy)가 캔버스 0,0 에 오게
  const [W, H] = dims(it), M = it.M, bw = it.bmp.width, bh = it.bmp.height;
  x.setTransform(M[0]*s, M[1]*s, M[2]*s, M[3]*s, (W/2 - ox)*s, (H/2 - oy)*s);
  x.drawImage(it.bmp, -bw/2, -bh/2);
  x.setTransform(1,0,0,1,0,0);
}
let stageK = 1;
function refresh(){
  const has = items.length>0;
  $("ieEdit").hidden = !has; $("ieSizeBox").hidden = !has; $("ieSave").hidden = !has;
  $("ieGo").disabled = busy || !has;
  $("ieGo").textContent = items.length>1 ? `사진 ${items.length}장 바꿔 ZIP으로 받기` : "바꾼 사진 받기";
  if(!has){ $("ieThumbs").innerHTML = ""; return; }
  cur = Math.min(cur, items.length-1);
  // 고르는 줄
  $("ieThumbs").innerHTML = items.length>1 ? items.map((it,i)=>`<button type="button" role="option" aria-selected="${i===cur}" data-i="${i}" class="${i===cur?"on":""}" title="${esc(it.name)}"><canvas></canvas><span>${i+1}</span><b data-rm="${i}" aria-label="${esc(it.name)} 빼기">✕</b></button>`).join("") : "";
  $("ieThumbs").querySelectorAll("button").forEach(b=>{ const it = items[+b.dataset.i], [W,H] = dims(it), s = 64/Math.max(W,H), cv = b.querySelector("canvas"); cv.width = Math.max(1,Math.round(W*s)); cv.height = Math.max(1,Math.round(H*s)); drawOriented(cv.getContext("2d"), it, s); });
  // 큰 화면
  const it = items[cur], [W, H] = dims(it), stage = $("ieStage"), maxW = Math.min(stage.clientWidth || 640, 760), maxH = Math.max(260, Math.min(window.innerHeight*0.6, 620));
  stageK = Math.min(maxW/W, maxH/H, 1);
  const cv = $("ieCanvas"), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.max(1, Math.round(W*stageK*dpr)); cv.height = Math.max(1, Math.round(H*stageK*dpr));
  cv.style.width = Math.round(W*stageK) + "px"; cv.style.height = Math.round(H*stageK) + "px";
  const x = cv.getContext("2d"); x.imageSmoothingQuality = "high"; drawOriented(x, it, stageK*dpr);
  placeCrop(); info();
  $("ieAspect").disabled = $("ieMode").value==="exact";
}
function placeCrop(){
  const it = items[cur]; if(!it) return; const c = it.crop || {x:0,y:0,w:1,h:1}, cv = $("ieCanvas"), b = $("ieCrop");
  Object.assign(b.style, {left: cv.offsetLeft + c.x*cv.offsetWidth + "px", top: cv.offsetTop + c.y*cv.offsetHeight + "px", width: c.w*cv.offsetWidth + "px", height: c.h*cv.offsetHeight + "px"});
  b.classList.toggle("full", !it.crop);
}
function info(){
  const it = items[cur]; if(!it) return; const [W,H] = dims(it), c = cropPx(it), [ow, oh] = outSize(it);
  $("ieInfo").textContent = `${items.length>1 ? `${cur+1}번째 사진 · ` : ""}원래 ${it.bmp.width}×${it.bmp.height}` + (it.M.join()!==ID.join() ? ` → 돌린 뒤 ${W}×${H}` : "")
    + (it.crop ? ` → 자른 부분 ${Math.round(c.w)}×${Math.round(c.h)}` : "") + ` → 저장 ${ow}×${oh}` + (ow > c.w*1.01 ? " (원래보다 커서 흐려질 수 있음)" : "");
  const f = $("ieFmt").value; $("ieQL").hidden = f==="image/png" || (f==="same" && items.every(i=>i.type==="image/png"));
}
// ---------- 자르기 상자 끌기 ----------
let drag = null;
$("ieCrop").addEventListener("pointerdown", e=>{
  const it = items[cur]; if(!it) return; e.preventDefault();
  if(!it.crop) it.crop = {x:0, y:0, w:1, h:1};
  $("ieCrop").setPointerCapture(e.pointerId);
  drag = {h: e.target.dataset.h || "move", sx: e.clientX, sy: e.clientY, c: {...it.crop}, W: $("ieCanvas").offsetWidth, H: $("ieCanvas").offsetHeight};
});
$("ieCrop").addEventListener("pointermove", e=>{
  if(!drag) return; e.preventDefault();
  const it = items[cur], d = drag, dx = (e.clientX - d.sx)/d.W, dy = (e.clientY - d.sy)/d.H, [PW, PH] = dims(it), min = 16/Math.min(d.W, d.H);
  let {x, y, w, h} = d.c;
  if(d.h==="move"){ x = Math.min(Math.max(0, x+dx), 1-w); y = Math.min(Math.max(0, y+dy), 1-h); }
  else {
    let L = x, T = y, R = x+w, B = y+h;
    if(d.h.includes("w")) L = Math.min(Math.max(0, L+dx), R-min);
    if(d.h.includes("e")) R = Math.max(Math.min(1, R+dx), L+min);
    if(d.h.includes("n")) T = Math.min(Math.max(0, T+dy), B-min);
    if(d.h.includes("s")) B = Math.max(Math.min(1, B+dy), T+min);
    if(it.ar){   // 비율 지키기: 끄는 쪽 변을 기준으로 다른 변을 맞추고, 사진 밖으로 나가면 줄인다
      const k = it.ar * PH / PW;   // 비율 단위로 w = k·h
      let nw = R-L, nh = B-T;
      if(d.h==="n" || d.h==="s") nw = nh*k; else nh = nw/k;
      const ax = d.h.includes("w") ? R : d.h.includes("e") ? L : (L+R)/2, ay = d.h.includes("n") ? B : d.h.includes("s") ? T : (T+B)/2;
      const maxW = d.h.includes("w") ? ax : d.h.includes("e") ? 1-ax : 2*Math.min(ax, 1-ax), maxH = d.h.includes("n") ? ay : d.h.includes("s") ? 1-ay : 2*Math.min(ay, 1-ay);
      const sc = Math.min(1, maxW/nw, maxH/nh); nw *= sc; nh *= sc;
      L = d.h.includes("w") ? ax - nw : d.h.includes("e") ? ax : ax - nw/2; T = d.h.includes("n") ? ay - nh : d.h.includes("s") ? ay : ay - nh/2;
      R = L + nw; B = T + nh;
    }
    x = L; y = T; w = R-L; h = B-T;
  }
  it.crop = {x, y, w, h}; placeCrop(); info();
});
const endDrag = ()=>{ if(!drag) return; drag = null; const it = items[cur]; if(it && it.crop && it.crop.w>0.999 && it.crop.h>0.999 && !it.ar) it.crop = null; clearOut(); placeCrop(); info(); };
$("ieCrop").addEventListener("pointerup", endDrag); $("ieCrop").addEventListener("pointercancel", endDrag);
$("ieCrop").addEventListener("keydown", e=>{
  const it = items[cur]; if(!it || !it.crop) return; const st = e.shiftKey ? 0.05 : 0.01, mv = {ArrowLeft:[-st,0], ArrowRight:[st,0], ArrowUp:[0,-st], ArrowDown:[0,st]}[e.key];
  if(!mv) return; e.preventDefault(); const c = it.crop; c.x = Math.min(Math.max(0, c.x+mv[0]), 1-c.w); c.y = Math.min(Math.max(0, c.y+mv[1]), 1-c.h); clearOut(); placeCrop(); info();
});
// ---------- 돌리기·뒤집기·비율 ----------
const targets = ()=>$("ieAll").checked ? items : [items[cur]];
function turn(T){ targets().forEach(it=>{ it.M = mul(T, it.M); setAspect(it, it.ar && $("ieAspect").value!=="orig" ? it.ar : aspectVal(it)); }); clearOut(); refresh(); }
$("ieRotR").addEventListener("click", ()=>turn(ROT_R)); $("ieRotL").addEventListener("click", ()=>turn(ROT_L));
$("ieFlipH").addEventListener("click", ()=>turn(FLIP_H)); $("ieFlipV").addEventListener("click", ()=>turn(FLIP_V));
$("ieAspect").addEventListener("change", ()=>{ targets().forEach(it=>setAspect(it, aspectVal(it))); clearOut(); refresh(); });
$("ieNoCrop").addEventListener("click", ()=>{ $("ieAspect").value = "0"; if($("ieMode").value==="exact"){ $("ieMode").value = "keep"; modeUI(); } targets().forEach(it=>setAspect(it, 0)); clearOut(); refresh(); });
$("ieReset").addEventListener("click", ()=>{ const it = items[cur]; if(!it) return; it.M = ID.slice(); setAspect(it, aspectVal(it)); clearOut(); refresh(); });
$("ieThumbs").addEventListener("click", e=>{
  const rm = e.target.closest("[data-rm]"); if(rm){ e.stopPropagation(); items.splice(+rm.dataset.rm, 1); $("ieStatus").textContent = items.length ? `사진 ${items.length}장` : ""; clearOut(); refresh(); return; }
  const b = e.target.closest("button[data-i]"); if(b){ cur = +b.dataset.i; refresh(); }
});
// ---------- 크기·형식 ----------
function modeUI(){
  const m = $("ieMode").value;
  $("iePctL").hidden = m!=="pct"; $("ieWL").hidden = !["w","long","exact"].includes(m); $("ieHL").hidden = !["h","exact"].includes(m);
  $("ieWL").firstChild.textContent = m==="long" ? "긴 변 " : "가로 ";
  if(m==="exact") items.forEach(it=>setAspect(it, aspectVal(it)));
  else if($("ieAspect").disabled) items.forEach(it=>setAspect(it, aspectVal(it)));
  clearOut(); refresh();
}
$("ieMode").addEventListener("change", modeUI);
["ieW","ieH"].forEach(id=>$(id).addEventListener("input", ()=>{ if($("ieMode").value==="exact") items.forEach(it=>setAspect(it, aspectVal(it))); clearOut(); refresh(); }));
$("iePct").addEventListener("input", ()=>{ clearOut(); info(); });
$("ieFmt").addEventListener("change", ()=>{ clearOut(); info(); });
$("ieQ").addEventListener("input", ()=>{ $("ieQv").textContent = $("ieQ").value; clearOut(); });
// ---------- 저장 ----------
async function render(it){
  const c = cropPx(it), [ow, oh] = outSize(it);
  let cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(c.w)); cv.height = Math.max(1, Math.round(c.h));
  let x = cv.getContext("2d"); x.imageSmoothingQuality = "high"; drawOriented(x, it, 1, c.x, c.y);
  while(cv.width/2 >= ow && cv.height/2 >= oh){   // 많이 줄일 때는 반씩
    const n = document.createElement("canvas"); n.width = Math.max(ow, Math.round(cv.width/2)); n.height = Math.max(oh, Math.round(cv.height/2));
    const nx = n.getContext("2d"); nx.imageSmoothingQuality = "high"; nx.drawImage(cv, 0, 0, n.width, n.height); cv.width = cv.height = 0; cv = n;
  }
  const fmt = $("ieFmt").value==="same" ? it.type : $("ieFmt").value, o = document.createElement("canvas"); o.width = ow; o.height = oh;
  const ox = o.getContext("2d"); ox.imageSmoothingQuality = "high";
  if(fmt==="image/jpeg"){ ox.fillStyle = "#fff"; ox.fillRect(0, 0, ow, oh); }
  ox.drawImage(cv, 0, 0, ow, oh); cv.width = cv.height = 0;
  const blob = await new Promise(r=>o.toBlob(r, fmt, +$("ieQ").value/100)); o.width = o.height = 0;
  if(!blob) throw new Error(`${it.name}: 사진이 너무 커서 만들지 못했습니다. 크기를 줄여 주세요.`);
  const ext = blob.type==="image/png" ? "png" : blob.type==="image/webp" ? "webp" : "jpg";
  const nm = (it.name + ($("ieSuffix").value || "")).replace(/[\\/:*?"<>|]/g, "_") + "." + ext;
  return {name: nm, blob, url: URL.createObjectURL(blob), w: ow, h: oh};
}
function clearOut(){ outs.forEach(o=>URL.revokeObjectURL(o.url)); outs = []; $("ieOut").innerHTML = ""; $("ieHint").textContent = ""; }
async function go(){
  if(busy || !items.length) return; busy = true; refresh(); clearOut(); $("ieBar").hidden = false; $("ieHint").textContent = "만드는 중…";
  try{
    const names = new Map();
    for(let i=0;i<items.length;i++){
      const r = await render(items[i]);
      const k = names.get(r.name) || 0; names.set(r.name, k+1); if(k) r.name = r.name.replace(/(\.[^.]+)$/, `-${k+1}$1`);   // 같은 이름 겹침 방지
      outs.push(r); $("ieBar").firstElementChild.style.width = Math.round((i+1)/items.length*100) + "%";
    }
    $("ieOut").innerHTML = outs.map(r=>`<div class="hitem"><img class="hthumb" src="${r.url}" alt=""><div><b>${esc(r.name)}</b><span>${r.w}×${r.h} · ${kb(r.blob.size)}</span></div><a class="ghost" href="${r.url}" download="${esc(r.name)}">내려받기</a></div>`).join("");
    const dl = (b, n)=>{ const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 8000); };
    if(outs.length===1){ dl(outs[0].blob, outs[0].name); $("ieHint").textContent = "바꾼 사진을 내려받았습니다. 내려받기가 시작되지 않으면 위 버튼을 누르세요."; }
    else { await script(ZIP, ()=>!!window.JSZip); const z = new JSZip(); const used = {}; outs.forEach(r=>{ let n = r.name, k = 2; while(used[n]) n = r.name.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, r.blob); }); dl(await z.generateAsync({type:"blob"}), "편집한-사진.zip");
      $("ieHint").textContent = `사진 ${outs.length}장을 ZIP으로 내려받았습니다. 하나씩 받으려면 위 목록을 쓰세요.`; }
  }catch(e){ $("ieHint").textContent = e.message || "만들지 못했습니다."; }
  busy = false; $("ieBar").hidden = true; $("ieBar").firstElementChild.style.width = "0"; const m = $("ieHint").textContent; refresh(); $("ieHint").textContent = m;
}
// ---------- 이벤트 ----------
const drop = $("ieDrop");
$("ieFile").addEventListener("change", e=>{ const fs = [...e.target.files]; e.target.value = ""; if(fs.length) add(fs); });
drop.addEventListener("keydown", e=>{ if(e.target===drop && (e.key==="Enter"||e.key===" ")){ e.preventDefault(); $("ieFile").click(); } });
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>{ const fs = [...(e.dataTransfer.files||[])]; if(fs.length) add(fs); });
document.addEventListener("paste", e=>{ if(/^(INPUT|TEXTAREA)$/.test((e.target||{}).tagName||"")) return; const fs = [...(e.clipboardData && e.clipboardData.files || [])].filter(f=>/^image\//.test(f.type)); if(fs.length){ e.preventDefault(); add(fs); } });
let rzT; window.addEventListener("resize", ()=>{ clearTimeout(rzT); rzT = setTimeout(()=>{ if(items.length) refresh(); }, 150); });
$("ieGo").addEventListener("click", go);
modeUI();
})();
