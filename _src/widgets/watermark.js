// SHIFT AI 무료 도구 — 워터마크 넣기(PDF·사진). 공용 /assets/pdf-kit.js(SHIFT_PK: pdf-lib + 프리텐다드 + PDF.js + JSZip).
// PDF 는 원래 쪽 위에 글자·그림을 얹고(투명도), '지우기 어렵게'를 켜면 쪽마다 150dpi 그림으로 굳힌다. 사진은 캔버스로 새겨 넣는다.
// 미리 보기와 결과는 같은 배치 계산(lay)과 같은 글꼴(프리텐다드 Bold)을 쓴다. 파일은 이 브라우저 안에서만 다룬다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("wmDrop")) return;
const KIT = "/assets/pdf-kit.js", MAXIMG = 30;
const kit = ()=>new Promise((ok,no)=>{ if(window.SHIFT_PK) return ok(window.SHIFT_PK); const s = document.createElement("script"); s.src = KIT; s.onload = ()=>ok(window.SHIFT_PK); s.onerror = ()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
let K = null, mode = null, pdf = null, imgs = [], logo = null, fam = "sans-serif", busy = false, prevT = null, outs = [];
// pdf: {name, bytes, js(PDF.js 문서), n}  imgs: [{name, type, bmp}]  logo: {bmp, bytes, png(bool)}
const kind = ()=>document.querySelector("input[name=wmKind]:checked").value;
const say = m=>{ $("wmStatus").innerHTML = m; };
const toast = m=>K ? K.toast(m) : null;
const today = ()=>{ const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,"0")}.${String(d.getDate()).padStart(2,"0")}`; };
const opt = ()=>({kind: kind(), text: $("wmText").value.trim().replace(/ⓒ/g,"©").replace(/ⓡ/gi,"®"), pos: $("wmPos").value, ang: $("wmPos").value==="center"||$("wmPos").value==="tile" ? +$("wmAngle").value : 0,
  color: $("wmColor").value, size: +$("wmSize").value/100, alpha: +$("wmAlpha").value/100});
const ready = o=>o.kind==="text" ? !!o.text : !!logo;

// 배치: W×H(화면 방향) 안에 w×h 상자를 어디에 몇 개 놓을지 → [[가운데 u, v], …]
function lay(W, H, w, h, o){
  const m = Math.min(W, H)*0.05, t = Math.abs(o.ang)*Math.PI/180, bw = w*Math.cos(t) + h*Math.sin(t), bh = w*Math.sin(t) + h*Math.cos(t);
  if(o.pos==="center") return [[W/2, H/2]];
  if(o.pos==="tile"){   // 글 방향으로 줄을 세우고, 줄 사이는 글자 높이의 3배쯤. 줄마다 반 칸씩 엇갈림 → 어느 각도든 고르게 덮는다
    const a = o.ang*Math.PI/180, d = [Math.cos(a), -Math.sin(a)], n = [Math.sin(a), Math.cos(a)];
    const sa = w*1.3 + Math.min(W, H)*0.03, sb = Math.max(h*3.2, Math.min(W, H)*0.12), R = Math.hypot(W, H)/2 + Math.max(w, h), out = [];
    const I = Math.ceil(R/sa) + 1, J = Math.ceil(R/sb) + 1, pad = Math.max(bw, bh)/2;
    for(let j=-J; j<=J; j++) for(let i=-I; i<=I; i++){
      const s = i*sa + (j & 1 ? sa/2 : 0), q = j*sb, u = W/2 + d[0]*s + n[0]*q, v = H/2 + d[1]*s + n[1]*q;
      if(u > -pad && u < W + pad && v > -pad && v < H + pad) out.push([u, v]);
    }
    return out;
  }
  return [[o.pos.endsWith("l") ? m + w/2 : W - m - w/2, o.pos.startsWith("t") ? m + h/2 : H - m - h/2]];
}
// 상자 크기: 글자는 너비를 정하고 글자 크기를 거꾸로 구한다. ref = 글자 크기 100 일 때 너비
function box(W, H, o, ref){
  const base = o.pos==="center" ? (o.ang ? Math.hypot(W, H) : W) : W;
  let w = base * o.size;
  if(o.pos==="center" && o.ang){ const t = Math.abs(o.ang)*Math.PI/180; w = Math.min(w, (W*0.96)/Math.max(0.2, Math.cos(t)), (H*0.96)/Math.max(0.2, Math.sin(t))); }
  if(o.kind==="text"){ const fs = 100*w/ref; return {w, h: fs, fs}; }
  return {w, h: w*logo.bmp.height/logo.bmp.width};
}
// 캔버스에 그리기(미리 보기·사진 결과). k = 화면 단위 → 캔버스 픽셀
function paint(x, W, H, k, o){
  x.save(); x.scale(k, k); x.globalAlpha = o.alpha;
  let ref = 0;
  if(o.kind==="text"){ x.font = `700 100px "${fam}", sans-serif`; ref = x.measureText(o.text).width || 1; }
  const b = box(W, H, o, ref);
  for(const [u, v] of lay(W, H, b.w, b.h, o)){
    x.save(); x.translate(u, v); x.rotate(-o.ang*Math.PI/180);
    if(o.kind==="text"){ x.font = `700 ${b.fs}px "${fam}", sans-serif`; x.fillStyle = o.color; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillText(o.text, 0, b.fs*0.38); }
    else x.drawImage(logo.bmp, -b.w/2, -b.h/2, b.w, b.h);
    x.restore();
  }
  x.restore();
}
// PDF 쪽 위에 얹기
async function stampPdf(doc, L, o){
  const font = o.kind==="text" ? await K.font(doc, "Bold") : null;
  // 글꼴에 없는 글자(이모지 등)는 PDF 에 빈 네모로 찍힌다. 미리 보기에는 보여서 모르고 넘어가던 것을 만들기 전에 알린다(12/29)
  const fk = font && font.embedder && font.embedder.font, miss = fk ? [...new Set(o.text)].filter(c=>!/\s/.test(c) && !fk.hasGlyphForCodePoint(c.codePointAt(0))) : [];
  if(miss.length) throw new Error(`PDF에 넣을 수 없는 글자가 있습니다(${miss.join(" ")}). 이 글자를 빼거나 '지우기 어렵게'를 켜 주세요.`);
  const img = o.kind==="logo" ? (logo.png ? await doc.embedPng(logo.bytes) : await doc.embedJpg(logo.bytes)) : null;
  const color = K.hex(o.color), n = doc.getPageCount();
  for(let i=0;i<n;i++){
    const pg = doc.getPage(i), F = K.frame(pg), ref = font ? font.widthOfTextAtSize(o.text, 100) : 0, b = box(F.W, F.H, o, ref);
    for(const [u, v] of lay(F.W, F.H, b.w, b.h, o)){
      if(font){ const p = K.place(F, u, v, b.w, b.h, o.ang, b.h*0.12); pg.drawText(o.text, {x:p.x, y:p.y, size:b.fs, font, color, opacity:o.alpha, rotate:L.degrees(p.rotate)}); }
      else { const p = K.place(F, u, v, b.w, b.h, o.ang, 0); pg.drawImage(img, {x:p.x, y:p.y, width:b.w, height:b.h, opacity:o.alpha, rotate:L.degrees(p.rotate)}); }
    }
    bar((i+1)/n);
  }
}
// 쪽을 그림으로 굳히기: PDF.js 로 150dpi 그림 → 워터마크를 캔버스에 → 새 PDF 한 쪽(보이는 크기 그대로)
async function flatPdf(L, o){
  const out = await L.PDFDocument.create(), S = 150/72;
  for(let i=1;i<=pdf.n;i++){
    const pg = await pdf.js.getPage(i), vp1 = pg.getViewport({scale:1}), vp = pg.getViewport({scale:S}), cv = document.createElement("canvas");
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
    await pg.render({canvasContext:x, viewport:vp}).promise;
    paint(x, vp1.width, vp1.height, cv.width/vp1.width, o);
    const jpg = await new Promise(r=>cv.toBlob(r, "image/jpeg", 0.86)), im = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
    out.addPage([vp1.width, vp1.height]).drawImage(im, {x:0, y:0, width:vp1.width, height:vp1.height});
    cv.width = cv.height = 0; bar(i/pdf.n);
  }
  return out;
}
const bar = r=>{ $("wmBar").hidden = r==null || r>=1; if(r!=null) $("wmBar").firstElementChild.style.width = Math.round(r*100) + "%"; };

// ---------- 파일 ----------
async function open(fs){
  K = K || await kit();
  const pdfs = fs.filter(K.isPdf), pics = fs.filter(f=>/^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
  if(/\.hei[cf]$/i.test((fs[0]||{}).name||"") && !pics.length){ say('아이폰 HEIC 사진은 먼저 <a href="/tools/heic-to-jpg/">HEIC → JPG</a>로 바꿔 주세요.'); return; }
  clearOut();
  if(pdfs.length){
    if(pdfs.length>1 || pics.length) toast("PDF는 한 번에 하나만 씁니다. 첫 PDF를 넣었습니다");
    const f = pdfs[0]; say("PDF 여는 중…");
    try{
      const b = new Uint8Array(await f.arrayBuffer());
      if(K.encrypted(b)) throw Object.assign(new Error(K.LOCKED), {locked:true});
      if(pdf && pdf.js) pdf.js.destroy();
      const js = await K.openJs(b);
      mode = "pdf"; pdf = {name: f.name.replace(/\.pdf$/i,""), bytes: b, js, n: js.numPages}; imgs = [];
      say(`${K.esc(f.name)} · ${js.numPages}쪽`);
    }catch(e){ mode = null; pdf = null; say(e.locked || /password/i.test(String(e && (e.name+e.message))) ? K.LOCKED : "PDF를 열지 못했습니다. 손상되었거나 PDF가 아닌 파일입니다."); }
  }else if(pics.length){
    if(pics.length>MAXIMG) toast(`사진은 한 번에 ${MAXIMG}장까지입니다. 앞의 ${MAXIMG}장만 넣었습니다`);
    say("사진 여는 중…"); const list = [];
    for(const f of pics.slice(0, MAXIMG)){
      try{ list.push({name: f.name.replace(/\.[^.]+$/,""), type: /png$/i.test(f.type) || /\.png$/i.test(f.name) ? "image/png" : /webp/i.test(f.type) || /\.webp$/i.test(f.name) ? "image/webp" : "image/jpeg", bmp: await createImageBitmap(f, {imageOrientation:"from-image"})}); }
      catch(_){ toast(`${f.name}: 사진을 열지 못했습니다`); }
    }
    if(pdf && pdf.js) pdf.js.destroy();
    mode = list.length ? "img" : null; imgs = list; pdf = null;
    say(list.length ? `사진 ${list.length}장` : "사진을 열지 못했습니다.");
  }else { toast("PDF나 JPG·PNG·WebP 사진만 넣을 수 있습니다"); return; }
  $("wmFlatRow").hidden = mode!=="pdf";
  preview();
}
async function openLogo(fs){
  const f = fs[0]; if(!f) return;
  if(!/^image\/(png|jpeg|webp)$/.test(f.type) && !/\.(png|jpe?g|webp)$/i.test(f.name)){ toast("로고는 PNG·JPG·WebP만 넣을 수 있습니다"); return; }
  try{
    const bmp = await createImageBitmap(f, {imageOrientation:"from-image"});
    let bytes = new Uint8Array(await f.arrayBuffer()), png = /png/i.test(f.type) || /\.png$/i.test(f.name);
    if(!png && !/jpe?g/i.test(f.type) && !/\.jpe?g$/i.test(f.name)){   // WebP 는 PDF 에 못 넣으므로 PNG 로 바꿔 둔다
      const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0);
      bytes = new Uint8Array(await (await new Promise(r=>c.toBlob(r, "image/png"))).arrayBuffer()); png = true;
    }
    logo = {bmp, bytes, png}; $("wmLogoT").textContent = `로고: ${f.name}`; preview();
  }catch(_){ toast("로고 그림을 열지 못했습니다"); }
}

// ---------- 미리 보기 ----------
function preview(){
  clearTimeout(prevT); clearOut();
  prevT = setTimeout(async ()=>{
    const box_ = $("wmPrev"), o = opt();
    $("wmGo").disabled = busy || !mode || !ready(o);
    $("wmGo").textContent = mode==="img" && imgs.length>1 ? `사진 ${imgs.length}장에 넣어 ZIP으로 받기` : "워터마크 넣어 받기";
    if(!mode){ box_.innerHTML = ""; return; }
    if(o.kind==="text") fam = await K.canvasFont("Bold");
    if(mode==="pdf"){
      const n = Math.min(2, pdf.n), js = pdf.js;
      box_.innerHTML = Array.from({length:n}, (_,i)=>`<figure><canvas data-p="${i+1}"></canvas><figcaption>${i+1}쪽</figcaption></figure>`).join("");
      for(const cv of box_.querySelectorAll("canvas")){
        const pg = await js.getPage(+cv.dataset.p); if(!pdf || js!==pdf.js) return;
        const vp1 = pg.getViewport({scale:1}), k = 480/vp1.width, vp = pg.getViewport({scale:k});
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); const x = cv.getContext("2d");
        await pg.render({canvasContext:x, viewport:vp}).promise;
        if(ready(o)) paint(x, vp1.width, vp1.height, k, o);
      }
    }else{
      const list = imgs.slice(0, 6);
      box_.innerHTML = list.map((im,i)=>`<figure><canvas data-i="${i}"></canvas><figcaption>${K.esc(im.name)}</figcaption></figure>`).join("") + (imgs.length>6 ? `<p class="hint">… 외 ${imgs.length-6}장</p>` : "");
      box_.querySelectorAll("canvas").forEach(cv=>{
        const im = imgs[+cv.dataset.i], k = Math.min(1, 480/im.bmp.width); cv.width = Math.round(im.bmp.width*k); cv.height = Math.round(im.bmp.height*k);
        const x = cv.getContext("2d"); x.drawImage(im.bmp, 0, 0, cv.width, cv.height);
        if(ready(o)) paint(x, im.bmp.width, im.bmp.height, k, o);
      });
    }
    $("wmHint").textContent = ready(o) ? "" : o.kind==="text" ? "워터마크로 넣을 글자를 적어 주세요." : "로고 그림을 넣어 주세요.";
  }, 120);
}
function clearOut(){ outs.forEach(o=>URL.revokeObjectURL(o.url)); outs = []; $("wmOut").innerHTML = ""; }

// ---------- 만들기 ----------
async function go(){
  const o = opt(); if(busy || !mode || !ready(o)) return;
  busy = true; $("wmGo").disabled = true; clearOut(); bar(0); $("wmHint").textContent = "만드는 중…";
  const sfx = ($("wmSuffix").value || "").replace(/[\\/:*?"<>|]/g, "_");
  try{
    if(o.kind==="text") fam = await K.canvasFont("Bold");
    if(mode==="pdf"){
      const L = await K.lib();
      const doc = $("wmFlat").checked ? await flatPdf(L, o) : await K.load(pdf.bytes);
      if(!$("wmFlat").checked) await stampPdf(doc, L, o);
      doc.setProducer("SHIFT AI 무료 도구");
      const out = await doc.save(), name = K.safeName(pdf.name + sfx, "문서-워터마크") + ".pdf";
      K.save(out, name);
      $("wmHint").textContent = `${pdf.n}쪽에 워터마크를 넣었습니다(${K.kb(out.length)}). 내려받기가 시작되지 않으면 버튼을 다시 누르세요.`;
    }else{
      const res = [];
      for(let i=0;i<imgs.length;i++){
        const im = imgs[i], c = document.createElement("canvas"); c.width = im.bmp.width; c.height = im.bmp.height;
        const x = c.getContext("2d"); if(im.type==="image/jpeg"){ x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(im.bmp, 0, 0); paint(x, c.width, c.height, 1, o);
        const blob = await new Promise(r=>c.toBlob(r, im.type, 0.92)); c.width = c.height = 0;
        if(!blob) throw new Error(`${im.name}: 사진이 너무 커서 만들지 못했습니다.`);
        const ext = im.type==="image/png" ? "png" : im.type==="image/webp" ? "webp" : "jpg";
        res.push({name: K.safeName(im.name + sfx, "사진-워터마크") + "." + ext, blob, url: URL.createObjectURL(blob)}); bar((i+1)/imgs.length);
      }
      outs = res;
      $("wmOut").innerHTML = res.map(r=>`<div class="hitem"><img class="hthumb" src="${r.url}" alt=""><div><b>${K.esc(r.name)}</b><span>${K.kb(r.blob.size)}</span></div><a class="ghost" href="${r.url}" download="${K.esc(r.name)}">내려받기</a></div>`).join("");
      if(res.length===1){ K.save(res[0].blob, res[0].name); $("wmHint").textContent = "워터마크를 넣은 사진을 내려받았습니다."; }
      else { const Z = await K.zip(), z = new Z(); const used = {}; res.forEach(r=>{ let n = r.name, k = 2; while(used[n]) n = r.name.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, r.blob); }); K.save(await z.generateAsync({type:"blob"}), "워터마크-사진.zip", "application/zip");
        $("wmHint").textContent = `사진 ${res.length}장을 ZIP으로 내려받았습니다. 하나씩 받으려면 위 목록을 쓰세요.`; }
    }
  }catch(e){ $("wmHint").innerHTML = e.locked ? K.LOCKED : K.esc(e.message || "만들지 못했습니다."); }
  busy = false; bar(null); $("wmGo").disabled = !mode || !ready(opt());
}

// ---------- 이벤트 ----------
const SIZE0 = {center:60, tile:28, br:25, bl:25, tr:25, tl:25};
kit().then(k=>{ K = k; K.dropZone($("wmDrop"), $("wmFile"), open); K.dropZone($("wmLogoDrop"), $("wmLogo"), openLogo); }).catch(()=>say("프로그램을 받지 못했습니다. 새로 고침해 주세요."));
document.querySelectorAll("input[name=wmKind]").forEach(r=>r.addEventListener("change", ()=>{ $("wmTextBox").hidden = kind()!=="text"; $("wmLogoBox").hidden = kind()!=="logo"; preview(); }));
document.querySelectorAll(".wmchips button").forEach(b=>b.addEventListener("click", ()=>{
  const t = b.dataset.t==="@id" ? `○○ 제출용 · ${today()}` : b.dataset.t; $("wmText").value = t; preview();
  if(b.dataset.t==="@id"){ $("wmText").focus(); $("wmText").setSelectionRange(0, 2); if($("wmPos").value==="center"){ $("wmPos").value = "tile"; posChanged(); } }
}));
function posChanged(){ const p = $("wmPos").value; $("wmAngle").disabled = !(p==="center"||p==="tile"); $("wmSize").value = SIZE0[p]; $("wmSizeV").textContent = SIZE0[p] + "%"; preview(); }
$("wmPos").addEventListener("change", posChanged);
["wmText","wmAngle","wmColor","wmFlat"].forEach(id=>{ $(id).addEventListener("input", preview); if(id!=="wmText") $(id).addEventListener("change", preview); });   // 글자 칸의 change 는 받기 버튼을 누르는 순간 와서 안내 문구를 지웠음
$("wmSize").addEventListener("input", ()=>{ $("wmSizeV").textContent = $("wmSize").value + "%"; preview(); });
$("wmAlpha").addEventListener("input", ()=>{ $("wmAlphaV").textContent = $("wmAlpha").value + "%"; preview(); });
$("wmGo").addEventListener("click", go);
})();
