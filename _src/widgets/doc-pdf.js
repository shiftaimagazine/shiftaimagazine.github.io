// SHIFT AI 무료 도구 — 문서 → PDF 변환(워드 DOCX · 한글 HWP·HWPX · 엑셀 XLSX·CSV · 텍스트·마크다운).
// 워드·한글은 /assets/doc-text.js(SHIFT_DT)로 글·표·그림을 읽고, CSV 는 /assets/excel-csv.js(SHIFT_XL), 엑셀은 /assets/xlsx-look.js(SHIFT_XLOOK: 숫자 서식·색·테두리·합친 칸까지)로 읽는다.
// 읽은 내용을 /assets/doc-model.js(SHIFT_DM) 블록으로 바꾼 뒤 /assets/pdf-write.js(SHIFT_PDFW: pdf-lib + 프리텐다드)로 쪽을 새로 짜서 PDF 를 만든다.
// 첫 쪽 미리 보기는 /lib/pdfjs/(PDF.js, Apache-2.0). 파일은 이 브라우저 안에서만 처리하고 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("dpDrop")) return;
const MAXF = 20, MAXB = 200*1024*1024, MAXROWS = 20000, ZIP = "/lib/jszip/jszip.min.js";
const KIND = $("dpDrop").dataset.kind || "any";   // word | hwp | excel | any (페이지마다 안내만 다름)
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2600); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const DT = ()=>script("/assets/doc-text.js", ()=>!!window.SHIFT_DT).then(()=>window.SHIFT_DT);
const DM = ()=>script("/assets/doc-model.js", ()=>!!window.SHIFT_DM).then(()=>window.SHIFT_DM);
const XL = ()=>script("/assets/excel-csv.js", ()=>!!window.SHIFT_XL).then(()=>window.SHIFT_XL);
const LK = ()=>script("/assets/xlsx-look.js", ()=>!!window.SHIFT_XLOOK).then(()=>window.SHIFT_XLOOK);
const PW = ()=>script("/assets/pdf-write.js", ()=>!!window.SHIFT_PDFW).then(()=>window.SHIFT_PDFW);
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const val = n=>document.querySelector(`input[name=${n}]:checked`).value;
const ext = n=>((n||"").match(/\.([a-z0-9]+)$/i)||[])[1]?.toLowerCase() || "";
const OK = /\.(docx|hwp|hwpx|xlsx|xlsm|csv|tsv|txt|md|markdown)$/i;
const LBL = {docx:"워드", hwp:"한글", hwpx:"한글", xlsx:"엑셀", xlsm:"엑셀", csv:"CSV", tsv:"CSV", txt:"텍스트", md:"마크다운", markdown:"마크다운"};

// ---------- 그림: PNG·JPG 가 아니면(GIF·BMP·WebP) 브라우저로 PNG 로 바꾼다. EMF·WMF 등은 못 그려서 뺀다 ----------
async function fixImg(b){
  if(!b.data) return false;
  const e = b.ext==="jpeg" ? "jpg" : b.ext;
  if(e==="png" || e==="jpg"){ b.ext = e; return true; }
  if(!/^(gif|bmp|webp|tif|tiff)$/.test(e)) return false;
  try{
    const bm = await createImageBitmap(new Blob([b.data])), c = document.createElement("canvas");
    c.width = bm.width; c.height = bm.height; c.getContext("2d").drawImage(bm, 0, 0);
    const blob = await new Promise(ok=>c.toBlob(ok, "image/png"));
    b.data = new Uint8Array(await blob.arrayBuffer()); b.ext = "png"; return true;
  }catch(_){ return false; }
}

// ---------- 표 파일 → 블록 ----------
function sheetBlocks(XLm, sheets, many){
  const B = []; let rowsCut = 0, maxCols = 0;
  sheets.forEach((s, si)=>{
    let rows = s.rows.filter(r=>r && r.some(v=>!XLm.blank(v)));
    if(!rows.length) return;
    if(rows.length > MAXROWS){ rowsCut += rows.length - MAXROWS; rows = rows.slice(0, MAXROWS); }
    const n = Math.max(...rows.map(r=>r.length)); maxCols = Math.max(maxCols, n);
    // 숫자가 많은 열은 오른쪽 맞춤
    const align = Array.from({length:n}, (_,c)=>{ let num = 0, all = 0; rows.slice(1).forEach(r=>{ const v = r[c]; if(XLm.blank(v)) return; all++; if(typeof v==="number") num++; }); return all && num/all > 0.6 ? "right" : null; });
    const fmt = v=>XLm.show(v);   // 엑셀 숫자 서식(쉼표 등)은 읽지 않으므로 값 그대로
    if(B.length && $("dpSheetPage").checked) B.push({t:"pb"});
    if(many) B.push({t:"h", lv:2, rs:[{x:s.name}]});
    B.push({t:"tbl", align, head: $("dpHead").checked, rows: rows.map(r=>Array.from({length:n}, (_,c)=>[{x: fmt(r[c])}]))});
  });
  return {B, rowsCut, maxCols};
}

// ---------- 엑셀(.xlsx) → 블록: 칸 모양까지 ----------
const EM = (t, sz, b)=>{ let n = 0; for(const ch of t) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿＀-｠￠-￦]/.test(ch) ? .88 : /[0-9#$₩%+]/.test(ch) ? .6 : /[\s.,:;'|()\[\]il!-]/.test(ch) ? .3 : /[A-ZMW@&]/.test(ch) ? .68 : .55; return n*sz*(b ? 1.04 : 1); };
function lookSheet(s){   // 쓰는 범위 · 보이는 행·열 · 열 너비
  const at = (r, c)=>(s.rows[r]||[])[c], val = q=>q && q.x!=="", sty = q=>q && (q.X.bd || q.X.bg && q.X.bg!=="FFFFFF");
  let r0 = 1e9, c0 = 1e9, r1 = -1, c1 = -1, sr = -1, sc = -1, n = 0;
  s.rows.forEach((row, r)=>row && row.forEach((q, c)=>{ const v = val(q); if(!v && !sty(q)) return; r0 = Math.min(r0, r); c0 = Math.min(c0, c); if(v){ n++; r1 = Math.max(r1, r); c1 = Math.max(c1, c); } else { sr = Math.max(sr, r); sc = Math.max(sc, c); } }));
  if(!n) return null;
  r1 = Math.max(r1, Math.min(sr, r1 + 60)); c1 = Math.max(c1, Math.min(sc, c1 + 12));
  s.merges.forEach(m=>{ if(val(at(m[0], m[1]))){ if(m[2] - r1 < 60) r1 = Math.max(r1, m[2]); if(m[3] - c1 < 60) c1 = Math.max(c1, m[3]); } });
  if(s.area){ const [a, b, c, d] = s.area; let has = false; for(let r=a; r<=Math.min(c, s.rows.length) && !has; r++) if(s.rows[r]) has = s.rows[r].some((q, i)=>i>=b && i<=d && val(q));
    if(has) [r0, c0, r1, c1] = [a, b, Math.min(c, Math.max(r1, a)), Math.min(d, Math.max(c1, b))]; else s.area = null; }   // 인쇄 영역이 빈 곳이면 무시
  const used = new Set(); s.merges.forEach(m=>{ if(val(at(m[0], m[1])) || sty(at(m[0], m[1]))) for(let r=m[0]; r<=m[2] && r<=r1; r++) used.add(r); });
  const VR = [], VC = []; let gap = 0;
  for(let r=r0; r<=r1; r++){ if(s.hidR.has(r)) continue; const row = s.rows[r], full = used.has(r) || (row && row.some((q, c)=>c>=c0 && c<=c1 && (val(q) || sty(q)))); gap = full ? 0 : gap + 1; if(gap <= 2) VR.push(r); }
  while(VR.length && gap-- > 0) VR.pop();
  for(let c=c0; c<=c1; c++) if(!s.hidC.has(c)) VC.push(c);
  return {at, val, sty, VR, VC};
}
function lookBlocks(lk, sheets, o){   // o: {F: 글자 배율, W: {p, l} 세로·가로 본문 너비, ori, head, page}
  const L = sheets.map(s=>({s, u: lookSheet(s)})).filter(x=>x.u && x.u.VR.length && x.u.VC.length), note = new Set(); let land = o.ori==="land", maxCols = 0;
  for(const x of L){ const {s, u} = x; maxCols = Math.max(maxCols, u.VC.length); let bd = 0, st = 0;
    u.VR.forEach(r=>u.VC.forEach(c=>{ const q = u.at(r, c); if(!q) return; if(q.X.bd) bd++; if(q.X.bg && q.X.bg!=="FFFFFF" || q.rs || u.val(q) && (q.X.f.sz||11) >= 14) st++; }));
    x.bd = bd; x.plain = !bd && !st && !s.merges.length && !s.tables.length;
    // 합친 칸 → 보이는 칸 번호로
    const ri = new Map(u.VR.map((r,i)=>[r,i])), ci = new Map(u.VC.map((c,i)=>[c,i])); x.M = []; x.cov = new Map();
    s.merges.forEach(m=>{ const R = [], C = []; for(let r=m[0]; r<=m[2]; r++) if(ri.has(r)) R.push(ri.get(r)); for(let c=m[1]; c<=m[3]; c++) if(ci.has(c)) C.push(ci.get(c)); if(!R.length || !C.length) return; const g = {R, C, m}; x.M.push(g); R.forEach(r=>C.forEach(c=>x.cov.set(r*4096 + c, g))); });
    // 열 너비: 정해 둔 너비 + 숫자가 '####'이 되지 않게 넓힘. 옆 칸이 비어 있으면 글자가 넘어가게 둠(엑셀과 같음)
    x.w = u.VC.map(c=>s.cw[c] ?? s.dwp); x.over = new Map();
    u.VR.forEach((r, i)=>u.VC.forEach((c, j)=>{ const q = u.at(r, c); if(!u.val(q) || x.cov.has(i*4096 + j)) return; const need = Math.max(...q.x.split("\n").map(t=>EM(t, q.X.f.sz || 11, q.X.f.b))) + 7; if(need <= x.w[j]) return;
      if(q.k==="n" || q.k==="b"){ x.w[j] = Math.min(220, need); return; }
      if(!q.X.wr && !/^(center|right)$/.test(q.X.al||"")){ let e = j, t = x.w[j]; while(t < need && e+1 < u.VC.length && !u.val(u.at(r, u.VC[e+1])) && !x.cov.has(i*4096 + e+1)) t += x.w[++e]; if(e > j && (t >= need || e > j + 1)){ x.over.set(i*4096 + j, e - j + 1); return; } }
      if(!(c in s.cw)) x.w[j] = Math.max(x.w[j], Math.min(230, need)); }));
    x.tot = x.w.reduce((a,v)=>a+v, 0); if(o.ori==="auto" && (x.plain ? u.VC.length > 6 : s.land || x.tot*o.F > o.W.p*1.12)) x.land = true; else x.land = o.ori==="land"; if(x.land) land = true;
  }
  if(!o.page || L.length < 2) L.forEach(x=>{ x.land = land; });
  const F = o.F, B = [];
  L.forEach((x, li)=>{ const {s, u} = x, W = x.land ? o.W.l : o.W.p; if(li && o.page) B.push({t:"pb", land: x.land}); if(L.length > 1) B.push({t:"h", lv:2, rs:[{x:s.name}]});
    if(s.hidR.size || s.hidC.size) note.add("숨긴 행·열은 뺌"); if(s.area) note.add("엑셀에서 정한 인쇄 영역만 넣음"); if(s.dr) note.add("차트·그림은 넣지 못함"); if(s.cut) note.add(`${MAXROWS.toLocaleString()}줄이 넘어 뒤 ${s.cut.toLocaleString()}줄은 뺌`);
    const run = (t, f, col)=>t.split("\n").flatMap((l, i)=>[...(i ? [{br:1}] : []), {x:l, b:f.b, i:f.i, un:f.un, s:f.s, v:f.v||0, col: col || f.col || undefined}]);
    if(x.plain){
      const VR = u.VR.filter(r=>u.VC.some(c=>u.val(u.at(r, c)))), right = u.VC.map(c=>{ let n = 0, a = 0; VR.slice(1).forEach(r=>{ const q = u.at(r, c); if(u.val(q)){ a++; if(q.k==="n") n++; } }); return a && n/a > .6 ? "right" : null; });
      B.push({t:"tbl", align:right, head:o.head, rows: VR.map(r=>u.VC.map(c=>{ const q = u.at(r, c); return u.val(q) ? run(q.x.trim(), q.X.f, q.col) : [{x:""}]; }))}); return; }
    // 아주 넓은 표는 열을 나눠 여러 쪽에(첫 열 · 틀 고정 열은 되풀이)
    let parts = [u.VC.map((_, j)=>j)];
    if(W/(x.tot*F) < .5 && u.VC.length > 6){ const k = Math.min(3, Math.max(1, u.VC.filter(c=>c < (s.fc||0)).length)), keep = parts[0].slice(0, k), kw = keep.reduce((a,j)=>a + x.w[j], 0), cap = W/F/.72; parts = []; let cur = keep.slice(), t = kw;
      for(let j=k; j<u.VC.length; j++){ if(t + x.w[j] > cap && cur.length > k){ parts.push(cur); cur = keep.slice(); t = kw; } cur.push(j); t += x.w[j]; } parts.push(cur); if(parts.length > 1) note.add(`열이 많아 ${parts.length}부분으로 나눠 넣음`); }
    const wide = Math.max(...parts.map(P=>P.reduce((a,j)=>a + x.w[j], 0))), f = Math.min(1, W/(wide*F))*F, inTbl = (r, c)=>s.tables.find(t=>r>=t[0] && r<=t[2] && c>=t[1] && c<=t[3]);
    // 되풀이할 머리 줄: 인쇄 제목 → 틀 고정 → '표' 머리 → 굵거나 칠한 첫 줄
    let hd = 0; if(o.head){ const upto = r=>u.VR.filter(v=>v<=r).length;
      if(s.titles) hd = upto(s.titles[1]); else if(s.fr) hd = upto(s.fr - 1); else if(s.tables.length) hd = upto(s.tables[0][0]);
      else for(let i=0; i<Math.min(6, u.VR.length-1); i++){ const q = u.VC.map(c=>u.at(u.VR[i], c)).filter(u.val); if(q.length>1 && q.every(v=>v.X.f.b || v.X.bg)){ hd = i + 1; break; } } if(hd > 8) hd = 0; }
    parts.forEach((P, pi)=>{ if(pi) B.push({t:"pb"}); const pos = new Map(P.map((j,k)=>[j,k])), cells = [], done = new Set();
      u.VR.forEach((r, i)=>{ const many = u.VC.filter(c=>u.val(u.at(r, c))).length > 1; let skip = 0;
        P.forEach((j, k)=>{ if(skip){ skip--; return; } const c = u.VC[j], g = x.cov.get(i*4096 + j); let q = u.at(r, c), rs = 1, cs = 1, bd = q && q.X.bd;
          if(g){ if(done.has(g)) return; done.add(g); const [a, b0, a1, b1] = g.m, C = g.C.filter(v=>pos.has(v)); rs = g.R.length; cs = 1; while(C.includes(P[k+cs])) cs++; q = u.at(a, b0) || q;
            const ed = (r2, c2, d)=>{ const z = u.at(r2, c2); return z && z.X.bd && z.X.bd[d] || null; }; bd = [ed(a, b0, 0) || ed(a, b1, 0), ed(a, b1, 1) || ed(a1, b1, 1), ed(a1, b0, 2) || ed(a1, b1, 2), ed(a, b0, 3) || ed(a1, b0, 3)]; }
          else if(x.over.has(i*4096 + j)){ const e = x.over.get(i*4096 + j); while(cs < e && pos.has(P[k]+cs) && P[k+cs]===j+cs) cs++; skip = cs - 1; if(bd && cs > 1){ const z = u.at(r, u.VC[j+cs-1]); bd = [bd[0], z && z.X.bd && z.X.bd[1], bd[2], bd[3]]; } }
          const t = inTbl(r, c), th = t && r===t[0], v = u.val(q), X = q ? q.X : {f:{}}; let bg = X.bg && X.bg!=="FFFFFF" ? X.bg : null; if(th && !bg) bg = "E9ECF1";
          if(!bd && (t || !x.bd && many && (v || !bg))) bd = Array(4).fill({w:.4, c:"D0D3D8"});
          if(!v && !bg && !bd){ return; }
          const fs = z=>Math.max(4.5, (z || 11)*f), rr = v ? (q.rs ? q.rs.flatMap(a=>run(a.x, a.f || X.f, q.col).map(y=>({...y, sz: fs((a.f||{}).sz || X.f.sz)}))) : run(q.x.replace(/^ +| +$/g, ""), th ? {...X.f, b:1} : X.f, q.col).map(y=>({...y, sz: fs(X.f.sz)}))) : [];
          const al = /^(center|centerContinuous|distributed)$/.test(X.al||"") ? "center" : X.al==="right" ? "right" : X.al==="left" || X.al==="justify" || X.al==="fill" ? "left" : !v ? null : q.k==="n" ? "right" : q.k==="b" ? "center" : "left";
          cells.push({r:i, c:k, rs, cs, bg, bd, nw: !X.wr && v && !/\n/.test(q.x), va: X.va==="top" ? null : X.va==="center" || X.va==="distributed" || X.va==="justify" ? "center" : "bottom", bl: v ? [{t:"p", rich:1, al, il: X.ind && al==="left" ? X.ind*8*f : 0, rs: rr}] : []}); }); });
      B.push({t:"tbl", rich:{nr:u.VR.length, nc:P.length, cells, w: P.map(j=>x.w[j]*f), mh: u.VR.map(r=>(s.ht[r] || 15)*f), hd, grid:1}}); }); });
  return {B, land: !!(L[0] && L[0].land), maxCols, note:[...note]};
}

// ---------- 한 파일 바꾸기 ----------
async function convert(f){
  const e = ext(f.name), size = {s:9.5, m:10.5, l:12}[val("dpSize")], imgOn = $("dpImg").checked;
  let B = [], note = [], land = val("dpOri")==="land", tableSize, meta = {}, kk;
  const dm = await DM();
  if(e==="docx" || e==="hwp" || e==="hwpx"){
    const dt = await DT(), buf = await f.file.arrayBuffer();
    let r;
    try{ r = await dt.parse(f.name, buf, {notes:true, hf:false, memo:false, img: imgOn, imgData: imgOn, fill:true, rich:true}); }
    catch(err){ throw new Error(toolErr(err, "파일을 읽지 못했습니다.")); }
    let lost = 0;
    for(const b of dt.imgs(r.blocks)) if(!(await fixImg(b))){ lost++; b.data = null; }
    B = dm.fromDT(r.blocks);
    if(r.notes && r.notes.length){ B.push({t:"hr"}); r.notes.forEach((t,i)=>B.push({t:"p", rich:1, il:12, fi:-12, lh:1.4, sa:2, rs:[{x:`${i+1}) ${t}`, rz: 0.86}]})); }
    if(imgOn && lost) note.push(`그림 ${lost}개는 넣지 못함(도형 · 차트 · WMF·EMF 그림 · 바깥 파일에 연결된 그림)`);
    if(!B.some(b=>!b.blank && b.t!=="pb")) throw new Error("문서에서 글을 찾지 못했습니다. 글이 그림으로만 된 문서일 수 있습니다.");
    while(B.length && (B[B.length-1].blank || B[B.length-1].t==="pb")) B.pop();   // 끝의 빈 줄·쪽 나눔 때문에 빈 쪽이 생기지 않게
    meta = r.meta || {}; if(val("dpOri")==="auto" && meta.land) land = true;
  } else if(/^(xlsx|xlsm|csv|tsv)$/.test(e) || (e==="txt" && KIND==="excel")){
    const xl = await XL(), buf = await f.file.arrayBuffer(), u4 = new Uint8Array(buf.slice(0, 4)), sz = n=>n > 14 ? 6.5 : n > 10 ? 7.5 : n > 6 ? 8.5 : 9.5;
    if(u4[0]===0x50 && u4[1]===0x4B){   // 엑셀 파일: 숫자 서식·색·테두리·합친 칸까지
      const lk = await LK(); await script(ZIP, ()=>!!window.JSZip); let sh;
      try{ sh = await lk.read(buf, window.JSZip, MAXROWS); }catch(err){ throw new Error("파일을 열지 못했습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다."); }
      const mm = (val("dpMargin")==="narrow" ? 12 : 20)*72/25.4, S = lookBlocks(lk, sh, {F: size/10.5, W:{p: 595.28 - mm*2, l: 841.89 - mm*2}, ori: val("dpOri"), head: $("dpHead").checked, page: $("dpSheetPage").checked});
      B = S.B; if(!B.length) throw new Error("빈 표입니다."); land = S.land; tableSize = sz(S.maxCols); kk = 1; note.push(...S.note);
    } else {
    const r = await xl.readAny(f.file), many = r.sheets.filter(s=>s.rows.some(x=>x && x.some(v=>!xl.blank(v)))).length > 1;
    const S = sheetBlocks(xl, r.sheets, many);
    B = S.B; if(!B.length) throw new Error("빈 표입니다.");
    if(val("dpOri")==="auto") land = S.maxCols > 6;
    tableSize = S.maxCols > 14 ? 6.5 : S.maxCols > 10 ? 7.5 : S.maxCols > 6 ? 8.5 : 9.5;
    if(S.rowsCut) note.push(`${MAXROWS.toLocaleString()}줄이 넘어 뒤 ${S.rowsCut.toLocaleString()}줄은 뺌`);
    if(S.maxCols > 16) note.push(`열이 ${S.maxCols}개라 글자가 작습니다`);
    }
  } else {
    const text = await f.file.text();
    if(e==="md" || e==="markdown") B = await dm.fromMd(text, {cite:false, emoji:false});
    else B = text.replace(/\r\n?/g, "\n").split(/\n{2,}/).filter(x=>x.trim()).map(x=>({t:"p", rs: x.split("\n").flatMap((l,i)=>i ? [{br:1},{x:l}] : [{x:l}])}));
    if(!B.length) throw new Error("빈 파일입니다.");
  }
  const pw = await PW();
  const out = await pw.make(B, {size, landscape: land, title: f.name.replace(/\.[^.]+$/,""), tableSize, margin: val("dpMargin")==="narrow" ? 12 : 20, hdr: meta.hdr, ftr: meta.ftr, k: kk});
  if(out.missing) note.push(`글꼴에 없는 글자 ${out.missing}개(이모지 등)는 빠짐`);
  if(out.skipped) note.push(`그림 ${out.skipped}개는 넣지 못함`);
  return {blob: new Blob([out.bytes], {type:"application/pdf"}), pages: out.pages, note: note.join(" · ")};
}

// ---------- 첫 쪽 미리 보기 ----------
let pdfjs = null;
async function thumb(blob){
  try{
    if(!pdfjs){ pdfjs = await import("/lib/pdfjs/pdf.min.js"); pdfjs.GlobalWorkerOptions.workerSrc = "/lib/pdfjs/pdf.worker.min.js"; }
    const doc = await pdfjs.getDocument({data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported:false}).promise;
    const pg = await doc.getPage(1), v = pg.getViewport({scale:1}), k = 160/v.width, vp = pg.getViewport({scale:k});
    const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await pg.render({canvasContext: c.getContext("2d"), viewport: vp}).promise; doc.destroy();
    const b = await new Promise(ok=>c.toBlob(ok, "image/png")); return URL.createObjectURL(b);
  }catch(_){ return ""; }
}

// ---------- 화면 ----------
const files = [];   // {file, name, size, out:{blob,url,pages,note,name,img}, err}
let gen = 0, busy = false;
async function runAll(){
  const my = ++gen; busy = true; draw();
  for(const f of files){
    if(my!==gen) return;
    if(f.out || f.err) continue;
    try{ const r = await convert(f); if(my!==gen) return; r.name = f.name.replace(/\.[^.]+$/,"") + ".pdf"; r.url = URL.createObjectURL(r.blob); r.img = await thumb(r.blob); f.out = r; }
    catch(e){ f.err = toolErr(e, "바꾸지 못했습니다."); }
    draw();
  }
  if(my!==gen) return;
  busy = false; draw();
}
const reset = ()=>{ files.forEach(f=>{ if(f.out){ URL.revokeObjectURL(f.out.url); f.out.img && URL.revokeObjectURL(f.out.img); } f.out = null; if(f.err && !f.hard) f.err = null; }); };
let rt; const rerun = ()=>{ clearTimeout(rt); rt = setTimeout(()=>{ reset(); runAll(); }, 120); };
function draw(){
  $("dpList").innerHTML = files.map(f=>{
    const k = LBL[ext(f.name)] || "";
    if(f.err) return `<div class="hitem bad"><div class="hthumb dpic">!</div><div><b>${esc(f.name)}</b><span>${esc(f.err)}</span></div></div>`;
    if(!f.out) return `<div class="hitem wait"><div class="hthumb"></div><div><b>${esc(f.name)}</b><span>${busy ? "PDF로 바꾸는 중…" : "기다리는 중"}</span></div></div>`;
    const o = f.out;
    return `<div class="hitem dpitem">${o.img ? `<a href="${o.url}" target="_blank" rel="noopener" title="새 창에서 PDF 보기"><img class="hthumb dpthumb" src="${o.img}" alt="${esc(o.name)} 첫 쪽"></a>` : `<div class="hthumb dpic">PDF</div>`}<div><b>${esc(o.name)}</b><span>${k} → PDF · ${o.pages}쪽 · ${kb(o.blob.size)}${o.note ? " · " + esc(o.note) : ""}</span></div><a class="ghost" href="${o.url}" download="${esc(o.name)}" data-ev="tool-done:${location.pathname}">내려받기</a></div>`;
  }).join("");
  const n = files.filter(f=>f.out).length;
  $("dpZip").hidden = n<2; $("dpZip").disabled = busy; $("dpZip").textContent = `${n}개 모두 ZIP으로 내려받기`;
  $("dpClear").hidden = !files.length;
  $("dpStatus").textContent = !files.length ? "파일을 넣으면 바로 PDF로 바꿉니다." : busy ? "PDF로 바꾸는 중…" : !n ? "바꾸지 못했습니다. 목록에 적힌 이유를 확인하세요." : `${n}개를 PDF로 바꿨습니다.${files.length>n ? ` ${files.length-n}개는 바꾸지 못했습니다.` : ""}`;
}
function add(list){
  let bad = 0;
  for(const f of list){
    if(!f) continue;
    if(!OK.test(f.name||"")){ bad++; continue; }
    if(files.length >= MAXF){ toast(`한 번에 ${MAXF}개까지 넣을 수 있습니다`); break; }
    const it = {file:f, name:f.name, size:f.size};
    if(f.size > MAXB){ it.err = "파일이 너무 큽니다(200MB까지)."; it.hard = 1; }
    files.push(it);
  }
  if(bad) toast(/\.(doc|xls|ppt|pptx)$/i.test([...list].map(f=>f.name).join(" ")) ? "옛 형식(.doc·.xls)과 PPT는 아직 바꾸지 못합니다" : "워드·한글·엑셀·CSV·텍스트 파일만 넣을 수 있습니다");
  runAll();
}
$("dpFile").addEventListener("change", e=>{ add(e.target.files); e.target.value = ""; });
const drop = $("dpDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>add(e.dataTransfer.files));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("dpFile").click(); } });
["dpSize","dpOri","dpMargin"].forEach(n=>document.querySelectorAll(`input[name=${n}]`).forEach(r=>r.addEventListener("change", rerun)));
["dpImg","dpSheetPage","dpHead"].forEach(id=>$(id) && $(id).addEventListener("change", rerun));
$("dpClear").addEventListener("click", ()=>{ gen++; busy = false; reset(); files.length = 0; draw(); });
$("dpZip").addEventListener("click", async ()=>{
  const outs = files.filter(f=>f.out).map(f=>f.out); if(!outs.length) return;
  $("dpZip").disabled = true;
  try{
    await script(ZIP, ()=>!!window.JSZip); const z = new window.JSZip(), used = {};
    outs.forEach(o=>{ let n = o.name, k = 2; while(used[n]) n = o.name.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, o.blob); });
    const b = await z.generateAsync({type:"blob"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "PDF변환.zip"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
  }catch(_){ toast("ZIP 파일을 만들지 못했습니다. 하나씩 내려받아 주세요."); }
  finally{ draw(); }
});
// 견본: 엑셀 페이지는 매출 표 CSV, 나머지는 보고서 워드 파일을 이 자리에서 만들어 넣는다
$("dpSample").addEventListener("click", async ()=>{
  try{
    if(KIND==="excel"){
      const t = "날짜,지점,품목,수량,단가,매출\n2026-12-01,강남점,아메리카노,128,4500,576000\n2026-12-01,강남점,라테,86,5000,430000\n2026-12-01,홍대점,아메리카노,142,4500,639000\n2026-12-01,홍대점,라테,95,5000,475000\n2026-12-02,강남점,아메리카노,131,4500,589500\n2026-12-02,강남점,라테,90,5000,450000\n2026-12-02,홍대점,아메리카노,150,4500,675000\n2026-12-02,홍대점,라테,99,5000,495000\n";
      add([new File([new TextEncoder().encode(t)], "12월-매출-견본.csv", {type:"text/csv"})]); return;
    }
    const dm = await DM();
    const B = await dm.fromMd("# 2026년 4분기 업무 보고\n\n## 1. 주요 성과\n\n- 신규 고객 **1,240명** 확보(목표 대비 112%)\n- 고객 문의 응답 시간 평균 4시간 → 1.5시간\n- 사내 문서 양식 12종 정리\n\n## 2. 분기별 매출\n\n| 분기 | 매출(만 원) | 전 분기 대비 |\n|---|---:|---:|\n| 1분기 | 8,200 | - |\n| 2분기 | 9,050 | +10.4% |\n| 3분기 | 9,610 | +6.2% |\n| 4분기 | 10,480 | +9.1% |\n\n## 3. 다음 분기 계획\n\n1. 상담 챗봇 시범 운영(1월)\n2. 고객 만족도 조사(2월)\n3. 문서 양식 전자 결재 연동(3월)\n\n> 세부 일정은 1월 첫 주 회의에서 정합니다.", {});
    const blob = await dm.docxBlob(B, {font:"gothic", size:11, title:"4분기 업무 보고"});
    add([new File([blob], "4분기-업무보고-견본.docx", {type: blob.type})]);
  }catch(e){ toast(toolErr(e, "견본을 만들지 못했습니다")); }
});
if(location.hash.startsWith("#bot")) window.__dp = {files:()=>files.map(f=>({name:f.name, err:f.err, out: f.out && {name:f.out.name, pages:f.out.pages, size:f.out.blob.size, note:f.out.note}})), busy:()=>busy, blob:i=>files[i].out.blob};
draw();
})();
