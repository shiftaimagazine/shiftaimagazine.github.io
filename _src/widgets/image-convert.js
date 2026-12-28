// SHIFT AI 무료 도구 — 이미지 확장자 변환(PNG·JPG·WebP·GIF·BMP·AVIF·SVG·ICO → JPG·PNG·WebP·ICO).
// 브라우저가 그림을 열고(createImageBitmap · <img>) 캔버스에 다시 그려 원하는 형식으로 저장한다. 라이브러리·서버 없음(ZIP 만 /lib/jszip/, MIT).
// ICO 는 PNG 를 품은 아이콘 파일을 직접 쓴다(16·32·48·256픽셀 네 장). 사진 정보(EXIF·위치)는 새 파일에 남지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("icDrop")) return;
const ZIP = "/lib/jszip/jszip.min.js", MAX = 50;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const load = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다")); document.head.appendChild(s); });
const fmt = ()=>document.querySelector("input[name=icType]:checked").value;   // jpg | png | webp | ico
const MIME = {jpg:"image/jpeg", png:"image/png", webp:"image/webp"};
const EXT = /\.(png|jpe?g|jfif|webp|gif|bmp|avif|svg|ico|tiff?)$/i;
const isSvg = f=>/svg/i.test(f.type||"") || /\.svg$/i.test(f.name||"");
const isHeic = f=>/\.(heic|heif)$/i.test(f.name||"") || /hei[cf]/i.test(f.type||"");
const items = [];   // {file, name, size, svg, w, h, blob, url, out, err, note}
let gen = 0, busy = false;

// ---------- 그림 열기 ----------
function viaImg(file){
  return new Promise((ok, no)=>{
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = ()=>{ ok({src: im, w: im.naturalWidth, h: im.naturalHeight, done: ()=>URL.revokeObjectURL(u)}); };
    im.onerror = ()=>{ URL.revokeObjectURL(u); no(new Error("open")); };
    im.src = u;
  });
}
async function svgSize(file){
  const t = await file.text(), d = new DOMParser().parseFromString(t, "image/svg+xml"), s = d.documentElement;
  const n = v=>{ const m = String(v||"").match(/^\s*([\d.]+)\s*(px)?\s*$/); return m ? +m[1] : 0; };
  let w = n(s.getAttribute("width")), h = n(s.getAttribute("height"));
  const vb = (s.getAttribute("viewBox")||"").trim().split(/[\s,]+/).map(Number);
  if((!w || !h) && vb.length===4 && vb[2]>0 && vb[3]>0){ if(!w && !h){ w = vb[2]; h = vb[3]; } else if(!w) w = h*vb[2]/vb[3]; else h = w*vb[3]/vb[2]; }
  if(!w || !h){ w = 512; h = 512; }
  // 크기가 안 적힌 SVG 는 <img> 가 그리지 못하는 브라우저가 있어 크기를 적은 사본으로 연다
  s.setAttribute("width", w); s.setAttribute("height", h);
  return {w, h, blob: new Blob([new XMLSerializer().serializeToString(d)], {type:"image/svg+xml"})};
}
async function open(it){
  if(it.svg){
    const sz = await svgSize(it.file), k = +$("icSvg").value;
    const r = await viaImg(sz.blob);
    return {src: r.src, w: Math.max(1, Math.round(sz.w*k)), h: Math.max(1, Math.round(sz.h*k)), done: r.done};
  }
  if(window.createImageBitmap){
    try{ const b = await createImageBitmap(it.file, {imageOrientation:"from-image"}); return {src:b, w:b.width, h:b.height, done:()=>b.close && b.close()}; }catch(_){ }
  }
  return viaImg(it.file);
}

// ---------- 저장 ----------
const toBlob = (cv, type, q)=>new Promise(ok=>cv.toBlob(ok, type, q));
function canvas(w, h){ const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
async function ico(img){
  // 긴 변에 맞춰 정사각형 가운데에 놓은 PNG 네 장을 ICO 하나에
  const sizes = [16, 32, 48, 256], pngs = [];
  for(const s of sizes){
    const c = canvas(s, s), x = c.getContext("2d"), k = Math.min(s/img.w, s/img.h), w = Math.max(1, Math.round(img.w*k)), h = Math.max(1, Math.round(img.h*k));
    x.imageSmoothingQuality = "high"; x.drawImage(img.src, Math.round((s-w)/2), Math.round((s-h)/2), w, h);
    pngs.push(new Uint8Array(await (await toBlob(c, "image/png")).arrayBuffer()));
  }
  const head = 6 + 16*sizes.length, total = head + pngs.reduce((a,p)=>a+p.length, 0), o = new Uint8Array(total), v = new DataView(o.buffer);
  v.setUint16(0, 0, true); v.setUint16(2, 1, true); v.setUint16(4, sizes.length, true);
  let off = head;
  sizes.forEach((s,i)=>{ const e = 6 + 16*i;
    o[e] = s>=256 ? 0 : s; o[e+1] = s>=256 ? 0 : s; o[e+2] = 0; o[e+3] = 0;
    v.setUint16(e+4, 1, true); v.setUint16(e+6, 32, true); v.setUint32(e+8, pngs[i].length, true); v.setUint32(e+12, off, true);
    o.set(pngs[i], off); off += pngs[i].length; });
  return new Blob([o], {type:"image/x-icon"});
}
async function convert(it, my){
  const t = fmt(), q = +$("icQ").value/100;
  let img;
  try{ img = await open(it); }
  catch(_){ it.err = it.svg ? "SVG를 그리지 못했습니다. 바깥 글꼴·그림을 불러오는 SVG는 열리지 않을 수 있습니다." : "이 브라우저가 열지 못하는 그림입니다. 손상된 파일인지, TIFF처럼 브라우저가 못 여는 형식인지 확인하세요."; return; }
  try{
    if(my!==gen) return;
    it.w = img.w; it.h = img.h;
    let blob;
    if(t==="ico") blob = await ico(img);
    else{
      const c = canvas(img.w, img.h), x = c.getContext("2d");
      if(t==="jpg"){ x.fillStyle = $("icBg").value; x.fillRect(0, 0, img.w, img.h); }   // JPG 는 투명을 못 담아 바탕색을 깐다
      x.drawImage(img.src, 0, 0, img.w, img.h);
      blob = await toBlob(c, MIME[t], t==="png" ? undefined : q);
      if(!blob) throw new Error("big");
      if(blob.type !== MIME[t]){ it.err = t==="webp" ? "이 브라우저는 WebP로 저장하지 못합니다. 크롬·엣지·파이어폭스에서 열어 주세요." : "이 형식으로 저장하지 못했습니다."; return; }
    }
    if(my!==gen) return;
    it.blob = blob; it.url = URL.createObjectURL(blob);
    it.out = (it.name.replace(/\.[^.]+$/, "") || "image") + "." + t;
    it.note = (/\.gif$/i.test(it.name) || (/\.webp$/i.test(it.name) && t!=="webp")) ?"움직이는 그림이면 첫 장면만 저장됩니다" : "";
  }catch(_){ it.err = "바꾸지 못했습니다. 그림이 너무 크면(약 1억 화소 넘게) 브라우저가 그리지 못합니다."; }
  finally{ img && img.done && img.done(); }
}
function reset(it){ if(it.url) URL.revokeObjectURL(it.url); it.blob = it.url = it.out = it.err = it.note = null; }
async function runAll(){
  const my = ++gen; busy = true; let n = 0;
  items.forEach(reset); draw();
  $("icBar").hidden = !items.length;
  for(const it of items){
    if(my!==gen) return;
    $("icStatus").textContent = `${n+1} / ${items.length}장 바꾸는 중…`;
    await convert(it, my); n++;
    $("icBar").firstElementChild.style.width = Math.round(n/items.length*100) + "%";
    draw();
  }
  if(my!==gen) return;
  busy = false; $("icBar").hidden = true;
  const ok = items.filter(x=>x.blob), a = items.reduce((s,x)=>s+(x.blob?x.size:0),0), b = ok.reduce((s,x)=>s+x.blob.size,0);
  $("icStatus").textContent = items.length && !ok.length ? "바꾸지 못했습니다. 목록에 적힌 이유를 확인하세요." : items.length ? `${ok.length}장을 ${fmt().toUpperCase()}로 바꿨습니다${ok.length ? ` · 원본 ${kb(a)} → ${kb(b)}` : ""}.${items.length>ok.length ? ` ${items.length-ok.length}장은 바꾸지 못했습니다.` : ""}` : "그림을 넣으면 바로 바꿉니다.";
  draw();
}
let rt; const rerun = ()=>{ clearTimeout(rt); rt = setTimeout(runAll, 120); };

function draw(){
  $("icList").innerHTML = items.map(it=> it.err
    ? `<div class="hitem bad"><div class="hthumb"></div><div><b>${esc(it.name)}</b><span>${esc(it.err)}</span></div></div>`
    : it.url ? `<div class="hitem">${/\.ico$/.test(it.out) ? '<div class="hthumb icico">ICO</div>' : `<img class="hthumb" src="${it.url}" alt="">`}<div><b>${esc(it.out)}</b><span>${it.w}×${it.h} · ${kb(it.blob.size)} · 원본 ${kb(it.size)}${it.note ? " · " + esc(it.note) : ""}</span></div><a class="ghost" href="${it.url}" download="${esc(it.out)}" data-ev="tool-done:/tools/image-convert/">내려받기</a></div>`
    : `<div class="hitem wait"><div class="hthumb"></div><div><b>${esc(it.name)}</b><span>바꾸는 중…</span></div></div>`).join("");
  const ok = items.filter(x=>x.blob).length;
  $("icZip").disabled = !ok || busy; $("icZip").hidden = items.length < 2;
  $("icZip").textContent = ok>1 ? `${ok}장 모두 ZIP으로 내려받기` : "모두 ZIP으로 내려받기";
  $("icClear").hidden = !items.length;
  $("icSvgRow").hidden = !items.some(x=>x.svg);
}
function add(list){
  let heic = 0, other = 0;
  for(const f of list){
    if(!f) continue;
    if(isHeic(f)){ heic++; continue; }
    if(!(/^image\//.test(f.type||"") || EXT.test(f.name||""))){ other++; continue; }
    if(items.length >= MAX){ toast(`한 번에 ${MAX}장까지 바꿀 수 있습니다`); break; }
    items.push({file:f, name: f.name || `그림 ${items.length+1}.png`, size: f.size, svg: isSvg(f)});
  }
  if(heic) $("icHeic").hidden = false;
  if(other) toast("그림 파일이 아닌 것은 뺐습니다");
  rerun();
}
$("icFile").addEventListener("change", e=>{ add(e.target.files); e.target.value = ""; });
const drop = $("icDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>add(e.dataTransfer.files));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("icFile").click(); } });
// 캡처 붙여 넣기(Ctrl+V)
document.addEventListener("paste", e=>{
  const fs = Array.from(e.clipboardData && e.clipboardData.files || []).filter(f=>/^image\//.test(f.type));
  if(!fs.length) return; e.preventDefault();
  add(fs.map((f,i)=>new File([f], `붙여넣은그림${items.length+i+1}.${(f.type.split("/")[1]||"png").replace("jpeg","jpg")}`, {type:f.type})));
});
const sync = ()=>{
  const t = fmt();
  $("icQWrap").hidden = !(t==="jpg" || t==="webp");
  $("icBgWrap").hidden = t!=="jpg";
  $("icQv").textContent = $("icQ").value;
  $("icTip").textContent = {jpg:"JPG는 어디서나 열리고 파일이 작습니다. 투명한 부분은 고른 바탕색으로 채웁니다.",
    png:"PNG는 화질 손실이 없고 투명 배경을 그대로 지킵니다. 사진은 파일이 몇 배 커질 수 있습니다.",
    webp:"WebP는 같은 화질에서 JPG보다 가볍고 투명 배경도 지킵니다. 홈페이지·블로그용으로 좋습니다.",
    ico:"ICO는 홈페이지 주소창 아이콘(파비콘)·윈도 아이콘 파일입니다. 16·32·48·256픽셀 네 장을 한 파일에 담습니다."}[t];
};
document.querySelectorAll("input[name=icType]").forEach(r=>r.addEventListener("change", ()=>{ sync(); rerun(); }));
$("icQ").addEventListener("input", ()=>{ $("icQv").textContent = $("icQ").value; });
$("icQ").addEventListener("change", rerun);
$("icBg").addEventListener("change", rerun);
$("icSvg").addEventListener("change", rerun);
$("icClear").addEventListener("click", ()=>{ gen++; busy = false; items.forEach(reset); items.length = 0; $("icBar").hidden = true; $("icHeic").hidden = true; $("icStatus").textContent = "그림을 넣으면 바로 바꿉니다."; draw(); });
$("icZip").addEventListener("click", async ()=>{
  const ok = items.filter(it=>it.blob); if(!ok.length) return;
  if(ok.length===1){ const a = document.createElement("a"); a.href = ok[0].url; a.download = ok[0].out; a.click(); return; }
  $("icZip").disabled = true; $("icStatus").textContent = "ZIP 파일을 만드는 중입니다…";
  try{
    await load(ZIP, ()=>typeof window.JSZip==="function");
    const z = new JSZip(), used = {};
    ok.forEach(it=>{ let n = it.out, k = 2; while(used[n]) n = it.out.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, it.blob); });
    const b = await z.generateAsync({type:"blob"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `바꾼그림-${fmt().toUpperCase()}.zip`; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
    $("icStatus").textContent = `${ok.length}장을 ZIP으로 내려받았습니다.`;
  }catch(_){ $("icStatus").textContent = "ZIP 파일을 만들지 못했습니다. 한 장씩 내려받아 주세요."; }
  finally{ draw(); }
});
// 견본: 투명 배경 PNG 한 장(바로 해 보기)
$("icSample").addEventListener("click", async ()=>{
  const c = canvas(640, 400), x = c.getContext("2d");
  x.fillStyle = "#A23B2C"; x.beginPath(); x.arc(200, 200, 140, 0, Math.PI*2); x.fill();
  x.fillStyle = "#1F2226"; x.fillRect(330, 90, 220, 220);
  x.fillStyle = "#fff"; x.font = "bold 56px sans-serif"; x.textAlign = "center"; x.fillText("PNG", 200, 220); x.fillText("→", 440, 220);
  const b = await toBlob(c, "image/png");
  add([new File([b], "투명배경-견본.png", {type:"image/png"})]);
});
if(location.hash.startsWith("#bot")) window.__ic = {items:()=>items.map(x=>({name:x.name, out:x.out, w:x.w, h:x.h, size:x.blob&&x.blob.size, type:x.blob&&x.blob.type, err:x.err})), busy:()=>busy, blob:i=>items[i].blob};
sync(); draw();
})();
