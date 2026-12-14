// SHIFT AI 무료 도구 — PDF 쪽 번호 넣기. 공용 /assets/pdf-kit.js(SHIFT_PK: pdf-lib + 프리텐다드 + PDF.js)를 불러 쓴다.
// 원래 쪽은 그대로 두고 번호 글자만 얹는다. 돌려 놓은 쪽(/Rotate)·잘린 쪽(CropBox)은 화면에 보이는 방향·자리 기준. 파일은 이 브라우저 안에서만 다룬다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("pnDrop")) return;
const KIT = "/assets/pdf-kit.js", MM = 72/25.4;
const kit = ()=>new Promise((ok,no)=>{ if(window.SHIFT_PK) return ok(window.SHIFT_PK); const s = document.createElement("script"); s.src = KIT; s.onload = ()=>ok(window.SHIFT_PK); s.onerror = ()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
let K = null, file = null, bytes = null, jsDoc = null, sizes = [], busy = false, prevT = null;
const pick = n=>document.querySelector(`input[name=${n}]:checked`).value;
const say = m=>{ $("pnStatus").innerHTML = m; };

function label(n, total){
  switch($("pnFmt").value){
    case "dash": return `- ${n} -`;
    case "of": return `${n} / ${total}`;
    case "ko": return `${n}쪽`;
    case "p": return `p. ${n}`;
    case "page": return `Page ${n} of ${total}`;
    default: return String(n);
  }
}
// 쪽마다 찍을 번호: Map(쪽 → 글자). 잘못 적은 범위면 null
function plan(n){
  let set;
  if($("pnRange").value.trim()){ set = K.pages($("pnRange").value, n); if(!set || !set.size) return null; }
  else set = new Set(Array.from({length:n}, (_,i)=>i+1));
  if($("pnSkip").checked) set.delete(1);
  const ps = [...set].sort((a,b)=>a-b), st = Math.max(0, Math.floor(+$("pnStart").value || 0)), total = st + ps.length - 1, m = new Map();
  ps.forEach((p,k)=>m.set(p, label(st + k, total)));
  return m;
}
// 화면 좌표(왼쪽 위 0)의 기준선 왼쪽 점
function spot(W, H, w, sz, p){
  let pos = pick("pnPos"); const mg = +$("pnMargin").value * MM;
  if($("pnMirror").checked && p % 2 === 0) pos = pos.replace(/l$/, "R").replace(/r$/, "l").replace("R", "r");
  const u = pos.endsWith("l") ? mg : pos.endsWith("r") ? W - mg - w : (W - w)/2;
  const v = pos.startsWith("t") ? mg + sz*0.78 : H - mg;
  return [u, v];
}
async function open(fs){
  const f = fs.find(x=>x.name && /\.pdf$/i.test(x.name) || x.type==="application/pdf");
  if(!f){ toast("PDF 파일만 넣을 수 있습니다"); return; }
  if(fs.length>1) toast("PDF는 한 번에 하나만 씁니다. 첫 파일을 넣었습니다");
  say("PDF 여는 중…"); file = null; bytes = null; sizes = []; $("pnPrev").innerHTML = ""; draw();
  try{
    K = await kit();
    const b = new Uint8Array(await f.arrayBuffer());
    if(K.encrypted(b)) throw Object.assign(new Error(K.LOCKED), {locked:true});
    if(jsDoc){ jsDoc.destroy(); jsDoc = null; }
    jsDoc = await K.openJs(b);
    for(let i=1;i<=jsDoc.numPages;i++){ const pg = await jsDoc.getPage(i), vp = pg.getViewport({scale:1}); sizes.push([vp.width, vp.height]); }
    file = f; bytes = b;
    say(`${K.esc(f.name)} · ${jsDoc.numPages}쪽`);
    if(!$("pnName").dataset.touched) $("pnName").value = f.name.replace(/\.pdf$/i,"") + "-쪽번호";
    preview();
  }catch(e){ say(e.locked ? K.LOCKED : /password/i.test(String(e && (e.name + e.message))) ? (K ? K.LOCKED : "암호가 걸린 PDF입니다.") : "PDF를 열지 못했습니다. 손상되었거나 PDF가 아닌 파일입니다."); }
  draw();
}
function toast(m){ if(K) K.toast(m); else { const t = $("toast"); if(t){ t.textContent = m; t.classList.add("on"); setTimeout(()=>t.classList.remove("on"), 2400); } } }
// 미리 보기: 번호가 찍히는 앞쪽 4쪽(PDF.js 로 그린 쪽 위에 같은 자리로 글자를 그림)
async function preview(){
  clearTimeout(prevT);
  prevT = setTimeout(async ()=>{
    const box = $("pnPrev"); if(!jsDoc){ box.innerHTML = ""; return; }
    const m = plan(jsDoc.numPages);
    $("pnRange").classList.toggle("bad", m===null);
    if(!m){ box.innerHTML = `<p class="hint">번호를 넣을 쪽을 '3-20'처럼 적어 주세요. 이 PDF는 ${jsDoc.numPages}쪽입니다.</p>`; draw(); return; }
    const show = [];
    for(let p=1; p<=jsDoc.numPages && show.length<4; p++) if(m.has(p) || (p===1 && $("pnSkip").checked)) show.push(p);
    box.innerHTML = show.map(p=>`<figure><canvas data-p="${p}"></canvas><figcaption>${p}쪽${m.has(p) ? "" : " · 번호 없음"}</figcaption></figure>`).join("");
    const sz = +$("pnSize").value, color = $("pnColor").value, doc = jsDoc;
    for(const cv of box.querySelectorAll("canvas")){
      const p = +cv.dataset.p, pg = await doc.getPage(p); if(doc!==jsDoc) return;
      const vp1 = pg.getViewport({scale:1}), k = 240/vp1.width, vp = pg.getViewport({scale:k*2});
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const x = cv.getContext("2d"); await pg.render({canvasContext:x, viewport:vp}).promise;
      const t = m.get(p); if(!t) continue;
      const s = k*2, fpx = sz*s; x.font = `500 ${fpx}px Pretendard, "Noto Sans KR", sans-serif`; x.fillStyle = color;
      const w = x.measureText(t).width/s, [u, v] = spot(vp1.width, vp1.height, w, sz, p);
      x.fillText(t, u*s, v*s);
    }
    draw();
  }, 150);
}
function draw(){
  const ok = !!bytes && !!jsDoc && plan(jsDoc.numPages)!==null;
  $("pnGo").disabled = busy || !ok;
  if(!bytes) $("pnHint").textContent = "";
}
async function go(){
  if(busy || !bytes) return; busy = true; draw(); $("pnBar").hidden = false; $("pnHint").textContent = "만드는 중…";
  try{
    const L = await K.lib(), doc = await K.load(bytes), n = doc.getPageCount(), m = plan(n);
    if(!m) throw new Error("번호를 넣을 쪽을 '3-20'처럼 적어 주세요.");
    const font = await K.font(doc, "Regular"), sz = +$("pnSize").value, color = K.hex($("pnColor").value);
    let i = 0;
    for(const [p, t] of m){
      const pg = doc.getPage(p-1), F = K.frame(pg), w = font.widthOfTextAtSize(t, sz), [u, v] = spot(F.W, F.H, w, sz, p), at = F.at(u, v);
      pg.drawText(t, {x: at.x, y: at.y, size: sz, font, color, rotate: L.degrees(F.rot)});
      if(++i % 20 === 0){ $("pnBar").firstElementChild.style.width = Math.round(i/m.size*100) + "%"; await new Promise(r=>setTimeout(r)); }
    }
    doc.setProducer("SHIFT AI 무료 도구");
    const out = await doc.save(), name = K.safeName($("pnName").value, "문서-쪽번호") + ".pdf";
    K.save(out, name);
    $("pnHint").textContent = `${m.size}쪽에 번호를 넣었습니다(${K.kb(out.length)}). 내려받기가 시작되지 않으면 버튼을 다시 누르세요.`;
  }catch(e){ $("pnHint").innerHTML = e.locked ? K.LOCKED : K.esc(e.message || "만들지 못했습니다."); }
  busy = false; $("pnBar").hidden = true; $("pnBar").firstElementChild.style.width = "0"; draw();
}

kit().then(k=>{ K = k; K.dropZone($("pnDrop"), $("pnFile"), open); }).catch(()=>say("프로그램을 받지 못했습니다. 새로 고침해 주세요."));
document.querySelectorAll("input[name=pnPos]").forEach(r=>r.addEventListener("change", preview));
["pnFmt","pnSize","pnMargin","pnColor","pnStart","pnSkip","pnMirror","pnRange"].forEach(id=>{ $(id).addEventListener("input", preview); $(id).addEventListener("change", preview); });
$("pnName").addEventListener("input", ()=>{ $("pnName").dataset.touched = "1"; });
$("pnGo").addEventListener("click", go);
})();
