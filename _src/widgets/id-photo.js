// SHIFT AI 무료 도구 — 증명사진·여권사진 규격 맞추기(12/7~).
// 얼굴은 OpenCV Haar 학습 데이터(/lib/haar/frontalface_alt2.json, Intel License)를 이 파일 안의 검출기로 찾는다(사진 얼굴 모자이크와 같은 방식).
// 정수리는 사진 위쪽 귀퉁이 색(벽)과 다른 첫 줄로, 턱은 얼굴 칸 아래쪽(얼굴을 못 찾으면 목이 좁아지는 곳)으로 짐작한다 → 안내선으로 사람이 확인한다.
// 공공 신분증(여권·주민등록증·운전면허증) 규격은 배경을 바꾸지 않는다(여권은 배경을 지우거나 합성한 사진을 받지 않음).
// 그 밖의 규격에서 배경을 바꿀 때만 BiRefNet(MIT)을 /assets/ai-worker.js 에서 돌린다(사진 배경 지우기와 같은 모델·같은 브라우저 캐시).
// 저장: 1cm = 118점(300dpi) JPG, JFIF 머리에 300dpi 를 적는다. 인화용은 4×6인치(1200×1800점) 한 장에 여러 장.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("zpDrop")) return;
const HAAR = "/lib/haar/", HEIC = "/lib/heic-to/heic-to.js", DPI = 300, CM = DPI/2.54, LIMIT = 3000, BGTH = 42, CHIN_K = 1.07;
const MODEL = {model:"studioludens/birefnet-lite-512", dtype:"fp16"}, MATTE_MAX = 1536;
const P = {
  passport:{w:3.5, h:4.5, head:[3.2,3.6], crown:0.4, official:true,
    rule:"여권 규격: 가로 3.5cm·세로 4.5cm, 정수리(머리카락을 뺀 머리 꼭대기)부터 턱까지 3.2~3.6cm, 흰 배경. 주민등록증·운전면허증도 같은 3.5×4.5cm를 씁니다. 배경을 바꾼 사진은 받지 않으므로 배경은 찍은 그대로 둡니다."},
  half:{w:3, h:4, head:[2.5,2.9], crown:0.35, rule:"반명함 3×4cm. 머리 길이를 정한 규정은 없어서 여권 사진과 비슷한 비율(머리 2.5~2.9cm)로 맞춥니다."},
  card:{w:5, h:7, head:[3.1,3.7], crown:0.7, rule:"명함판 5×7cm. 가슴 위까지 나오도록 머리를 3.1~3.7cm로 맞춥니다(정해진 규정 없음)."},
  custom:{rule:"원하는 크기를 cm로 넣으세요. 머리가 세로의 60~70%가 되도록 맞춥니다(정해진 규정 없음)."}
};
const clamp = (v,a,b)=>Math.min(b, Math.max(a, v));
const val = n=>document.querySelector(`input[name=${n}]:checked`).value;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2600); };
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("load")); document.head.appendChild(s); });
const isHeic = f=>/heic|heif/i.test(f.type||"") || /\.hei[cf]$/i.test(f.name||"");
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const say = m=>{ $("zpStatus").textContent = m; };
const pause = ()=>new Promise(r=>setTimeout(r,0));

let img = null;          // {bmp, W, H, rgba, name, small}
let an = null;           // {crown, chin, cx, face, how, bg, cut}
let tf = {s:1, ox:0, oy:0, rot:0, px:0, py:0};   // 사진 점 (px,py) 가 결과의 (ox,oy) 에 오도록, 배율 s, 기울기 rot(도). 결과 좌표 = 300dpi 점
let base = 1, alpha = null, matte = "none", cutC = null, pick = 0, pickPts = [], lastChecks = [];

function spec(){
  const v = val("zpSize");
  if(v==="custom"){ const w = clamp(+$("zpCw").value||2.5, 1.5, 15), h = clamp(+$("zpCh").value||3, 1.5, 15);
    return {key:v, w, h, head:[h*0.6, h*0.7], crown:h*0.09, official:false, rule:P.custom.rule}; }
  return {key:v, official:false, ...P[v]};
}
const outWH = s=>[Math.round(s.w*CM), Math.round(s.h*CM)];

// ---------- Haar 얼굴 검출기(사진 얼굴 모자이크와 같은 계산) ----------
let cas = null;
async function cascade(){ if(cas) return cas; cas = pack(await (await fetch(HAAR+"frontalface_alt2.json")).json()); return cas; }
function pack(j){
  const nodes = [], leaves = [], cls = [], st = [];
  for(const [thr, cs] of j.s){ st.push(cls.length/3, cs.length, thr);
    for(const [ns, lv] of cs){ cls.push(nodes.length/4, leaves.length, ns.length); ns.forEach(n=>nodes.push(...n)); leaves.push(...lv); } }
  return {w:j.w, h:j.h, f:j.f, st:Float64Array.from(st), cls:Int32Array.from(cls), nodes:Float64Array.from(nodes), leaves:Float64Array.from(leaves), ns:j.s.length};
}
function integral(g, W, H){
  const I = new Float64Array((W+1)*(H+1)), Q = new Float64Array((W+1)*(H+1));
  for(let y=0;y<H;y++){ let s = 0, q = 0; const r = (y+1)*(W+1), p = y*(W+1);
    for(let x=0;x<W;x++){ const v = g[y*W+x]; s += v; q += v*v; I[r+x+1] = I[p+x+1] + s; Q[r+x+1] = Q[p+x+1] + q; } }
  return {I, Q, S:W+1};
}
async function detect(C, g, W, H, minSize){
  const {I, Q, S} = integral(g, W, H), out = [];
  const nf0 = C.f.length, fs = new Int32Array(nf0+1); let nr = 0; C.f.forEach((rs,i)=>{ fs[i] = nr; nr += rs.length; }); fs[nf0] = nr;
  const cor = new Int32Array(nr*4), wt = new Float64Array(nr);
  for(let s = Math.max(1, minSize/C.w); ; s *= 1.1){
    const ww = Math.round(C.w*s), wh = Math.round(C.h*s); if(ww >= W || wh >= H) break;
    const ex = Math.round(s), ew = Math.round((C.w-2)*s), eh = Math.round((C.h-2)*s), inv = 1/(ew*eh);
    for(let i=0;i<nf0;i++){ const rs = C.f[i]; let sum0 = 0, a0 = 1;
      for(let k=0;k<rs.length;k++){ const r = rs[k], x = Math.round(r[0]*s), y = Math.round(r[1]*s), w = Math.round(r[2]*s), h = Math.round(r[3]*s), j = fs[i]+k;
        cor[j*4] = y*S+x; cor[j*4+1] = y*S+x+w; cor[j*4+2] = (y+h)*S+x; cor[j*4+3] = (y+h)*S+x+w; wt[j] = r[4]*inv;
        if(k===0) a0 = w*h; else sum0 += wt[j]*w*h; }
      wt[fs[i]] = -sum0/a0; }
    const v0 = ex*S+ex, v1 = ex*S+ex+ew, v2 = (ex+eh)*S+ex, v3 = (ex+eh)*S+ex+ew;
    const step = Math.max(2, Math.round(s*1.2)), st = C.st, cls = C.cls, nodes = C.nodes, leaves = C.leaves, ns = C.ns;
    for(let y=0;y+wh<H;y+=step){ for(let x=0;x+ww<W;x+=step){
      const o = y*S+x, m = (I[o+v3]-I[o+v1]-I[o+v2]+I[o+v0])*inv, v = (Q[o+v3]-Q[o+v1]-Q[o+v2]+Q[o+v0])*inv - m*m;
      if(v < 64) continue;
      const nf = Math.sqrt(v); let pass = true;
      for(let k=0;k<ns;k++){ const c0 = st[k*3], cn = st[k*3+1]; let sum = 0;
        for(let c=c0;c<c0+cn;c++){ const nb = cls[c*3], lb = cls[c*3+1]; let n = 0;
          for(;;){ const b4 = (nb+n)*4, fi = nodes[b4+2]; let val = 0;
            for(let j=fs[fi];j<fs[fi+1];j++){ const q = j*4; val += (I[o+cor[q+3]] - I[o+cor[q+1]] - I[o+cor[q+2]] + I[o+cor[q]])*wt[j]; }
            const nx = val < nodes[b4+3]*nf ? nodes[b4] : nodes[b4+1];
            if(nx <= 0){ sum += leaves[lb - nx]; break; } n = nx; } }
        if(sum < st[k*3+2]){ pass = false; break; } }
      if(pass) out.push([x, y, ww, wh]); } }
    await pause();
  }
  return out;
}
function group(rs, minN){
  const n = rs.length, par = [...Array(n).keys()], find = i=>par[i]===i ? i : (par[i] = find(par[i]));
  for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ const a = rs[i], b = rs[j], d = 0.2*(Math.min(a[2],b[2]) + Math.min(a[3],b[3]))*0.5;
    if(Math.abs(a[0]-b[0])<=d && Math.abs(a[1]-b[1])<=d && Math.abs(a[0]+a[2]-b[0]-b[2])<=d && Math.abs(a[1]+a[3]-b[1]-b[3])<=d) par[find(i)] = find(j); }
  const g = new Map(); rs.forEach((r,i)=>{ const k = find(i); if(!g.has(k)) g.set(k, []); g.get(k).push(r); });
  const out = []; for(const v of g.values()) if(v.length > minN){ const a = [0,0,0,0]; v.forEach(r=>r.forEach((x,i)=>a[i] += x)); out.push([...a.map(x=>x/v.length), v.length]); }
  return out;
}
async function findFace(){
  const C = await cascade(), k = Math.min(1, 720/Math.max(img.W, img.H)), W = Math.max(1, Math.round(img.W*k)), H = Math.max(1, Math.round(img.H*k));
  const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", {willReadFrequently:true}); x.drawImage(img.bmp, 0, 0, W, H);
  const d = x.getImageData(0,0,W,H).data, g = new Uint8Array(W*H); for(let i=0,j=0;j<g.length;i+=4,j++) g[j] = (d[i]*77 + d[i+1]*150 + d[i+2]*29)>>8;
  const hist = new Uint32Array(256); g.forEach(v=>hist[v]++); const cdf = new Float64Array(256); let a = 0; for(let i=0;i<256;i++){ a += hist[i]; cdf[i] = a; }
  const lo = cdf.find(v=>v>0), eq = new Uint8Array(g.length); for(let i=0;i<g.length;i++) eq[i] = Math.round((cdf[g[i]]-lo)/(g.length-lo || 1)*255);
  const rs = group(await detect(C, eq, W, H, Math.max(24, Math.round(Math.min(W,H)/10))), 1);
  if(!rs.length) return null;
  // 겹쳐 찾은 횟수(다섯째 값)가 많을수록 진짜 얼굴이다. 크기만 보고 고르면 두어 번 걸린 배경 무늬가 얼굴로 뽑혔다(12/29)
  rs.sort((p,q)=>q[4]*q[2]-p[4]*p[2]);
  const r = rs[0]; return [r[0]/k, r[1]/k, r[2]/k, r[3]/k];
}

// ---------- 정수리·턱 짐작 ----------
function bgColor(){   // 사진 위쪽 양 귀퉁이(벽)의 가운데값
  const {W, H, rgba} = img, ch = [[],[],[]], y1 = Math.max(2, Math.round(H*0.07)), xs = Math.max(2, Math.round(W*0.12));
  for(let y=0;y<y1;y+=2) for(const [a,b] of [[0,xs],[W-xs,W]]) for(let x=a;x<b;x+=2){ const i = (y*W+x)*4; ch[0].push(rgba[i]); ch[1].push(rgba[i+1]); ch[2].push(rgba[i+2]); }
  return ch.map(v=>{ v.sort((p,q)=>p-q); return v[v.length>>1] || 255; });
}
function analyze(face){
  const {W, H, rgba} = img, bg = bgColor();
  const fg = alpha ? (i=>alpha[i] > 128) : (i=>{ const j = i*4, a = rgba[j]-bg[0], b = rgba[j+1]-bg[1], c = rgba[j+2]-bg[2]; return a*a+b*b+c*c > BGTH*BGTH; });
  let x0 = Math.round(W*0.22), x1 = Math.round(W*0.78);
  if(face){ x0 = clamp(Math.round(face[0]-face[2]*0.2), 0, W-1); x1 = clamp(Math.round(face[0]+face[2]*1.2), 0, W-1); }
  const need = Math.max(3, Math.round((x1-x0)*0.04)), lim = face ? Math.round(face[1]+face[3]*0.4) : Math.round(H*0.75);
  const row = y=>{ let n = 0; for(let x=x0;x<=x1;x++) if(fg(y*W+x)) n++; return n; };
  let crown = -1, run = 0;
  for(let y=0;y<lim;y++){ if(row(y) >= need){ if(++run >= 3){ crown = y-2; break; } } else run = 0; }
  const top = crown >= 0 && crown <= 2;
  let chin, cx, how, far = false;
  if(face){ chin = face[1] + face[3]*CHIN_K; cx = face[0] + face[2]/2; how = "face";
    // 벽에 무늬가 있으면 정수리를 사진 맨 위로 잘못 보기 쉽다. 얼굴에서 너무 멀면 얼굴 크기로 짐작한 값을 쓴다(12/29)
    if(crown < 0 || crown < face[1] - face[3]*0.85){ crown = Math.max(0, face[1] - face[3]*0.42); far = true; } }
  else if(crown >= 0){   // 얼굴을 못 찾으면 사람 모양: 머리 폭이 가장 넓은 곳 → 목에서 좁아지는 곳
    let maxW = 0, neck = -1, minW = 1e9, mid = W/2;
    for(let y=crown;y<H;y++){ let l = -1, r = -1; for(let x=Math.round(W*0.05);x<W*0.95;x++) if(fg(y*W+x)){ if(l<0) l = x; r = x; }
      if(l < 0) continue; const w = r-l;
      if(y-crown < 4) mid = (l+r)/2;
      if(neck < 0 && w > maxW){ maxW = w; mid = (l+r)/2; }
      if(y-crown > maxW*0.7 && w < maxW*0.85 && w < minW){ minW = w; neck = y; }
      if(neck >= 0 && w > maxW*1.3) break; }
    chin = neck > 0 ? neck : crown + maxW*1.35; cx = mid; how = "shape"; }   // 목이 가장 좁아지기 시작하는 줄 ≈ 턱 끝
  else { crown = H*0.12; chin = H*0.55; cx = W/2; how = "guess"; }
  chin = Math.min(chin, H-1);
  if(chin - crown < 20) chin = crown + Math.max(20, H*0.3);
  return {crown, chin, cx, face, how, bg, cut: top && !far};
}

// ---------- 자리 맞추기 ----------
function autoFit(){
  if(!an) return;
  const s = spec(), [OW] = outWH(s), head = Math.max(10, an.chin - an.crown);
  base = (s.head[0]+s.head[1])/2*CM / head;
  tf = {s:base, rot:0, px:an.cx, py:(an.crown+an.chin)/2, ox:OW/2, oy:0};
  tf.oy = s.crown*CM + (tf.py - an.crown)*base;
  $("zpZoom").value = 100; $("zpZoomV").textContent = "100%"; $("zpRot").value = 0; $("zpRotV").textContent = "0°";
  paint();
}
const rad = ()=>tf.rot*Math.PI/180;
function map(x, y){ const c = Math.cos(rad()), s = Math.sin(rad()), dx = (x-tf.px)*tf.s, dy = (y-tf.py)*tf.s; return [tf.ox + dx*c - dy*s, tf.oy + dx*s + dy*c]; }
function unmap(X, Y){ const c = Math.cos(rad()), s = Math.sin(rad()), dx = X-tf.ox, dy = Y-tf.oy; return [tf.px + (dx*c + dy*s)/tf.s, tf.py + (-dx*s + dy*c)/tf.s]; }

// ---------- 그리기 ----------
function bgFill(){ const s = spec(), v = val("zpBg"); return s.official || v==="keep" ? null : v; }
function cutout(){
  if(cutC) return cutC;
  const c = document.createElement("canvas"); c.width = img.W; c.height = img.H; const x = c.getContext("2d"), d = new ImageData(new Uint8ClampedArray(img.rgba), img.W, img.H);
  for(let i=0;i<alpha.length;i++) d.data[i*4+3] = alpha[i];
  x.putImageData(d, 0, 0); cutC = c; return c;
}
function draw(x, k, OW, OH){   // k: 결과 1점을 몇 화면 점으로
  const f = bgFill(), useCut = f && alpha;
  x.save(); x.setTransform(k,0,0,k,0,0);
  x.fillStyle = useCut ? f : `rgb(${an.bg.join(",")})`; x.fillRect(0, 0, OW, OH);
  x.translate(tf.ox, tf.oy); x.rotate(rad()); x.scale(tf.s, tf.s); x.translate(-tf.px, -tf.py);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
  x.drawImage(useCut ? cutout() : img.bmp, 0, 0);
  x.restore();
}
function guides(x, k, s, OW, OH){
  const L = y=>y*CM*k, W = OW*k, H = OH*k, dpr = Math.min(2, window.devicePixelRatio||1), fs = Math.round(11.5*dpr);
  x.save();
  x.fillStyle = "rgba(34,160,90,.20)"; x.fillRect(0, L(s.crown+s.head[0]), W, L(s.head[1]-s.head[0]));
  x.strokeStyle = "rgba(34,160,90,.95)"; x.lineWidth = 1.5*dpr; x.setLineDash([6*dpr, 4*dpr]);
  for(const y of [s.crown, s.crown+s.head[0], s.crown+s.head[1]]){ x.beginPath(); x.moveTo(0, L(y)); x.lineTo(W, L(y)); x.stroke(); }
  x.strokeStyle = "rgba(255,255,255,.85)"; x.setLineDash([3*dpr, 5*dpr]); x.beginPath(); x.moveTo(W/2, 0); x.lineTo(W/2, H); x.stroke();
  x.setLineDash([]); x.font = `700 ${fs}px Pretendard, "Noto Sans KR", sans-serif`; x.textBaseline = "bottom";
  const tag = (t, y)=>{ const w = x.measureText(t).width + 10*dpr; x.fillStyle = "rgba(20,110,60,.92)"; x.fillRect(4*dpr, y-fs-6*dpr, w, fs+6*dpr); x.fillStyle = "#fff"; x.fillText(t, 9*dpr, y-2*dpr); };
  tag("정수리", L(s.crown)); tag(`턱 (머리 길이 ${fmt(s.head[0])}~${fmt(s.head[1])}cm)`, L(s.crown+s.head[1]) + fs + 6*dpr);
  if(an){ const [, cy] = map(an.cx, an.crown), [, hy] = map(an.cx, an.chin);   // 찾은 정수리·턱(오른쪽 끝 삼각형)
    x.fillStyle = "#e5484d"; for(const y of [cy*k, hy*k]){ x.beginPath(); x.moveTo(W, y-7*dpr); x.lineTo(W-11*dpr, y); x.lineTo(W, y+7*dpr); x.closePath(); x.fill(); } }
  x.restore();
}
const fmt = v=>(Math.round(v*10)/10).toString();
let raf = 0; const sched = ()=>{ if(raf) return; raf = requestAnimationFrame(()=>{ raf = 0; paint(); }); };
function paint(){
  if(!img || !an) return;
  const s = spec(), [OW, OH] = outWH(s), cv = $("zpCanvas"), stage = $("zpStage");
  const maxW = Math.min(stage.clientWidth - 16 || 320, 380), maxH = Math.min(window.innerHeight*0.62, 520), k0 = Math.min(maxW/OW, maxH/OH), dpr = Math.min(2, window.devicePixelRatio||1);
  cv.style.width = Math.round(OW*k0)+"px"; cv.style.height = Math.round(OH*k0)+"px"; cv.width = Math.round(OW*k0*dpr); cv.height = Math.round(OH*k0*dpr);
  const x = cv.getContext("2d"), k = k0*dpr; cv._k = k0;
  draw(x, k, OW, OH);
  if($("zpGuide").checked) guides(x, k, s, OW, OH);
  checks(s, OW, OH);
}
function covered(OW, OH){ for(const [X, Y] of [[0,0],[OW,0],[0,OH],[OW,OH]]){ const [x, y] = unmap(X, Y); if(x < -0.5 || y < -0.5 || x > img.W+0.5 || y > img.H+0.5) return false; } return true; }
function checks(s, OW, OH){
  const [, cy] = map(an.cx, an.crown), [hx, hy] = map(an.cx, an.chin), [mx] = map(an.cx, (an.crown+an.chin)/2);
  const headCm = (hy-cy)/CM, topCm = cy/CM, off = (mx - OW/2)/CM, L = [];
  const okHead = headCm >= s.head[0]-0.02 && headCm <= s.head[1]+0.02;
  L.push([okHead, `머리 길이 약 ${fmt(headCm)}cm (${fmt(s.head[0])}~${fmt(s.head[1])}cm 안${okHead ? "" : headCm < s.head[0] ? " — 크기를 키우세요" : " — 크기를 줄이세요"})`]);
  const okTop = topCm >= 0.15 && Math.abs(topCm - s.crown) <= 0.35;
  L.push([okTop, `정수리 위 여백 약 ${fmt(Math.max(0, topCm))}cm${okTop ? "" : topCm < 0.15 ? " — 사진을 아래로 내리세요" : " — 사진을 위로 올리세요"}`]);
  const okMid = Math.abs(off) <= 0.12;
  L.push([okMid, okMid ? "얼굴이 가운데에 있음" : `얼굴이 가운데에서 ${fmt(Math.abs(off))}cm ${off > 0 ? "오른쪽" : "왼쪽"} — ${off > 0 ? "왼쪽" : "오른쪽"}으로 옮기세요`]);
  const cov = covered(OW, OH);
  L.push([cov, cov ? "사진이 틀을 꽉 채움" : "틀 안에 사진 바깥(빈 곳)이 보임 — 크기를 키우거나 옮기세요"]);
  if(an.cut) L.push([false, "찍은 사진에서 머리 위가 잘린 것 같습니다 — 머리 위로 여유를 두고 다시 찍으세요"]);
  if(s.official){ const lum = 0.299*an.bg[0] + 0.587*an.bg[1] + 0.114*an.bg[2], sat = Math.max(...an.bg) - Math.min(...an.bg);
    const white = lum >= 200 && sat <= 30; L.push([white, white ? "배경이 흰색에 가까움" : "배경이 흰색이 아닌 것 같습니다(여권은 균일한 흰 배경)"]); }
  lastChecks = L;
  const how = an.how==="face" ? "찾은 얼굴 기준" : an.how==="hand" ? "직접 찍은 위치 기준" : an.how==="shape" ? "사람 모양으로 짐작" : "짐작한 위치 기준";
  $("zpCheck").innerHTML = `<li class="zphow">${how} · 빨간 삼각형이 찾은 정수리와 턱</li>` + L.map(([ok, t])=>`<li class="${ok ? "ok" : "no"}"><span aria-hidden="true">${ok ? "✓" : "!"}</span>${t}</li>`).join("");
  const [W1, H1] = outWH(s); $("zpOutInfo").textContent = `사진 한 장: ${W1}×${H1}픽셀(${fmt(s.w)}×${fmt(s.h)}cm, 300dpi)` + (s.official ? " · 여권 온라인 신청 권장 크기는 413×531픽셀입니다." : "");
}

// ---------- 배경(AI) ----------
let worker = null, wid = 0, CPU_ONLY = false;
function ask(op, args, onMsg, transfer){
  if(!worker){ const me = document.querySelector("script[data-worker]"); worker = new Worker((me && me.dataset.worker) || "/assets/ai-worker.js", {type:"module"}); }
  const id = ++wid;
  return new Promise((ok, no)=>{
    const h = e=>{ const m = e.data; if(m.id!==id) return; if(m.type==="done"){ worker.removeEventListener("message", h); ok(m.result); } else if(m.type==="error"){ worker.removeEventListener("message", h); no(new Error(m.message)); } else onMsg && onMsg(m); };
    worker.addEventListener("message", h);
    worker.onerror = e=>no(new Error("작업용 워커를 열지 못했습니다: "+(e.message||"")));
    worker.postMessage({id, op, args}, transfer||[]); });
}
async function call(op, mk, onMsg){
  for(let k=0;;k++){ const [args, tr] = mk(); args.cpuOnly = CPU_ONLY;
    try{ return await ask(op, args, onMsg, tr); }
    catch(e){ if(!/^GPU_FAIL/.test(e.message) || k) throw e; CPU_ONLY = true; if(worker){ worker.terminate(); worker = null; } onMsg && onMsg({type:"device", device:"wasm", fallback:true}); } }
}
const bar = r=>{ $("zpBar").hidden = r==null; if(r!=null) $("zpBar").firstElementChild.style.width = Math.round(r*100)+"%"; };
async function needMatte(){
  if(alpha || matte==="run" || !img) return;
  matte = "run"; const note = $("zpBgNote"), mine = img;
  try{
    const k = Math.min(1, MATTE_MAX/Math.max(img.W, img.H)), w = Math.round(img.W*k), h = Math.round(img.H*k);
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d", {willReadFrequently:true}); x.drawImage(img.bmp, 0, 0, w, h);
    const r = await call("matte", ()=>{ const rgba = x.getImageData(0,0,w,h).data; return [{model:MODEL.model, gpuModel:MODEL.model, cpu:MODEL, w, h, rgba:rgba.buffer, test:location.hash==="#bot-gpu"}, [rgba.buffer]]; }, m=>{
      if(m.type==="load"){ note.textContent = `배경을 나누는 AI 모델을 받는 중… ${kb(m.loaded)} / ${kb(m.total)} (처음 한 번만)`; bar(m.loaded/m.total); }
      if(m.type==="device"){ note.textContent = m.fallback ? "그래픽 카드로 계산하지 못해 CPU로 다시 합니다…" : `사람과 배경을 나누는 중… (${m.device==="webgpu" ? "그래픽 카드" : "CPU"} 사용)`; bar(null); } });
    if(img !== mine) return;
    alpha = resizeAlpha(r.alpha, r.w, r.h, img.W, img.H); cutC = null; matte = "done";
    note.textContent = "배경을 바꿨습니다. 머리카락 가장자리가 어색하면 다른 배경 색을 골라 보세요."; paint();
  }catch(e){ console.warn(e); matte = "err"; bar(null);
    note.textContent = /Failed to fetch|NetworkError|network error|404|ERR_/i.test(e.message) ? "AI 모델을 받지 못했습니다. 인터넷 연결을 확인하고 배경을 다시 골라 보세요." : /memory|alloc|Aborted/i.test(e.message) ? "메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보세요." : "배경을 나누지 못했습니다: "+e.message;
    document.querySelector("input[name=zpBg][value=keep]").checked = true; paint(); }
  finally { if(matte==="run") matte = "none"; }
}
function resizeAlpha(a, w, h, W, H){
  if(w===W && h===H) return a;
  const s = document.createElement("canvas"); s.width = w; s.height = h; const sx = s.getContext("2d"), d = sx.createImageData(w, h);
  for(let i=0;i<a.length;i++){ d.data[i*4+3] = a[i]; } sx.putImageData(d, 0, 0);
  const t = document.createElement("canvas"); t.width = W; t.height = H; const tx = t.getContext("2d", {willReadFrequently:true}); tx.imageSmoothingQuality = "high"; tx.drawImage(s, 0, 0, W, H);
  const o = tx.getImageData(0, 0, W, H).data, out = new Uint8ClampedArray(W*H); for(let i=0;i<out.length;i++) out[i] = o[i*4+3]; return out;
}
function bgState(){
  const s = spec(), off = s.official;
  document.querySelectorAll("input[name=zpBg]").forEach(r=>{ if(r.value!=="keep"){ r.disabled = off; r.closest("label").classList.toggle("off", off); } });
  if(off) document.querySelector("input[name=zpBg][value=keep]").checked = true;
  if(matte!=="run") $("zpBgNote").textContent = off ? "여권·주민등록증·운전면허증 사진은 배경을 바꾸지 않습니다. 여권은 배경을 지우거나 흰 배경에 합성한 사진을 받지 않습니다. 흰 벽 앞에서 다시 찍는 편이 확실합니다."
    : val("zpBg")==="keep" ? "배경을 바꾸면 AI가 사람과 배경을 나눈 뒤 고른 색으로 채웁니다. 처음 한 번 AI 모델(약 100MB)을 받습니다." : $("zpBgNote").textContent;
}

// ---------- 저장 ----------
function dpi300(buf){   // JPEG JFIF 머리의 해상도를 300dpi 로(없으면 넣는다)
  const u = new Uint8Array(buf);
  if(u[0]===0xFF && u[1]===0xD8 && u[2]===0xFF && u[3]===0xE0 && u[6]===0x4A && u[7]===0x46 && u[8]===0x49 && u[9]===0x46){
    u[13] = 1; u[14] = 1; u[15] = 0x2C; u[16] = 1; u[17] = 0x2C; return u; }
  const app0 = [0xFF,0xE0,0,16,0x4A,0x46,0x49,0x46,0,1,1,1,1,0x2C,1,0x2C,0,0], out = new Uint8Array(u.length + app0.length);
  out.set(u.subarray(0,2), 0); out.set(app0, 2); out.set(u.subarray(2), 2+app0.length); return out;
}
const jpeg = c=>new Promise(ok=>c.toBlob(async b=>ok(new Blob([dpi300(await b.arrayBuffer())], {type:"image/jpeg"})), "image/jpeg", 0.94));
function single(){ const s = spec(), [OW, OH] = outWH(s), c = document.createElement("canvas"); c.width = OW; c.height = OH; draw(c.getContext("2d"), 1, OW, OH); return {c, s, OW, OH}; }
function sheet(){
  const {c:one, s, OW, OH} = single(), g = Math.round(0.2*CM), m = Math.round(0.25*CM);
  const fit = (SW, SH)=>{ const cols = Math.floor((SW-2*m+g)/(OW+g)), rows = Math.floor((SH-2*m+g)/(OH+g)); return {SW, SH, cols, rows, n:Math.max(0,cols)*Math.max(0,rows)}; };
  const a = fit(1200, 1800), b = fit(1800, 1200), L = b.n > a.n ? b : a;
  if(!L.n) return null;
  const c = document.createElement("canvas"); c.width = L.SW; c.height = L.SH; const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, L.SW, L.SH);
  const gw = L.cols*OW + (L.cols-1)*g, gh = L.rows*OH + (L.rows-1)*g, x0 = Math.round((L.SW-gw)/2), y0 = Math.round((L.SH-gh)/2);
  x.strokeStyle = "#b9b9b9"; x.lineWidth = 2;
  for(let r=0;r<L.rows;r++) for(let q=0;q<L.cols;q++){ const X = x0 + q*(OW+g), Y = y0 + r*(OH+g); x.drawImage(one, X, Y); x.strokeRect(X-1, Y-1, OW+2, OH+2); }
  if(L.SH - (y0+gh) >= 34){ x.fillStyle = "#9a9a9a"; x.font = "24px Pretendard, \"Noto Sans KR\", sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(`${fmt(s.w)}×${fmt(s.h)}cm × ${L.n}장 · 4×6(10×15cm) 원본 크기로 인화한 뒤 회색 선을 따라 자르세요`, L.SW/2, Math.round((y0+gh+L.SH)/2)); }
  return {c, n:L.n, s};
}
const save = (b, n)=>{ const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 4000); };
const tag = s=>`${fmt(s.w)}x${fmt(s.h)}cm`;

// ---------- 넣기 ----------
async function load(f){
  if(!f) return;
  if(!/^image\//.test(f.type) && !isHeic(f)){ toast("사진 파일만 넣을 수 있습니다"); return; }
  say("사진을 여는 중…");
  try{
    if(isHeic(f)){ await script(HEIC, ()=>typeof window.HeicTo==="function"); f = new File([await window.HeicTo({blob:f, type:"image/jpeg", quality:0.95})], f.name.replace(/\.hei[cf]$/i,"")+".jpg", {type:"image/jpeg"}); }
    let bmp = await createImageBitmap(f), W = bmp.width, H = bmp.height, small = false;
    if(Math.max(W, H) > LIMIT){ const k = LIMIT/Math.max(W, H); W = Math.round(W*k); H = Math.round(H*k); bmp = await createImageBitmap(bmp, {resizeWidth:W, resizeHeight:H, resizeQuality:"high"}); small = true; }
    const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", {willReadFrequently:true}); x.drawImage(bmp, 0, 0);
    img = {bmp, W, H, rgba:x.getImageData(0,0,W,H).data, name:f.name || "사진.jpg", small};
    alpha = null; cutC = null; matte = "none"; pick = 0; $("zpPickHint").hidden = true;
    document.querySelector("input[name=zpBg][value=keep]").checked = true;
    say("얼굴과 정수리를 찾는 중…");
    let face = null; try{ face = await findFace(); }catch(e){ console.warn(e); }
    an = analyze(face);
    ["zpWork","zpBgSec","zpOut"].forEach(id=>$(id).hidden = false);
    bgState(); autoFit();
    say(an.how==="face" ? "얼굴을 찾아 규격에 맞췄습니다. 초록 띠 안에 턱이, 맨 위 선에 정수리가 오는지 확인하세요."
      : an.how==="shape" ? "얼굴은 찾지 못해 사람 모양으로 짐작해 맞췄습니다. 안내선과 맞지 않으면 '정수리·턱 직접 찍기'를 누르세요."
      : "정수리와 얼굴을 찾지 못했습니다. '정수리·턱 직접 찍기'로 위치를 알려 주세요.");
  }catch(e){ console.warn(e); say(isHeic(f) ? "HEIC 사진을 열지 못했습니다. HEIC → JPG 변환 도구로 먼저 바꿔 보세요." : "사진을 열지 못했습니다."); }
}

// ---------- 이벤트 ----------
$("zpFile").addEventListener("change", e=>{ load(e.target.files[0]); e.target.value = ""; });
const drop = $("zpDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>load(e.dataTransfer.files[0]));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("zpFile").click(); } });
document.addEventListener("paste", e=>{ const f = [...(e.clipboardData?.items||[])].filter(it=>it.kind==="file").map(it=>it.getAsFile()).filter(Boolean)[0]; if(f){ e.preventDefault(); load(f); } });
function sizeChanged(){ $("zpRule").textContent = spec().rule; $("zpCustom").hidden = val("zpSize")!=="custom"; bgState(); if(an) autoFit(); }
document.querySelectorAll("input[name=zpSize]").forEach(r=>r.addEventListener("change", sizeChanged));
["zpCw","zpCh"].forEach(id=>$(id).addEventListener("input", ()=>{ if(an) autoFit(); }));
document.querySelectorAll("input[name=zpBg]").forEach(r=>r.addEventListener("change", ()=>{ bgState(); if(bgFill()) needMatte(); paint(); }));
$("zpZoom").addEventListener("input", ()=>{ const z = +$("zpZoom").value; tf.s = base*z/100; $("zpZoomV").textContent = z+"%"; sched(); });
$("zpRot").addEventListener("input", ()=>{ tf.rot = +$("zpRot").value; $("zpRotV").textContent = tf.rot+"°"; sched(); });
$("zpGuide").addEventListener("change", sched);
document.querySelectorAll("[data-nudge]").forEach(b=>b.addEventListener("click", ()=>{ const [dx, dy] = b.dataset.nudge.split(",").map(Number); tf.ox += dx*4; tf.oy += dy*4; sched(); }));
$("zpAuto").addEventListener("click", ()=>{ if(an && an.auto){ an = {...an, ...an.auto}; } autoFit(); toast("자동으로 다시 맞췄습니다"); });
$("zpPick").addEventListener("click", ()=>{ if(!an) return; pick = 1; pickPts = []; $("zpPickHint").hidden = false; $("zpPickHint").textContent = "미리 보기에서 정수리(머리카락을 뺀 머리 꼭대기)를 누르세요."; $("zpCanvas").classList.add("pick"); });
const cv = $("zpCanvas"); let drag = null;
const outAt = e=>{ const r = cv.getBoundingClientRect(), k = cv._k || 1; return [(e.clientX-r.left)/k, (e.clientY-r.top)/k]; };
cv.addEventListener("pointerdown", e=>{ if(!an) return; e.preventDefault();
  if(pick){ const [X, Y] = outAt(e), [px, py] = unmap(X, Y); pickPts.push([px, py]);
    if(pick===1){ pick = 2; $("zpPickHint").textContent = "이제 턱 끝을 누르세요."; return; }
    pick = 0; cv.classList.remove("pick"); $("zpPickHint").hidden = true;
    const [[ax, ay], [bx, by]] = pickPts; if(by - ay < 10){ toast("턱은 정수리보다 아래를 눌러야 합니다"); return; }
    if(!an.auto) an.auto = {crown:an.crown, chin:an.chin, cx:an.cx, how:an.how};
    an = {...an, crown:ay, chin:by, cx:(ax+bx)/2, how:"hand"}; autoFit(); return; }
  cv.setPointerCapture(e.pointerId); drag = {p:outAt(e), ox:tf.ox, oy:tf.oy}; });
cv.addEventListener("pointermove", e=>{ if(!drag) return; const [X, Y] = outAt(e); tf.ox = drag.ox + X - drag.p[0]; tf.oy = drag.oy + Y - drag.p[1]; sched(); });
const end = ()=>{ drag = null; }; cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
cv.addEventListener("keydown", e=>{ const m = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[e.key]; if(!m) return; e.preventDefault(); tf.ox += m[0]*4; tf.oy += m[1]*4; sched(); });
cv.tabIndex = 0;
$("zpSave").addEventListener("click", async ()=>{ if(!an) return; const {c, s} = single(), b = await jpeg(c); save(b, `증명사진-${tag(s)}.jpg`); toast(`저장했습니다(${c.width}×${c.height}픽셀, ${kb(b.size)})`); });
$("zpSheet").addEventListener("click", async ()=>{ if(!an) return; const r = sheet(); if(!r){ toast("이 크기는 10×15cm 한 장에 들어가지 않습니다"); return; } const b = await jpeg(r.c); save(b, `증명사진-인화용-10x15-${tag(r.s)}.jpg`); toast(`10×15cm 한 장에 ${r.n}장을 배치해 저장했습니다`); });
window.addEventListener("resize", sched);
$("zpRule").textContent = spec().rule; bgState();
if(location.hash.startsWith("#bot")) window.__zp = {an:()=>an, tf:()=>tf, checks:()=>lastChecks, spec, single:()=>{ const {c} = single(); return c.toDataURL("image/png"); }, sheet:()=>{ const r = sheet(); return r && {n:r.n, w:r.c.width, h:r.c.height}; },
  jpegHead:async()=>{ const {c} = single(), b = await jpeg(c); return [...new Uint8Array(await b.arrayBuffer()).slice(0,20)]; },
  // 검수·사용법 사진용: AI 모델 대신 '벽 색과 다른 곳'을 사람으로 보는 가림판(단색 배경 견본 사진에서만 쓸 것)
  fakeMatte:()=>{ const {W, H, rgba} = img, bg = an.bg; alpha = new Uint8ClampedArray(W*H); for(let i=0;i<W*H;i++){ const j = i*4, a = rgba[j]-bg[0], b = rgba[j+1]-bg[1], c = rgba[j+2]-bg[2]; alpha[i] = a*a+b*b+c*c > BGTH*BGTH ? 255 : 0; } cutC = null; matte = "done"; paint(); }};
})();
