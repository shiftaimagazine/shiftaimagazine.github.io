// SHIFT AI 무료 도구 — QR 코드 만들기(12/7~). 링크·글 / 와이파이 / 연락처(vCard).
// 그림은 /lib/qrcode/qrcode.js(qrcode-generator 2.0.4, MIT)로 칸을 받아 캔버스·SVG 로 직접 그린다. 글자는 UTF-8 로 넣는다(한글 주소·문장).
// 만든 그림을 /lib/jsqr/jsQR.js(jsQR 1.4.0, Apache-2.0)로 다시 읽어 넣은 내용과 바이트가 같으면 '읽힘'으로 보여 준다.
// 넣은 주소·비밀번호·연락처는 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("qcCanvas")) return;
const LIB = "/lib/qrcode/qrcode.js", JSQR = "/lib/jsqr/jsQR.js", MARGIN = 4;
const val = n=>document.querySelector(`input[name=${n}]:checked`).value;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("load")); document.head.appendChild(s); });
const enc = s=>new TextEncoder().encode(s);
let qr = null, payload = "", logo = null, ver = 0;

// ---------- 담을 내용 ----------
const wesc = s=>s.replace(/([\\;,:"])/g, "\\$1");          // 와이파이 QR 규칙: \ ; , : " 앞에 \
const vesc = s=>s.replace(/\\/g,"\\\\").replace(/\n/g,"\\n").replace(/([;,])/g, "\\$1");   // vCard 3.0
function build(){
  const k = val("qcKind");
  if(k==="text"){ const t = $("qcIn").value.trim(); urlHint(t); return t; }
  if(k==="wifi"){ const s = $("qcSsid").value, p = $("qcPass").value, sec = $("qcSec").value;
    if(!s) return "";
    return `WIFI:T:${sec};S:${wesc(s)};${sec==="nopass" ? "" : `P:${wesc(p)};`}${$("qcHidden").checked ? "H:true;" : ""};`; }
  const f = id=>$(id).value.trim(), name = f("qcName");
  if(!name && !f("qcTel") && !f("qcMail")) return "";
  return ["BEGIN:VCARD", "VERSION:3.0", `N:;${vesc(name)};;;`, `FN:${vesc(name)}`, f("qcOrg") && `ORG:${vesc(f("qcOrg"))}`, f("qcTitle") && `TITLE:${vesc(f("qcTitle"))}`,
          f("qcTel") && `TEL;TYPE=CELL:${f("qcTel").replace(/[^\d+]/g, "")}`, f("qcMail") && `EMAIL:${f("qcMail")}`, f("qcUrl") && `URL:${f("qcUrl")}`, "END:VCARD"].filter(Boolean).join("\r\n");
}
function urlHint(t){
  const h = $("qcUrlHint");
  if(/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t) && !/^https?:/i.test(t)) h.innerHTML = `주소 앞에 <b>https://</b>가 없으면 일부 휴대폰은 글자로만 보여 줍니다. <button type="button" class="ghost mini" id="qcAddHttps">https:// 붙이기</button>`;
  else if(/^https?:\/\//i.test(t)) h.textContent = "휴대폰 카메라로 비추면 이 주소가 열립니다.";
  else h.textContent = "";
}

// ---------- 그리기 ----------
// 찾기·정렬·타이밍 무늬는 둥근 점으로 바꾸지 않고 네모로 그린다(읽는 프로그램이 이 무늬로 자리를 잡음)
const ALIGN = [[],[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]];
const inFinder = (r, c, n)=>(r < 8 && c < 8) || (r < 8 && c >= n-8) || (r >= n-8 && c < 8);
function aligns(n){ const p = ALIGN[(n-17)/4] || [], out = []; for(const a of p) for(const b of p){ if(!inFinder(a, b, n)) out.push([a, b]); } return out; }
let AL = [], ALn = 0;
function structural(r, c, n){ if(inFinder(r, c, n) || r===6 || c===6) return true; if(ALn!==n){ AL = aligns(n); ALn = n; } return AL.some(([a, b])=>Math.abs(r-a)<=2 && Math.abs(c-b)<=2); }
function logoBox(n){ if(!logo) return null; const w = Math.round(n*0.22) | 1, x = Math.floor((n-w)/2); return {x, y:x, w}; }   // 모듈 단위, 가운데 약 22%
function drawQR(ctx, size, opt){
  const n = qr.getModuleCount(), cell = size/(n + MARGIN*2), off = MARGIN*cell, fg = $("qcFg").value, bg = $("qcBg").value, round = val("qcDot")==="round", lb = logoBox(n);
  ctx.clearRect(0, 0, size, size);
  if(!(opt && opt.clear && $("qcClear").checked)){ ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size); }
  ctx.fillStyle = fg;
  for(let r=0;r<n;r++) for(let c=0;c<n;c++){
    if(!qr.isDark(r, c)) continue;
    if(lb && r >= lb.y-1 && r < lb.y+lb.w+1 && c >= lb.x-1 && c < lb.x+lb.w+1) continue;   // 로고 자리(+1칸 테두리)는 비운다 — 오류 복원(가장 높음)으로 읽힌다
    const x = off + c*cell, y = off + r*cell;
    if(round && !structural(r, c, n)){ ctx.beginPath(); ctx.arc(x+cell/2, y+cell/2, cell*0.5, 0, Math.PI*2); ctx.fill(); }
    else ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cell+ (x%1)), Math.ceil(cell + (y%1)));
  }
  if(lb){ const x = off + (lb.x-1)*cell, w = (lb.w+2)*cell;
    ctx.fillStyle = bg; ctx.beginPath(); (ctx.roundRect ? ctx.roundRect(x, x, w, w, cell*1.2) : ctx.rect(x, x, w, w)); ctx.fill();
    const k = Math.min(lb.w*cell/logo.width, lb.w*cell/logo.height), lw = logo.width*k, lh = logo.height*k;
    ctx.drawImage(logo, off + lb.x*cell + (lb.w*cell-lw)/2, off + lb.y*cell + (lb.w*cell-lh)/2, lw, lh); }
}
function svg(){
  const n = qr.getModuleCount(), S = n + MARGIN*2, fg = $("qcFg").value, bg = $("qcBg").value, round = val("qcDot")==="round", lb = logoBox(n);
  let d = "", dots = "";
  for(let r=0;r<n;r++) for(let c=0;c<n;c++){
    if(!qr.isDark(r, c)) continue;
    if(lb && r >= lb.y-1 && r < lb.y+lb.w+1 && c >= lb.x-1 && c < lb.x+lb.w+1) continue;
    const x = c+MARGIN, y = r+MARGIN;
    if(round && !structural(r, c, n)) dots += `<circle cx="${x+0.5}" cy="${y+0.5}" r="0.5"/>`; else d += `M${x} ${y}h1v1h-1z`; }
  let lg = "";
  if(lb){ const x = lb.x-1+MARGIN, w = lb.w+2, c = document.createElement("canvas"), k = Math.min(1, 512/Math.max(logo.width, logo.height)); c.width = Math.round(logo.width*k); c.height = Math.round(logo.height*k); c.getContext("2d").drawImage(logo, 0, 0, c.width, c.height);
    const s = Math.min(lb.w/c.width, lb.w/c.height), lw = c.width*s, lh = c.height*s;
    lg = `<rect x="${x}" y="${x}" width="${w}" height="${w}" rx="1.2" fill="${bg}"/><image x="${lb.x+MARGIN+(lb.w-lw)/2}" y="${lb.y+MARGIN+(lb.w-lh)/2}" width="${lw}" height="${lh}" href="${c.toDataURL("image/png")}"/>`; }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S*10}" height="${S*10}" shape-rendering="crispEdges">`
    + ($("qcClear").checked ? "" : `<rect width="${S}" height="${S}" fill="${bg}"/>`) + `<g fill="${fg}"><path d="${d}"/>${dots ? `<g shape-rendering="auto">${dots}</g>` : ""}</g>${lg}</svg>\n`;
}
function lum(hex){ const v = [1,3,5].map(i=>parseInt(hex.substr(i,2),16)/255).map(c=>c<=0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4)); return 0.2126*v[0] + 0.7152*v[1] + 0.0722*v[2]; }
async function readBack(c, want){
  const b = enc(want), same = a=>{ if(!a || a.length !== b.length) return false; for(let i=0;i<a.length;i++) if(a[i] !== b[i]) return false; return true; };
  try{ if("BarcodeDetector" in window && (await window.BarcodeDetector.getSupportedFormats()).includes("qr_code")){
      const r = await new window.BarcodeDetector({formats:["qr_code"]}).detect(c); if(r.some(x=>x.rawValue===want)) return true; } }catch(_){}
  try{
    await script(JSQR, ()=>typeof window.jsQR==="function");
    for(const w of [720, 520, 360, 900]){
      const t = document.createElement("canvas"); t.width = w; t.height = w;
      const x = t.getContext("2d", {willReadFrequently:true}); x.fillStyle = "#fff"; x.fillRect(0, 0, w, w); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, w, w);
      const r = window.jsQR(x.getImageData(0, 0, w, w).data, w, w, {inversionAttempts:"attemptBoth"});
      if(r && same(r.binaryData)) return true; }
    return false;
  }catch(e){ console.warn(e); return null; }
}
let busy = 0;
async function render(){
  const my = ++busy, text = build(), cv = $("qcCanvas"), read = $("qcRead");
  ["qcPng","qcSvg","qcCopy"].forEach(id=>$(id).disabled = !text);
  if(!text){ qr = null; payload = ""; cv.width = cv.height = 0; read.className = "qcread"; read.textContent = "내용을 넣으면 QR이 여기에 나옵니다."; $("qcInfo").textContent = ""; return; }
  await script(LIB, ()=>typeof window.qrcode==="function");
  window.qrcode.stringToBytes = s=>Array.from(enc(s));
  const ec = logo ? "H" : val("qcEc");
  try{ const q = window.qrcode(0, ec); q.addData(text, "Byte"); q.make(); qr = q; }
  catch(e){ qr = null; ["qcPng","qcSvg","qcCopy"].forEach(id=>$(id).disabled = true); read.className = "qcread no"; read.textContent = "내용이 너무 깁니다. 글을 줄이거나 '망가져도 읽히는 정도'를 낮추세요."; cv.width = cv.height = 0; return; }
  payload = text;
  const n = qr.getModuleCount(), css = Math.min(($("qcStage").clientWidth||300) - 16, 340), dpr = Math.min(2, window.devicePixelRatio||1), px = Math.round(css*dpr);
  cv.width = px; cv.height = px; cv.style.width = css+"px"; cv.style.height = css+"px";
  drawQR(cv.getContext("2d"), px);
  const bytes = enc(text).length, fgL = lum($("qcFg").value), bgL = lum($("qcBg").value), cr = (Math.max(fgL,bgL)+0.05)/(Math.min(fgL,bgL)+0.05);
  $("qcInfo").textContent = `담은 내용 ${bytes}바이트 · 가로세로 ${n}칸 · 망가져도 읽히는 정도 ${({L:"낮음",M:"보통",Q:"높음",H:"가장 높음"})[ec]}` + (logo ? "(로고 때문에 자동)" : "")
    + (fgL > bgL ? " · ⚠ QR 색이 바탕보다 밝으면 못 읽는 카메라가 많습니다" : cr < 3 ? " · ⚠ 색 차이가 작아 어두운 곳에서 안 읽힐 수 있습니다" : "");
  read.className = "qcread"; read.textContent = "이 브라우저에서 다시 읽어 보는 중…";
  const off = document.createElement("canvas"); off.width = off.height = 720; drawQR(off.getContext("2d"), 720);
  const ok = await readBack(off, text); if(my !== busy) return;
  read.className = "qcread " + (ok ? "ok" : ok===false ? "no" : "");
  read.textContent = ok ? "✓ 읽힘 — 다시 읽어 보니 넣은 내용과 똑같이 나옵니다." : ok===false ? "! 이 브라우저의 확인 도구로는 읽지 못했습니다. 휴대폰 카메라로 꼭 비춰 보고, 안 읽히면 로고를 빼거나 네모 점을 고르거나 색 차이를 키우세요." : "읽힘 확인 도구를 불러오지 못했습니다. 휴대폰 카메라로 직접 비춰 확인하세요.";
}
let t0; const later = ()=>{ clearTimeout(t0); t0 = setTimeout(render, 180); };

// ---------- 저장 ----------
const save = (b, n)=>{ const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 4000); };
function pngCanvas(){ const want = +$("qcPx").value, n = qr.getModuleCount(), size = Math.round(want/(n+MARGIN*2))*(n+MARGIN*2) || want, c = document.createElement("canvas"); c.width = c.height = size; drawQR(c.getContext("2d"), size, {clear:true}); return c; }
const fname = ext=>{ const k = val("qcKind"); return `QR-${k==="wifi" ? "와이파이" : k==="card" ? "연락처" : "링크"}.${ext}`; };
$("qcPng").addEventListener("click", ()=>{ if(!qr) return; const c = pngCanvas(); c.toBlob(b=>{ save(b, fname("png")); toast(`PNG로 저장했습니다(${c.width}×${c.height}픽셀)`); }, "image/png"); });
$("qcSvg").addEventListener("click", ()=>{ if(!qr) return; save(new Blob([svg()], {type:"image/svg+xml"}), fname("svg")); toast("SVG로 저장했습니다"); });
$("qcCopy").addEventListener("click", ()=>{ if(!qr) return; const c = pngCanvas();
  c.toBlob(async b=>{ try{ await navigator.clipboard.write([new ClipboardItem({"image/png":b})]); toast("QR 그림을 복사했습니다. 한글·워드·카톡에 붙여 넣으세요"); }catch(e){ toast("이 브라우저는 그림 복사를 막고 있습니다. PNG로 저장해 쓰세요"); } }, "image/png"); });

// ---------- 이벤트 ----------
function kind(){ const k = val("qcKind"); $("qcText").hidden = k!=="text"; $("qcWifi").hidden = k!=="wifi"; $("qcCard").hidden = k!=="card"; render(); }
document.querySelectorAll("input[name=qcKind]").forEach(r=>r.addEventListener("change", kind));
document.querySelectorAll("#qcText input,#qcText textarea,#qcWifi input,#qcWifi select,#qcCard input").forEach(e=>e.addEventListener("input", later));
$("qcHidden").addEventListener("change", render); $("qcSec").addEventListener("change", render);
document.querySelectorAll("input[name=qcDot],input[name=qcEc]").forEach(r=>r.addEventListener("change", render));
["qcFg","qcBg"].forEach(id=>$(id).addEventListener("input", later)); $("qcClear").addEventListener("change", render);
$("qcUrlHint").addEventListener("click", e=>{ if(e.target.id==="qcAddHttps"){ $("qcIn").value = "https://" + $("qcIn").value.trim(); render(); } });
$("qcLogo").addEventListener("change", async e=>{ const f = e.target.files[0]; e.target.value = ""; if(!f) return;
  try{ logo = await createImageBitmap(f); $("qcLogoOff").hidden = false; $("qcEcHint").textContent = "로고를 넣어서 '가장 높음'으로 만듭니다. 로고 자리는 가운데 약 20%만 씁니다."; render(); }
  catch(_){ toast("그림을 열지 못했습니다. PNG·JPG로 해 보세요"); } });
$("qcLogoOff").addEventListener("click", ()=>{ logo = null; $("qcLogoOff").hidden = true; $("qcEcHint").textContent = "높을수록 일부가 가려지거나 더러워져도 읽히지만 점이 촘촘해집니다. 로고를 넣으면 '가장 높음'으로 바뀝니다."; render(); });
window.addEventListener("resize", later);
if(location.hash.startsWith("#bot")) window.__qc = {payload:()=>payload, read:()=>$("qcRead").textContent, png:()=>pngCanvas().toDataURL("image/png"), svg};
render();
})();
