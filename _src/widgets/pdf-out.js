// SHIFT AI 무료 도구 — PDF → 워드(DOCX) · 엑셀(XLSX) · 파워포인트(PPTX) 변환.
// PDF 는 /lib/pdfjs/(PDF.js, Apache-2.0)로 이 브라우저 안에서 읽는다. 글자 조각의 자리(x·y·크기)로 줄·문단·제목·표를 다시 짓고,
// 워드는 /assets/doc-model.js(SHIFT_DM), 엑셀은 /assets/excel-csv.js(SHIFT_XL)의 쓰기로, 파워포인트는 여기서 직접(JSZip, MIT) 만든다.
// '쪽 모양 그대로'는 쪽마다 그림(JPEG)으로 그려 넣는다. 파일은 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("poDrop")) return;
const MAXF = 10, MAXB = 200*1024*1024, MAXP = 300, ZIP = "/lib/jszip/jszip.min.js";
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2600); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const DM = ()=>script("/assets/doc-model.js", ()=>!!window.SHIFT_DM).then(()=>window.SHIFT_DM);
const XL = ()=>script("/assets/excel-csv.js", ()=>!!window.SHIFT_XL).then(()=>window.SHIFT_XL);
const zipLib = ()=>script(ZIP, ()=>!!window.JSZip).then(()=>window.JSZip);
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const val = n=>document.querySelector(`input[name=${n}]:checked`).value;
const target = ()=>val("poTo");
let lib = null;
async function pdfjs(){ if(lib) return lib; lib = await import("/lib/pdfjs/pdf.min.js"); lib.GlobalWorkerOptions.workerSrc = "/lib/pdfjs/pdf.worker.min.js"; return lib; }

// ---------- 쪽 읽기: 글자 조각 → 줄(조각 사이가 넓으면 칸) ----------
// 줄: {y, x0, x1, sz, cells:[{x0, x1, s}], t}
async function readPage(L, pg){
  const vp = pg.getViewport({scale:1}), tc = await pg.getTextContent();
  const it = [];
  for(const t of tc.items){
    if(!("str" in t) || !t.str) continue;
    const m = L.Util.transform(vp.transform, t.transform), sz = Math.hypot(m[2], m[3]) || 10;
    if(Math.abs(m[1]) > Math.abs(m[0])*0.2) continue;   // 세로로 돌린 글자(도장·여백 표시)는 뺀다
    const w = (t.width || 0) * (vp.scale || 1);
    it.push({x0: m[4], x1: m[4] + w, y: m[5], sz, s: t.str.replace(/[\uF0B7\uF0A7\uF0D8]/g, "•")});   // 워드 글머리표(Symbol·Wingdings 글꼴 자리)는 •로
  }
  it.sort((a,b)=>a.y - b.y || a.x0 - b.x0);
  const rows = [];
  for(const t of it){
    if(!t.s.trim() && !rows.length) continue;
    let r = null;
    for(let k = rows.length-1; k >= 0 && k >= rows.length-4; k--){ const q = rows[k]; if(Math.abs(q.y - t.y) < Math.min(q.sz, t.sz)*0.5){ r = q; break; } }
    if(!r){ r = {y: t.y, sz: t.sz, it: []}; rows.push(r); }
    r.sz = Math.max(r.sz, t.sz); r.it.push(t);
  }
  const lines = [];
  for(const r of rows){
    r.it.sort((a,b)=>a.x0 - b.x0);
    const cells = []; let c = null;
    for(const t of r.it){
      if(!t.s.trim()){ if(c) c.sp = true; continue; }
      const gap = c ? t.x0 - c.x1 : 0;
      if(!c || gap > r.sz*0.8){ c = {x0: t.x0, x1: t.x1, s: t.s}; cells.push(c); }
      else { c.s += (gap > r.sz*0.18 || c.sp) && !/\s$/.test(c.s) && !/^\s/.test(t.s) ? " " + t.s : t.s; c.x1 = Math.max(c.x1, t.x1); }
      c.sp = false;
    }
    cells.forEach(c=>c.s = c.s.replace(/\s+/g, " ").trim());
    const cs = cells.filter(c=>c.s);
    if(!cs.length) continue;
    // 글머리표만 따로 떨어진 칸(• 다음 탭)은 뒤 글과 한 칸으로: 목록이 표로 잘못 묶이지 않게
    if(cs.length >= 2 && /^[•◦▪●○■□◆◇▶▷►✓✔※·]$/.test(cs[0].s)){ cs[1].s = cs[0].s + " " + cs[1].s; cs[1].x0 = cs[0].x0; cs.shift(); }
    lines.push({y: r.y, sz: r.sz, x0: cs[0].x0, x1: cs[cs.length-1].x1, cells: cs, t: cs.map(c=>c.s).join(" ")});
  }
  return {w: vp.width, h: vp.height, lines, chars: it.reduce((s,t)=>s + t.s.trim().length, 0)};
}

// 쪽마다 같은 자리에 되풀이되는 머리말·꼬리말·쪽 번호는 뺀다
const norm = s=>s.replace(/\d+/g, "#").replace(/\s/g, "");
function dropRepeats(P){
  const cnt = new Map(), edge = (p, l)=>l.y < p.h*0.09 || l.y > p.h*0.91;
  if(P.length >= 3) P.forEach(p=>{ const seen = new Set(); p.lines.forEach(l=>{ if(!edge(p,l)) return; const k = norm(l.t); if(!seen.has(k)){ seen.add(k); cnt.set(k, (cnt.get(k)||0) + 1); } }); });
  P.forEach(p=>{ p.lines = p.lines.filter(l=>{
    if(edge(p,l) && /^[-–—(\[]?\s*(?:p\.?\s*)?\d{1,4}\s*(?:\/\s*\d{1,4})?\s*(?:쪽|페이지)?\s*[-–—)\]]?$/i.test(l.t)) return false;
    return !(P.length >= 3 && edge(p,l) && (cnt.get(norm(l.t))||0) >= Math.max(3, P.length*0.5));
  }); });
}

// 표 찾기: 칸이 둘 이상인 줄이 3줄 넘게 이어지면, 칸 자리(세로 빈 띠)로 열을 나눈다
function columnsOf(lines, pw){
  // 칸 수가 가장 많은 줄이 절반 넘으면 그 줄들의 칸 순서로 열을 잡는다
  // (머리 줄은 왼쪽 맞춤, 숫자는 오른쪽 맞춤이라 세로 빈 띠가 어긋나도 열이 한 칸씩 밀리지 않게)
  const k = Math.max(...lines.map(l=>l.cells.length)), full = lines.filter(l=>l.cells.length===k);
  if(k >= 2 && full.length*2 > lines.length){
    const cols = Array.from({length:k}, (_,i)=>[Math.min(...full.map(l=>l.cells[i].x0)), Math.max(...full.map(l=>l.cells[i].x1))]);
    if(cols.every((c,i)=>!i || c[0] >= cols[i-1][1] - 2)){ cols.byIdx = true; return cols; }
  }
  const iv = [];
  lines.forEach(l=>l.cells.forEach(c=>{ if(c.x1 - c.x0 < pw*0.45) iv.push([c.x0, c.x1]); }));
  iv.sort((a,b)=>a[0]-b[0]);
  const cols = [];
  for(const [a,b] of iv){ const last = cols[cols.length-1]; if(last && a <= last[1] + 2) last[1] = Math.max(last[1], b); else cols.push([a,b]); }
  return cols;
}
function toRows(lines, cols){
  return lines.map(l=>{
    if(cols.byIdx && l.cells.length===cols.length) return l.cells.map(c=>c.s);
    const row = Array(cols.length).fill("");
    l.cells.forEach(c=>{ const mid = (c.x0 + c.x1)/2; let k = cols.findIndex(([a,b])=>mid >= a - 2 && mid <= b + 2);
      if(k < 0){ let best = 1e9; cols.forEach(([a,b],i)=>{ const d = Math.min(Math.abs(mid-a), Math.abs(mid-b)); if(d < best){ best = d; k = i; } }); }
      row[k] = row[k] ? row[k] + " " + c.s : c.s; });
    return row;
  });
}
function tableRuns(lines){   // [{a, b}] lines[a..b) 가 표
  const R = []; let a = -1;
  const multi = l=>l.cells.length >= 2;
  for(let i=0;i<=lines.length;i++){
    const ok = i < lines.length && multi(lines[i]) && (a < 0 || lines[i].y - lines[i-1].y < lines[i].sz*3.2);
    if(ok){ if(a < 0) a = i; } else { if(a >= 0 && i - a >= 3) R.push({a, b:i}); a = i < lines.length && multi(lines[i]) ? i : -1; }
  }
  return R;
}

// ---------- 워드: 줄 → 제목·문단·표 ----------
const BUL = /^([•◦▪▫●○■□◆◇▶▷►✓✔※\-–*·]|\(?\d{1,3}[.)]|[①-⑳]|[가-하][.)]|\([가-하]\)|[ⅰ-ⅹⅠ-Ⅹ][.)]?|[a-zA-Z][.)])\s/;
function toBlocks(P, keepPages){
  const all = P.flatMap(p=>p.lines.map(l=>({l, n: l.t.length})));
  const hist = new Map(); all.forEach(({l,n})=>{ const k = Math.round(l.sz*2)/2; hist.set(k, (hist.get(k)||0) + n); });
  const body = [...hist.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0] || 10;
  const B = [];
  P.forEach((p, pi)=>{
    if(pi && keepPages) B.push({t:"pb"});
    const lines = p.lines, runs = tableRuns(lines), left = Math.min(...lines.map(l=>l.x0)), right = Math.max(...lines.map(l=>l.x1));
    let cur = null;
    const flush = ()=>{ if(cur){ B.push(cur); cur = null; } };
    for(let i=0;i<lines.length;i++){
      const run = runs.find(r=>r.a===i);
      if(run){
        flush();
        const L = lines.slice(run.a, run.b), cols = columnsOf(L, p.w);
        if(cols.length >= 2){ B.push({t:"tbl", align: Array(cols.length).fill(null), rows: toRows(L, cols).map(r=>r.map(x=>[{x}]))}); i = run.b - 1; continue; }
      }
      const l = lines[i], prev = lines[i-1], r = l.sz/body;
      if(r >= 1.25 && l.t.length <= 80){
        flush(); const lv = r >= 1.75 ? 1 : r >= 1.4 ? 2 : 3;
        const last = B[B.length-1];
        if(last && last.t==="h" && last.lv===lv && prev && l.y - prev.y < l.sz*1.6) last.rs[0].x += " " + l.t; else B.push({t:"h", lv, rs:[{x:l.t}]});
        continue;
      }
      const ind = Math.max(0, Math.min(6, Math.round((l.x0 - left)/(body*2))));
      const gap = prev ? l.y - prev.y : 0;
      const newPara = !cur || BUL.test(l.t) || gap > Math.max(l.sz, prev.sz)*1.75 || gap < 0 ||
        (prev && prev.x1 < right - body*4) || Math.abs(l.x0 - (cur.x0 ?? l.x0)) > body*1.2 && !(cur.first && l.x0 < cur.x0);
      if(newPara){ flush(); cur = {t:"p", ind, rs:[{x:l.t}], x0:l.x0, first:true}; }
      else { const t = cur.rs[0].x; cur.rs[0].x = /[A-Za-z]-$/.test(t) ? t.slice(0,-1) + l.t : t + " " + l.t; if(cur.first){ cur.first = false; cur.x0 = l.x0; } }
    }
    flush();
  });
  B.forEach(b=>{ delete b.x0; delete b.first; });
  return B;
}

// ---------- 엑셀: 쪽마다 줄 → 열 ----------
const numOf = s=>{ const t = s.replace(/\s/g, ""); if(!/^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(t) || /^[-+]?0\d/.test(t)) return s; const n = +t.replace(/,/g, ""); return Number.isFinite(n) && Math.abs(n) < 1e15 ? n : s; };
function toSheets(P, perPage){
  const sheets = [];
  const one = {name:"PDF 표", rows:[]}; let head = "";
  P.forEach((p, pi)=>{
    const L = p.lines; if(!L.length) return;
    // 표(칸 둘 이상인 줄이 이어진 곳)만 열로 나누고, 표 밖 제목·문단은 A열에 한 줄로
    const runs = tableRuns(L), inRun = new Set(); runs.forEach(r=>{ for(let i=r.a;i<r.b;i++) inRun.add(i); });
    const T = L.filter((_,i)=>inRun.has(i)), cols = T.length ? columnsOf(T, p.w) : [];
    const tr = cols.length >= 2 ? toRows(T, cols) : null; let k = 0;
    let rows = L.map((l,i)=>inRun.has(i) && tr ? tr[k++] : [l.t]);
    rows = rows.map(r=>r.map(numOf));
    if(perPage){ sheets.push({name:`${pi+1}쪽`, rows}); return; }
    // 쪽마다 되풀이되는 표 머리 줄은 처음 한 번만
    const key = r=>r.map(x=>String(x).replace(/\s/g,"")).join("|");
    if(!head){ const h = rows.find(r=>r.filter(x=>x!=="").length >= 2); if(h) head = key(h); }
    else rows = rows.filter(r=>key(r)!==head);
    one.rows.push(...rows);
  });
  if(!perPage) sheets.push(one);
  return sheets.filter(s=>s.rows.length);
}

// ---------- 쪽 그림 ----------
async function renderJpeg(pg, scale){
  const vp = pg.getViewport({scale}), c = document.createElement("canvas");
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0,0,c.width,c.height);
  await pg.render({canvasContext: g, viewport: vp}).promise;
  const b = await new Promise(ok=>c.toBlob(ok, "image/jpeg", 0.86));
  const out = {data: new Uint8Array(await b.arrayBuffer()), ext:"jpg", w: c.width, h: c.height};
  c.width = c.height = 0; return out;
}

// ---------- 파워포인트(.pptx) 쓰기: 쪽마다 그림 한 장 ----------
const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = t=>`http://schemas.openxmlformats.org/officeDocument/2006/relationships/${t}`;
const rels = L=>XH + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${L.map(([id,t,tg])=>`<Relationship Id="${id}" Type="${REL(t)}" Target="${tg}"/>`).join("")}</Relationships>`;
const xe = s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const THEME = XH + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="SHIFT"><a:themeElements><a:clrScheme name="SHIFT"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F1F1F"/></a:dk2><a:lt2><a:srgbClr val="F2F2F2"/></a:lt2><a:accent1><a:srgbClr val="E5322D"/></a:accent1><a:accent2><a:srgbClr val="2F6FDB"/></a:accent2><a:accent3><a:srgbClr val="7F7F7F"/></a:accent3><a:accent4><a:srgbClr val="F2A33A"/></a:accent4><a:accent5><a:srgbClr val="3BA55C"/></a:accent5><a:accent6><a:srgbClr val="8E5BD9"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="SHIFT"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="SHIFT"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
const SPTREE = inner=>`<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${inner}</p:spTree></p:cSld>`;
async function pptxBlob(imgs, title){
  const JSZip = await zipLib(), z = new JSZip();
  // 슬라이드 크기: 첫 쪽 비율대로
  const f = imgs[0], tall = f.h > f.w, CX = tall ? Math.round(10692000 * f.w / f.h) : 12192000, CY = tall ? 10692000 : Math.round(CX * f.h / f.w);   // 가로 쪽은 너비 33.87cm, 세로 쪽은 높이 29.7cm(A4)
  z.file("[Content_Types].xml", XH + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${imgs.map((_,i)=>`<Override PartName="/ppt/slides/slide${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`);
  z.file("_rels/.rels", XH + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL("officeDocument")}" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  z.file("docProps/core.xml", XH + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xe(title)}</dc:title><dc:creator>SHIFT AI 무료 도구</dc:creator></cp:coreProperties>`);
  z.file("ppt/presentation.xml", XH + `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${imgs.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+10}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${CX}" cy="${CY}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  z.file("ppt/_rels/presentation.xml.rels", rels([["rId1","slideMaster","slideMasters/slideMaster1.xml"],["rId2","theme","theme/theme1.xml"], ...imgs.map((_,i)=>[`rId${i+10}`,"slide",`slides/slide${i+1}.xml`])]));
  z.file("ppt/theme/theme1.xml", THEME);
  z.file("ppt/slideMasters/slideMaster1.xml", XH + `<p:sldMaster ${NS}>${SPTREE("")}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`);
  z.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["rId1","slideLayout","../slideLayouts/slideLayout1.xml"],["rId2","theme","../theme/theme1.xml"]]));
  z.file("ppt/slideLayouts/slideLayout1.xml", XH + `<p:sldLayout ${NS} type="blank" preserve="1">${SPTREE("").replace("<p:cSld>", '<p:cSld name="빈 화면">')}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  z.file("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([["rId1","slideMaster","../slideMasters/slideMaster1.xml"]]));
  imgs.forEach((im, i)=>{
    const k = Math.min(CX/im.w, CY/im.h), cx = Math.round(im.w*k), cy = Math.round(im.h*k), x = Math.round((CX-cx)/2), y = Math.round((CY-cy)/2);
    z.file(`ppt/media/page${i+1}.jpg`, im.data);
    z.file(`ppt/slides/slide${i+1}.xml`, XH + `<p:sld ${NS}>${SPTREE(`<p:pic><p:nvPicPr><p:cNvPr id="2" name="쪽 ${i+1}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`)}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    z.file(`ppt/slides/_rels/slide${i+1}.xml.rels`, rels([["rId1","slideLayout","../slideLayouts/slideLayout1.xml"],["rId2","image",`../media/page${i+1}.jpg`]]));
  });
  return z.generateAsync({type:"blob", mimeType:"application/vnd.openxmlformats-officedocument.presentationml.presentation"});
}

// ---------- 한 파일 바꾸기 ----------
async function convert(f, prog){
  const L = await pdfjs(), to = target(), mode = val("poMode");
  let doc;
  try{ doc = await L.getDocument({data: new Uint8Array(await f.file.arrayBuffer()), isEvalSupported:false, cMapUrl:"/lib/pdfjs/cmaps/", cMapPacked:true, useSystemFonts:false, disableFontFace:true}).promise; }
  catch(e){ throw new Error(e && e.name==="PasswordException" ? "암호가 걸린 PDF는 열 수 없습니다. 암호를 푼 사본을 넣어 주세요." : "PDF 파일이 아니거나 손상된 파일입니다."); }
  const N = Math.min(doc.numPages, MAXP), note = [];
  if(doc.numPages > MAXP) note.push(`앞 ${MAXP}쪽만 바꿈`);
  const base = f.name.replace(/\.pdf$/i, "") || "PDF";
  try{
    const asImg = to==="pptx" || (to==="docx" && mode==="img");
    if(asImg){
      const imgs = [];
      for(let n=1;n<=N;n++){ prog(n, N); const pg = await doc.getPage(n), v = pg.getViewport({scale:1}); imgs.push(await renderJpeg(pg, Math.min(2, 2000/Math.max(v.width, v.height)))); pg.cleanup(); }
      if(to==="pptx") return {blob: await pptxBlob(imgs, base), name: base + ".pptx", pages: N, note: note.join(" · "), what:`슬라이드 ${N}장`};
      const B = []; imgs.forEach((im,i)=>{ if(i) B.push({t:"pb"}); B.push({t:"img", ...im}); });
      const dm = await DM();
      return {blob: await dm.docxBlob(B, {font:"gothic", size:11, title: base}), name: base + ".docx", pages: N, note: note.join(" · "), what:`쪽 그림 ${N}장`};
    }
    const P = [];
    for(let n=1;n<=N;n++){ prog(n, N); const pg = await doc.getPage(n); P.push(await readPage(L, pg)); pg.cleanup(); }
    const chars = P.reduce((s,p)=>s + p.chars, 0);
    if(chars < N*15){
      if(to==="xlsx") throw new Error("글자가 없는 스캔 PDF입니다. 쪽을 사진으로 바꾼 뒤 '표 사진 → 엑셀'로 읽어 보세요.");
      // 워드: 스캔 PDF 는 쪽 그림으로 넣는다
      const imgs = []; for(let n=1;n<=N;n++){ const pg = await doc.getPage(n), v = pg.getViewport({scale:1}); imgs.push(await renderJpeg(pg, Math.min(2, 2000/Math.max(v.width, v.height)))); pg.cleanup(); }
      const B = []; imgs.forEach((im,i)=>{ if(i) B.push({t:"pb"}); B.push({t:"img", ...im}); });
      note.push("글자가 없는 스캔 PDF라 쪽 그림으로 넣음");
      return {blob: await (await DM()).docxBlob(B, {font:"gothic", size:11, title: base}), name: base + ".docx", pages: N, note: note.join(" · "), what:`쪽 그림 ${N}장`};
    }
    dropRepeats(P);
    if(to==="xlsx"){
      const xl = await XL(), sheets = toSheets(P, val("poSheet")==="page");
      if(!sheets.length) throw new Error("PDF에서 표를 찾지 못했습니다.");
      const rows = sheets.reduce((s,x)=>s + x.rows.length, 0), cols = Math.max(...sheets.map(s=>Math.max(...s.rows.map(r=>r.length))));
      return {blob: await xl.writeXlsx(sheets.map(s=>({...s, head:false}))), name: base + ".xlsx", pages: N, note: note.join(" · "), what:`${sheets.length>1 ? `시트 ${sheets.length}장 · ` : ""}${rows.toLocaleString()}줄 × ${cols}열`, prev: sheets[0].rows.slice(0, 5)};
    }
    const B = toBlocks(P, $("poPages").checked), dm = await DM();
    const n = k=>B.filter(b=>b.t===k).length;
    return {blob: await dm.docxBlob(B, {font:"gothic", size:11, title: base}), name: base + ".docx", pages: N, note: note.join(" · "), what:`제목 ${n("h")} · 문단 ${n("p")} · 표 ${n("tbl")}`};
  } finally { doc.destroy(); }
}

// ---------- 화면 ----------
const files = [];
let gen = 0, busy = false;
const ICO = {docx:"DOC", xlsx:"XLS", pptx:"PPT"};
async function runAll(){
  const my = ++gen; busy = true; draw();
  for(const f of files){
    if(my!==gen) return;
    if(f.out || f.err) continue;
    f.prog = "";
    try{ const r = await convert(f, (a,b)=>{ if(my===gen){ f.prog = `${a}/${b}쪽`; drawSoon(); } }); if(my!==gen) return; r.url = URL.createObjectURL(r.blob); f.out = r; }
    catch(e){ if(my!==gen) return; f.err = e.message || "바꾸지 못했습니다."; }
    draw();
  }
  if(my!==gen) return;
  busy = false; draw();
}
let ds = 0; const drawSoon = ()=>{ if(ds) return; ds = requestAnimationFrame(()=>{ ds = 0; draw(); }); };
const reset = ()=>{ files.forEach(f=>{ if(f.out) URL.revokeObjectURL(f.out.url); f.out = null; if(!f.hard) f.err = null; }); };
let rt; const rerun = ()=>{ clearTimeout(rt); rt = setTimeout(()=>{ gen++; reset(); runAll(); }, 120); };
const prevTbl = rows=>rows && rows.length ? `<div class="ecprev"><table>${rows.map((r,i)=>`<tr>${r.slice(0,6).map(c=>`<${i?"td":"th"}>${esc(String(c).slice(0,22))}</${i?"td":"th"}>`).join("")}</tr>`).join("")}</table></div>` : "";
function draw(){
  const to = target();
  $("poList").innerHTML = files.map(f=>{
    if(f.err) return `<div class="hitem bad"><div class="hthumb dpic">!</div><div><b>${esc(f.name)}</b><span>${esc(f.err)}</span></div></div>`;
    if(!f.out) return `<div class="hitem wait"><div class="hthumb"></div><div><b>${esc(f.name)}</b><span>${busy ? `바꾸는 중… ${esc(f.prog||"")}` : "기다리는 중"}</span></div></div>`;
    const o = f.out, ext = o.name.split(".").pop();
    return `<div class="hitem dpitem"><div class="hthumb dpic">${ICO[ext]||"PDF"}</div><div><b>${esc(o.name)}</b><span>PDF ${o.pages}쪽 → ${esc(o.what)} · ${kb(o.blob.size)}${o.note ? " · " + esc(o.note) : ""}</span>${prevTbl(o.prev)}</div><a class="ghost" href="${o.url}" download="${esc(o.name)}" data-ev="tool-done:${location.pathname}">내려받기</a></div>`;
  }).join("");
  const n = files.filter(f=>f.out).length;
  $("poZip").hidden = n<2; $("poZip").disabled = busy; $("poZip").textContent = `${n}개 모두 ZIP으로 내려받기`;
  $("poClear").hidden = !files.length;
  $("poStatus").textContent = !files.length ? "PDF를 넣으면 바로 바꿉니다." : busy ? "바꾸는 중…" : !n ? "바꾸지 못했습니다. 목록에 적힌 이유를 확인하세요." : `${n}개를 바꿨습니다.${files.length>n ? ` ${files.length-n}개는 바꾸지 못했습니다.` : ""}`;
  $("poDocOpt").hidden = to!=="docx"; $("poXlsOpt").hidden = to!=="xlsx";
  $("poPagesRow").hidden = to!=="docx" || val("poMode")==="img";
  $("poTip").textContent = {docx: val("poMode")==="img" ? "쪽마다 그림 한 장으로 넣어 모양은 PDF와 같고, 글자는 고칠 수 없습니다. 서명·도장이 든 서류를 워드에 붙일 때 좋습니다." : "글자를 고칠 수 있는 워드 문서로 바꿉니다. 제목·문단·표를 다시 짓고, 그림과 글상자 위치는 옮기지 않습니다.",
    xlsx:"글자 자리로 열을 나눠 엑셀 칸에 넣고, 1,234 같은 숫자는 계산되는 숫자로 바꿉니다. 칸 합치기가 많은 표는 칸이 밀릴 수 있으니 받은 뒤 한 번 확인하세요.",
    pptx:"쪽마다 슬라이드 한 장에 그림으로 넣어 모양은 PDF와 같습니다. 글자는 고칠 수 없고, 발표·화면 공유용으로 쓰기 좋습니다."}[to];
}
function add(list){
  let bad = 0;
  for(const f of list){
    if(!f) continue;
    if(!/\.pdf$/i.test(f.name||"") && f.type!=="application/pdf"){ bad++; continue; }
    if(files.length >= MAXF){ toast(`한 번에 ${MAXF}개까지 넣을 수 있습니다`); break; }
    const it = {file:f, name:f.name, size:f.size};
    if(f.size > MAXB){ it.err = "파일이 너무 큽니다(200MB까지)."; it.hard = 1; }
    files.push(it);
  }
  if(bad) toast("PDF 파일만 넣을 수 있습니다");
  if(!busy) runAll();
}
$("poFile").addEventListener("change", e=>{ add(e.target.files); e.target.value = ""; });
const drop = $("poDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>add(e.dataTransfer.files));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("poFile").click(); } });
["poTo","poMode","poSheet"].forEach(n=>document.querySelectorAll(`input[name=${n}]`).forEach(r=>r.addEventListener("change", ()=>{ draw(); if(files.length) rerun(); })));
$("poPages").addEventListener("change", ()=>{ if(files.length) rerun(); });
$("poClear").addEventListener("click", ()=>{ gen++; busy = false; reset(); files.length = 0; draw(); });
$("poZip").addEventListener("click", async ()=>{
  const outs = files.filter(f=>f.out).map(f=>f.out); if(!outs.length) return;
  $("poZip").disabled = true;
  try{
    const JSZip = await zipLib(), z = new JSZip(), used = {};
    outs.forEach(o=>{ let n = o.name, k = 2; while(used[n]) n = o.name.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, o.blob); });
    const b = await z.generateAsync({type:"blob"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "PDF변환.zip"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
  }catch(_){ toast("ZIP 파일을 만들지 못했습니다. 하나씩 내려받아 주세요."); }
  finally{ draw(); }
});
// 견본 PDF: 같은 사이트의 PDF 만들기(pdf-write)로 보고서 한 장을 만들어 넣는다
$("poSample").addEventListener("click", async ()=>{
  try{
    $("poSample").disabled = true;
    const dm = await DM();
    await script("/assets/pdf-write.js", ()=>!!window.SHIFT_PDFW);
    const B = await dm.fromMd("# 12월 지점별 매출 보고\n\n12월 첫 주 매출을 지점과 품목별로 정리했습니다. 홍대점 아메리카노 판매가 가장 많았고, 두 지점 모두 라테 판매가 전주보다 늘었습니다.\n\n## 지점별 매출\n\n| 날짜 | 지점 | 품목 | 수량 | 매출 |\n|---|---|---|---:|---:|\n| 12/1 | 강남점 | 아메리카노 | 128 | 576,000 |\n| 12/1 | 강남점 | 라테 | 86 | 430,000 |\n| 12/1 | 홍대점 | 아메리카노 | 142 | 639,000 |\n| 12/1 | 홍대점 | 라테 | 95 | 475,000 |\n| 12/2 | 강남점 | 아메리카노 | 131 | 589,500 |\n| 12/2 | 홍대점 | 라테 | 99 | 495,000 |\n\n## 다음 주 할 일\n\n- 겨울 한정 메뉴 가격 정하기\n- 홍대점 오후 인력 한 명 더 배치\n", {});
    const r = await window.SHIFT_PDFW.make(B, {title:"12월 매출 보고"});
    add([new File([r.bytes], "12월-매출보고-견본.pdf", {type:"application/pdf"})]);
  }catch(e){ toast(e.message || "견본을 만들지 못했습니다"); }
  finally{ $("poSample").disabled = false; }
});
if(location.hash.startsWith("#bot")) window.__po = {files:()=>files.map(f=>({name:f.name, err:f.err, out: f.out && {name:f.out.name, pages:f.out.pages, size:f.out.blob.size, note:f.out.note, what:f.out.what}})), busy:()=>busy, blob:i=>files[i].out.blob};
draw();
})();
