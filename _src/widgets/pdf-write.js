// SHIFT AI 무료 도구 공용 — 글·표를 한국어 PDF 로 쓰기. 워드·한글·엑셀·AI 답변 → PDF 도구가 같이 쓴다.
// 블록 모양은 /assets/doc-model.js 와 같다({t:'h'|'p'|'li'|'code'|'tbl'|'hr'|'pb'|'img'}). 그림(img)은 PNG·JPG 바이트(data, ext)만 받는다. 쪽 배치(줄 바꿈·쪽 넘김·표 머리 줄 되풀이)는 여기서 직접 한다.
// PDF 는 /lib/pdf-lib/(MIT)로 쓰고, 글꼴은 /lib/fonts/pretendard/ 의 프리텐다드(OFL-1.1, 원본 그대로)를 @pdf-lib/fontkit(MIT)으로 넣되 쓴 글자만 담는다(subset).
// 문서 → PDF 도구는 '모양 살린 블록'도 넘긴다(doc-text.js opt.rich, 엑셀 서식): 글자 덩어리에 sz(pt)·col·hl·un(밑줄)·v(1 위·-1 아래 첨자),
// 문단에 al(맞춤)·il·fi·hg(들여쓰기 pt)·sb·sa·lh(간격)·blank, 표에 rich:{nr, nc, cells:[{r,c,rs,cs,bl,bg,va,bd}], w, tw, pw, hd, mh}. 이 값이 없으면 예전 그대로 쓴다.
// 글꼴에 없는 글자(한자·이모지)는 이 기기의 글꼴로 그린 작은 그림을 그 자리에 넣는다.
// 파일은 이 브라우저 안에서만 만든다.
(function(){
"use strict";
if(window.SHIFT_PDFW) return;
const PDFLIB = "/lib/pdf-lib/pdf-lib.min.js", FONTKIT = "/lib/fontkit/fontkit.umd.min.js", FONT = "/lib/fonts/pretendard/Pretendard-", PT = 72/25.4;
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const fontBytes = {};
const getFont = w=>fontBytes[w] || (fontBytes[w] = fetch(FONT + w + ".ttf").then(r=>{ if(!r.ok) throw new Error("글꼴을 받지 못했습니다. 새로 고침해 주세요."); return r.arrayBuffer(); }));
const SIZES = {A4:[210,297], B5:[182,257], Letter:[215.9,279.4]};

// fontkit 1.1.1 의 글꼴 줄이기(subset)는 글자 모양 길이가 홀수면 loca(짧은 꼴)가 어긋나 글자가 빠진다(프리텐다드 한글에서 확인).
// 글자 모양마다 길이를 짝수로 채워 넣는 덧대기(라이브러리 파일은 그대로 두고 여기서만).
let padded = false;
function padFix(bytes){
  if(padded) return; padded = true;
  const P = Object.getPrototypeOf(window.fontkit.create(bytes).createSubset()), add = P._addGlyph;
  if(typeof add!=="function") return;
  P._addGlyph = function(gid){ const r = add.call(this, gid), b = this.glyf[r];
    if(b && b.length & 1){ const n = new b.constructor(b.length + 1); n.set(b, 0); this.glyf[r] = n; this.offset += 1; }
    return r; };
}
async function make(B, o={}){
  await script(PDFLIB, ()=>!!window.PDFLib); await script(FONTKIT, ()=>!!window.fontkit);
  const {PDFDocument, rgb, PDFName, PDFString} = window.PDFLib;
  const doc = await PDFDocument.create(); doc.registerFontkit(window.fontkit);
  const needBold = B.some(b=>b.t==="h" || b.t==="tbl" || (b.rs||[]).some(r=>r.b) || (b.rows||[]).length);
  const RICH = B.some(b=>b.rich), K = RICH ? o.k || docScale(B, o.size || 10.5) : 1;
  const [reg, bold] = await Promise.all([getFont("Regular"), needBold ? getFont("Bold") : null]);
  padFix(reg);
  const F = {r: await doc.embedFont(reg, {subset:true})}; F.b = bold ? await doc.embedFont(bold, {subset:true}) : F.r;
  const fk = F.r.embedder && F.r.embedder.font;   // 글꼴에 없는 글자(이모지 등)는 빼고 센다
  let missing = 0, skipped = 0;
  const okc = new Map();
  const has = c=>{ let ok = okc.get(c); if(ok===undefined){ ok = !fk || fk.hasGlyphForCodePoint(c); okc.set(c, ok); } return ok; };
  const clean = s=>{ let out = ""; for(const ch of String(s).replace(/\t/g, "    ")){ const c = ch.codePointAt(0);
      if(c<32) continue; if(has(c)) out += ch; }
    return out; };
  // 글꼴에 없는 글자: 캔버스로 그려 그림으로 넣는다. 이 기기에도 없는 글자(네모로 나오는 글자)는 빼고 센다
  const G = glyphs(), glyphPuts = [];
  // 모양이 거의 같은 글자가 글꼴에 있으면 그 글자로(글자로 남아야 찾기·복사가 된다)
  const SAME = {"\u2219":"·","\u22C5":"·","\uFF65":"·","\u119E":"·","\u223C":"~","\u2010":"-","\u2011":"-","\u25B8":"▶","\u27A2":"▶","\uF0B7":"•","\uF0A7":"▪","\uF0D8":"▶","\uF06C":"●","\uF06D":"○","\uF06E":"■","\uF0A8":"□","\uF071":"□","\uF076":"◆","\uF0FC":"✓","\uF0E0":"→","\uF0E8":"→"};
  const segs = s=>{   // 글자열 → [{x}] 또는 [{g: 그림 글자}]
    let all = true; for(const ch of s){ if(!has(ch.codePointAt(0))){ all = false; break; } }
    if(all) return s ? [{x:s}] : [];
    s = s.replace(/[\u2219\u22C5\uFF65\u119E\u223C\u2010\u2011\u25B8\u27A2\uF000-\uF0FF]/g, ch=>SAME[ch] && has(SAME[ch].codePointAt(0)) ? SAME[ch] : ch);
    const R = []; let buf = "";
    for(const m of s.matchAll(/(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*)*|[0-9#*]\uFE0F?\u20E3|[\s\S])/gu)){
      const t = m[0], c = t.codePointAt(0);
      if(c < 32) continue;
      if([...t].every(ch=>has(ch.codePointAt(0)) || ch==="\uFE0F")){ buf += t.replace(/\uFE0F/g, ""); continue; }
      if(c===0xFE0F || c===0x200D || c===0x200B || (c>=0xFE00 && c<=0xFE0F)) continue;
      if(!G.ok(t)){ missing++; continue; }
      if(buf){ R.push({x:buf}); buf = ""; } R.push({g:t});
    }
    if(buf) R.push({x:buf}); return R; };
  const [pw0, ph0] = SIZES[o.page||"A4"] || SIZES.A4, land = !!o.landscape;
  let PW = (land ? ph0 : pw0)*PT, PH = (land ? pw0 : ph0)*PT; const M = (o.margin ?? 18)*PT;
  const base = o.size || 10.5, LH = o.lh || 1.6; let W = PW - M*2;
  const hexc = new Map(), hex = h=>{ let c = hexc.get(h); if(!c){ const n = parseInt(h, 16); c = rgb((n>>16&255)/255, (n>>8&255)/255, (n&255)/255); hexc.set(h, c); } return c; };
  const lum = h=>{ const n = parseInt(h, 16); return (0.299*(n>>16&255) + 0.587*(n>>8&255) + 0.114*(n&255))/255; };
  // 글자색: 바탕과 거의 같으면(흰 글자인데 어두운 칸 색을 못 읽은 경우 등) 읽히는 색으로 바꾼다
  const tone = (col, bg)=>{ const b = bg ? lum(bg) : 1; if(!col) return b < 0.45 ? "FFFFFF" : null; return Math.abs(lum(col) - b) < 0.12 ? (b < 0.45 ? "FFFFFF" : null) : col; };
  const ink = rgb(0.1,0.1,0.1), sub = rgb(0.35,0.35,0.35), line = rgb(0.75,0.75,0.75), link = rgb(0.02,0.39,0.76), shade = rgb(0.95,0.95,0.95);
  let page, y;
  const pages = [];
  const newPage = ()=>{ page = doc.addPage([PW, PH]); pages.push(page); y = PH - M; };
  // 쪽 나눔에 land 가 있으면 그 뒤로 용지 방향을 바꾼다(엑셀 시트마다 세로·가로)
  const breakPage = b=>{ const flip = b.land!=null && b.land!==(PW > PH), top = y > PH - M - 1; if(flip){ [PW, PH] = [PH, PW]; W = PW - M*2; if(top){ page.setSize(PW, PH); y = PH - M; return; } } if(!top || flip) newPage(); };
  newPage();
  const room = h=>{ if(y - h < M){ newPage(); return true; } return false; };
  const width = (t, f, sz)=>f.widthOfTextAtSize(t, sz);
  // 글자 덩어리 → 낱말(어절) 조각. 줄은 빈칸에서만 바꾸고, 한 줄보다 긴 낱말(주소 등)만 글자 단위로 자른다
  function pieces(rs, dsz, shrink=1){
    const P = [];
    for(const r of rs||[]){
      if(r.br){ P.push({br:1}); continue; }
      const f = r.b ? F.b : F.r, full = (r.sz ? Math.max(5, r.sz*K) : dsz*(r.rz||1))*shrink, st = {f, b:r.b, u:r.u, c:r.c, s:r.s, i:r.i, un:r.un, col:r.col, hl:r.hl, v:r.v, full, sz: r.v ? full*0.64 : full};
      String(r.x||"").split("\n").forEach((ln, i)=>{
        if(i) P.push({br:1});
        const T = RICH ? ln.split(/(\t)/) : [ln];
        for(const t of T){
          if(RICH && t==="\t"){ P.push({...st, x:"", tab:1, sp:1}); continue; }
          for(const sg of segs(t.replace(/\t/g, "    "))){
            if(sg.g){ P.push({...st, x:sg.g, g:1}); continue; }
            for(const x of sg.x.match(/\S+|\s+/g) || []) P.push({...st, x, sp:/^\s+$/.test(x)});
          }
        }
      });
    }
    return P;
  }
  // 한 줄씩 나누기: [{items:[{x,f,w,u}], w, mx(가장 큰 글자 크기)}]. o2: {first: 첫 줄 들여쓰기, rt: 오른쪽 탭 자리(차례의 쪽 번호) , lead: 점선, keep: 첫 줄 앞 빈칸 살리기}
  const wOf = p=>p.g ? G.w(p.x)*p.sz : width(p.x, p.f, p.sz);
  function wrap(rs, maxW, sz, o2){
    const L = [], P = Array.isArray(rs) && rs.P ? rs.P : pieces(rs, sz); let cur = [], cw = 0, fi = o2 && o2.first || 0;
    const room = ()=>maxW - (L.length ? 0 : fi);
    const push = ()=>{ while(cur.length && cur[cur.length-1].sp && !cur[cur.length-1].un){ cw -= cur.pop().w; } let mx = 0; for(const it of cur) if(it.full > mx) mx = it.full; L.push({items:cur, w:cw, mx: mx || (P[0] && P[0].full) || sz, fi: L.length ? 0 : fi}); cur = []; cw = 0; };
    for(let k=0;k<P.length;k++){ const p = P[k];
      if(p.br){ push(); continue; }
      if(p.tab){
        if(o2 && o2.rt){ let rest = 0; for(let q=k+1; q<P.length && !P[q].br && !P[q].tab; q++) rest += wOf(P[q]);
          if(cw + rest + 10 <= room()){ const w = room() - cw - rest; cur.push({...p, w, lead:o2.lead}); cw += w; continue; } }
        if(!cur.length && L.length) continue;
        const w = Math.floor(cw/TAB + 1.02)*TAB - cw; if(cw + w > room()){ if(cur.length) push(); continue; }
        cur.push({...p, w}); cw += w; continue; }
      let w = wOf(p);
      if(p.sp && !cur.length && !p.c && !(o2 && o2.keep && !L.length && w < maxW*0.5)) continue;
      if(cw + w > room() + 0.01 && cur.length && !(p.g && !cur[cur.length-1].sp)){
        // 앞 조각과 빈칸 없이 붙은 조각(한 낱말 안에서 굵기만 바뀐 곳)은 그 낱말째 다음 줄로 넘긴다
        let back = 0; if(!p.sp) for(let q=cur.length-1; q>=0 && !cur[q].sp; q--) back++;
        const tail = back && back < cur.length ? cur.splice(cur.length - back) : []; tail.forEach(t=>cw -= t.w);
        push(); if(tail.length){ cur = tail; cw = tail.reduce((a,t)=>a + t.w, 0); } if(p.sp && !cur.length) continue; }
      else if(cw + w > room() + 0.01 && cur.length) push();
      if(!p.g && cw + w > room() + 0.01){   // 너무 긴 낱말(주소 등)은 글자 단위로 자른다
        let buf = "";
        for(const ch of p.x){ const cw2 = width(buf + ch, p.f, p.sz); if(cw + cw2 > room() && (buf || cur.length)){ if(buf){ const bw = width(buf,p.f,p.sz); cur.push({...p, x:buf, w:bw}); cw += bw; } push(); buf = ch; } else buf += ch; }
        if(buf){ const bw = width(buf, p.f, p.sz); cur.push({...p, x:buf, w:bw}); cw += bw; }
        continue;
      }
      cur.push({...p, w}); cw += w;
    }
    if(cur.length || !L.length) push();
    return L;
  }
  const TAB = 36*(RICH ? K : 1);
  const links = [], skew = window.PDFLib.degrees(11);
  function drawLine(ln, x, yb, sz, color, align, boxW, bg){
    let dx = align==="right" ? boxW - ln.w : align==="center" ? (boxW - ln.w)/2 : (ln.fi || 0);
    for(const it of ln.items){
      const X = x + dx, z = it.sz || sz, Y = yb + (it.v>0 ? it.full*0.34 : it.v<0 ? -it.full*0.12 : 0);
      if(it.hl && it.w) page.drawRectangle({x:X, y:yb - it.full*0.24, width:it.w, height:it.full*1.2, color:hex(it.hl)});
      let c = it.u ? link : it.c ? rgb(0.25,0.25,0.25) : color;
      if(!it.u && (it.col || bg || it.hl)){ const t = tone(it.col, it.hl || bg); c = t ? hex(t) : (it.c ? c : (bg || it.hl) ? ink : color); }
      if(it.g) glyphPuts.push({page, x:X, y:Y, sz:z, t:it.x, b:it.b, col:c});
      else if(it.lead && it.w > 12){ const dot = width(".", F.r, z)*1.9; for(let q = X + it.w - dot*1.5; q > X + 4; q -= dot) page.drawText(".", {x:q, y:Y, size:z, font:F.r, color:c}); }
      else if(!it.sp) page.drawText(it.x, {x:X, y:Y, size:z, font:it.f, color:c, ...(it.i ? {ySkew:skew} : {})});
      if(it.u){ page.drawLine({start:{x:X, y:yb-1.2}, end:{x:X+it.w, y:yb-1.2}, thickness:0.5, color:link}); links.push({page, r:[X, yb-2, X+it.w, yb+z], u:it.u}); }
      else if(it.un) page.drawLine({start:{x:X, y:yb - it.full*0.13}, end:{x:X+it.w, y:yb - it.full*0.13}, thickness:Math.max(0.5, it.full*0.05), color:c});
      if(it.s && !(it.sp && !it.un)) page.drawLine({start:{x:X, y:Y+z*0.32}, end:{x:X+it.w, y:Y+z*0.32}, thickness:Math.max(0.6, z*0.05), color:c});
      dx += it.w;
    }
  }
  function para(rs, {sz=base, x=M, w=W, color=ink, before=0, after=sz*0.55, lh=LH, align, bar, bg}={}){
    const L = wrap(rs, w - (bar ? 10 : 0) - (bg ? 8 : 0), sz), h = sz*lh;
    y -= before; if(y < M + h) newPage();
    L.forEach((ln,i)=>{
      if(room(h)) {}
      const yb = y - sz*1.05 - (h - sz*1.25)/2;
      void i;
      if(bg) page.drawRectangle({x, y: y - h, width: w, height: h, color: bg});
      if(bar) page.drawRectangle({x, y: y - h, width: 2.2, height: h, color: line});
      drawLine(ln, x + (bar ? 10 : 0) + (bg ? 4 : 0), yb, sz, color, align, w - (bar ? 10 : 0));
      y -= h;
    });
    y -= after;
  }
  // ---------- 모양 살린 문단 ----------
  // 문단 하나 → 줄마다 {h, draw(x, yTop)} 조각. gap 조각은 쪽·칸의 맨 위에서는 버린다
  function atomsOf(b, w, c={}){
    const A = [], dsz = (c.dsz || base), bg = b.bg || c.bg, lh = Math.min(2.4, Math.max(1.12, b.lh || c.lh || LH)), color = b.q ? sub : ink;
    const gap = v=>{ if(v > 0.2) A.push({h:v, gap:1}); };
    if(b.t==="img"){
      const im = b.im; if(!im){ return A; }
      let iw = (b.w || im.width*0.75)*(c.is || 1), ih = (b.h || im.height*0.75)*(c.is || 1); const k = Math.min(1, w/iw, (PH - M*2)*0.92/ih); iw *= k; ih *= k;
      const al = b.al || (c.cell ? "left" : "center");
      A.push({h: ih, draw:(x, yt)=>page.drawImage(im, {x: x + (al==="right" ? w - iw : al==="center" ? (w - iw)/2 : 0), y: yt - ih, width: iw, height: ih})}); gap(c.cell ? 2 : base*0.5); return A; }
    if(b.t==="imgs"){   // 나란히 놓을 그림들: 너비를 넘으면 다음 줄로
      const max = (PH - M*2)*0.92, I = b.list.filter(m=>m.im).map(m=>{ const s = c.is || 1; let iw = (m.w || m.im.width*0.75)*s, ih = (m.h || m.im.height*0.75)*s; const k = Math.min(1, w/iw, max/ih); return {im:m.im, w:iw*k, h:ih*k}; });
      const al = b.al || (c.cell ? "left" : "center"), rows = []; let r = null;
      I.forEach(m=>{ if(r && r.w + 4 + m.w <= w + 0.5){ r.w += 4 + m.w; r.h = Math.max(r.h, m.h); r.L.push(m); } else rows.push(r = {w:m.w, h:m.h, L:[m]}); });
      rows.forEach(q=>{ A.push({h:q.h, draw:(x, yt)=>{ let X = x + (al==="right" ? w - q.w : al==="center" ? (w - q.w)/2 : 0); q.L.forEach(m=>{ page.drawImage(m.im, {x:X, y:yt - q.h, width:m.w, height:m.h}); X += m.w + 4; }); }}); gap(c.cell ? 2 : 4); });
      return A; }
    if(b.t==="tbl"){ const T = norm(b, w, {cell:1}); for(const g of groups(T)){ const Gp = layG(T, g[0], g[1]); if(Gp.H > (PH - M*2)*0.9){ for(const cc of Gp.C) A.push(...cc.at); } else A.push({h: Gp.H, draw:(x, yt)=>slice(T, Gp, g[0], g[1], Gp.H, false, x + T.dx, yt)}); } gap(2); return A; }
    if(b.t==="hr" || b.t==="pb") return A;
    if(b.blank){ const z = b.sz ? Math.max(5, b.sz*K) : dsz; A.push({h: Math.min(z, 40)*lh, blank:1, draw:()=>{}}); return A; }
    if(b.t==="code"){ (b.lines||[]).forEach(l=>A.push(...atomsOf({t:"p", rs:[{x:l||" ", c:1}]}, w, c))); return A; }
    const P = pieces([...(b.check ? [{x:b.check}] : []), ...(b.rs||[])], dsz, c.shrink || 1), z0 = (P.find(p=>!p.br) || {full:dsz}).full;
    if(b.t==="h" && !b.rich) P.forEach(p=>{ if(p.f===F.r && F.b) { p.f = F.b; p.b = 1; } });
    const kI = Math.min(1, w/(W || 1)*1.6);   // 좁은 칸에서는 들여쓰기도 줄인다
    let il = Math.max(0, (b.il||0)*K*kI), mk = "", mw = 0, mp = null;
    if(b.t==="li"){ mk = b.mk ? b.mk : mark(b); if(mk==="-") mk = b.bu || "•"; mp = pieces([{...((b.rs||[]).find(r=>r.x) || {}), x: mk, un:0, s:0, hl:null, u:null, ...(b.mf || {})}], dsz, c.shrink || 1); mw = mp.reduce((a,p)=>a + wOf(p), 0);
      const hg = Math.max(mw + z0*0.45, Math.min((b.hg||0)*K*kI, w*0.3)); if(b.il==null) il = (b.lv||0)*z0*1.3 + Math.max(z0*1.2, hg); else il = Math.max(il, hg); mp.hg = hg; }
    il = Math.min(il, w*0.6);
    const ir = Math.min(Math.max(0, (b.ir||0)*K*kI), w*0.25), qx = b.q ? 10 + (b.q-1)*12 : 0;
    let fi = b.t==="li" ? 0 : Math.max(-il, Math.min((b.fi||0)*K*kI, w*0.4));
    if(fi < 0){ /* 내어쓰기: 첫 줄은 왼쪽으로 */ }
    if(mp && (b.al==="center" || b.al==="right")){ P.unshift(...mp, ...pieces([{...((b.rs||[]).find(r=>r.x) || {}), x:" "}], dsz, c.shrink || 1)); mp = null; il = Math.max(0, (b.il||0)*K*kI); }   // 가운데 맞춘 목록은 머리 글자도 글과 같이 가운데로
    const rs = []; rs.P = P;
    const L = wrap(rs, w - il - ir - qx, z0, {first: fi, keep: true, rt: b.rt, lead: b.lead});
    if(b.sb && !c.noSb) gap(Math.min(b.sb*K, 40));
    if(b.bt) A.push({h:1, draw:(x, yt)=>page.drawLine({start:{x:x+il, y:yt}, end:{x:x+w-ir, y:yt}, thickness:Math.min(2.2, b.bt.w||0.7), color: b.bt.c ? hex(b.bt.c) : line})});
    L.forEach((ln, i)=>{ const h = ln.mx*lh, z = ln.mx;
      A.push({h, li:1, draw:(x, yt)=>{ const yb = yt - z*1.05 - (h - z*1.25)/2;
        if(b.bg) page.drawRectangle({x: x + Math.min(il, il + fi), y: yt - h, width: w - ir - Math.min(il, il + fi), height: h + 0.4, color: hex(b.bg)});
        if(b.q) page.drawRectangle({x: x + 2, y: yt - h, width: 2.2, height: h, color: line});
        if(i===0 && mp){ let mx = x + qx + il - Math.max(mw + z0*0.45, mp.hg); drawLine({items: mp.map(p=>({...p, w:wOf(p)})), w: mw}, mx, yb, z0, color, null, 0, bg); }
        drawLine(ln, x + qx + il, yb, z0, color, b.al, w - il - ir - qx, bg); }}); });
    if(b.bb) A.push({h:3, draw:(x, yt)=>page.drawLine({start:{x:x+il, y:yt-1.5}, end:{x:x+w-ir, y:yt-1.5}, thickness:Math.min(2.2, b.bb.w||0.7), color: b.bb.c ? hex(b.bb.c) : line})});
    if(b.sa) gap(Math.min(b.sa*K, 40));
    return A;
  }
  let lastGap = 0;
  function flow(A, x){
    for(let i=0;i<A.length;i++){ const a = A[i], top = y > PH - M - 0.5;
      if((a.gap || a.blank) && top) continue;
      if(a.gap){ const y0 = y; y = Math.max(M, y - a.h); lastGap = y0 - y; continue; }
      lastGap = 0;
      if(y - a.h < M - 0.01 && !top) { newPage(); if(a.blank) continue; }
      a.draw(x, y); y -= a.h; }
  }
  function richBlock(b, prev){
    if(b.t==="pb"){ breakPage(b); return; }
    if(b.t==="hr"){ room(12); y -= 6; page.drawLine({start:{x:M, y}, end:{x:PW-M, y}, thickness:0.6, color:line}); y -= 8; return; }
    const same = b.cx && prev && prev.cx && prev.sid===b.sid;   // 같은 스타일 문단 사이에는 간격 없음(워드)
    if(same && prev.sa){ y += lastGap; lastGap = 0; }
    const A = atomsOf(b, W, {noSb: same});
    if(b.t==="h" && A.length){ const h = A.filter(a=>!a.gap).reduce((a,v)=>a + v.h, 0); if(y - h - base*2.6 < M && y < PH - M - 1) newPage(); }
    flow(A, M);
  }

  // ---------- 표 ----------
  // 두 가지 표({rows, align, head} · {rich})를 같은 꼴 {nc, nr, row(i), mh(i), hd, cw[], dx, sz, pad, lh, plain}로
  function norm(b, w, c={}){
    if(b.rich){
      const R = b.rich, by = Array.from({length:R.nr}, ()=>[]); R.cells.forEach(k=>{ if(by[k.r]) by[k.r].push(k); });
      const sum = (R.w||[]).reduce((a,v)=>a+v, 0), tw = R.tw || sum, kw = R.pw ? W/R.pw : K;
      let TW = !sum ? w : c.cell ? Math.min(w, tw*kw) : R.pw && tw/R.pw > 0.92 ? w : Math.min(w, tw*kw); if(TW < 24) TW = w;
      const cw = sum ? R.w.map(v=>v*TW/sum) : Array(R.nc).fill(TW/R.nc);
      const dx = R.al==="center" ? (w - TW)/2 : R.al==="right" ? w - TW : Math.min(Math.max(0, (R.ix||0)*kw), w - TW);
      const pad = Math.min(5, Math.max(2.2, TW/R.nc*0.08)), s = TW/(tw || TW);
      return {nc:R.nc, nr:R.nr, row:i=>by[i], mh:i=>R.mh && R.mh[i] ? Math.min(R.mh[i]*s, PH*0.7) : 0, hd: Math.min(R.hd||0, R.nr - 1), cw, dx, sz: c.cell ? null : null, pad, lh: 1.3, is: s};
    }
    const rows = b.rows || [], n = Math.max(1, ...rows.map(r=>r.length)), sz = o.tableSize || Math.min(base, 10), pad = 4, head = b.head!==false;
    const txt = rows.map(r=>r.map(c=>clean((c||[]).map(x=>x.x||"").join("")).split("\n").reduce((a,s)=>s.length>a.length?s:a, "")));
    const natural = c=>txt.reduce((a,r,ri)=>r[c] ? Math.max(a, Math.min(260, width(r[c], ri===0 ? F.b : F.r, sz) + pad*2)) : a, 16);
    const minW = c=>txt.reduce((a,r)=>{ if(!r[c]) return a; const lg = (r[c].match(/[^\sᄀ-ᇿ　-鿿가-힯]+/g)||[""]).reduce((p,s)=>s.length>p.length?s:p, ""); return Math.max(a, Math.min(90, width(lg, F.r, sz) + pad*2)); }, 14);
    const nat = Array.from({length:n}, (_,c)=>natural(c)), tot = nat.reduce((a,v)=>a+v, 0);
    let cw;
    if(tot <= w) cw = nat.map(v=>v*w/tot > v*1.6 ? v + (w - tot)/n : v*w/tot);
    else { const mn = Array.from({length:n}, (_,c)=>minW(c)), mt = mn.reduce((a,v)=>a+v,0);
      if(mt >= w) cw = mn.map(v=>v*w/mt);
      else { const extra = w - mt, want = nat.map((v,i)=>Math.max(0, v - mn[i])), wt = want.reduce((a,v)=>a+v,0) || 1; cw = mn.map((v,i)=>v + extra*want[i]/wt); } }
    const sum = cw.reduce((a,v)=>a+v,0); cw = cw.map(v=>v*w/sum);
    return {nc:n, nr:rows.length, row:i=>Array.from({length:n}, (_,c)=>({r:i, c, rs:1, cs:1, bg: i===0 && head ? "F2F2F2" : null, bl:[{t:"p", al:(b.align||[])[c], rs:(rows[i][c]||[]).map(x=>i===0 && head ? {...x, b:1} : x)}]})), mh:()=>0, hd: head && rows.length > 1 ? 1 : 0, cw, dx:0, sz, pad, lh:1.4, plain:true, is:1};
  }
  // 세로로 합친 칸으로 이어진 줄끼리 한 묶음
  function groups(T){ const g = []; let s = 0, end = 0; for(let i=0;i<T.nr;i++){ for(const k of T.row(i)) end = Math.max(end, i + k.rs - 1); if(i >= end){ g.push([s, i + 1]); s = i + 1; end = s; } } if(s < T.nr) g.push([s, T.nr]); return g; }
  function layG(T, a, b){
    const Gp = {a, b, rh:[], C:[], H:0};
    for(let i=a;i<b;i++) for(const k of T.row(i)){
      let w = 0, x = 0; for(let q=0;q<k.c;q++) x += T.cw[q]||0; for(let q=0;q<k.cs;q++) w += T.cw[k.c+q]||0;
      const iw = Math.max(6, w - T.pad*2); let shrink = 1;
      if(k.nw){ let lg = 0; for(const bl of k.bl){ let l = 0; for(const r of bl.rs||[]){ if(r.br) l = 0; else l += width(clean(r.x), r.b ? F.b : F.r, r.sz || base); lg = Math.max(lg, l); } } if(lg > iw) shrink = Math.max(0.6, iw/lg*0.985); }   // 줄 바꿈 안 하는 칸(엑셀): 조금 넘치면 글자를 줄여 한 줄에
      else if(!T.plain){   // 쪼개면 안 되는 숫자·영문이 칸보다 조금 길면 그 칸 글자만 줄인다
        let lg = 0; for(const bl of k.bl) for(const r of bl.rs||[]) if(r.x){ const z = r.sz ? r.sz*K : base; for(const t of clean(r.x).match(/[0-9A-Za-z.,%₩$+\-:/~()]{3,}/g)||[]) lg = Math.max(lg, width(t, r.b ? F.b : F.r, z)); }
        if(lg > iw && lg < iw*1.8) shrink = Math.max(0.55, iw/lg*0.99); }
      const at = []; k.bl.forEach(bl=>{ const c = {cell:1, bg:k.bg, lh:T.lh, dsz: T.sz || Math.min(base, 10), shrink, is:T.is}; const A = atomsOf(bl, iw, c); at.push(...A); });
      while(at.length && at[at.length-1].gap) at.pop(); while(at.length && at[0].gap) at.shift();
      Gp.C.push({k, x, w, at, i:0});
    }
    solve(T, Gp, a, false); return Gp;
  }
  const left = q=>{ let h = 0; for(let j=q.i;j<q.at.length;j++) h += q.at[j].h; return h; };
  // 줄 높이: 안 합친 칸 먼저, 세로로 합친 칸이 모자라면 마지막 줄에 더한다
  function solve(T, Gp, from, part){
    const min = (T.sz || Math.min(base, 10))*T.lh + T.pad*2, need = [];
    for(let i=from;i<Gp.b;i++) Gp.rh[i] = part!==false && i===from ? part : T.plain ? min : Math.max(T.mh(i), T.mh(i) ? 6 : min*0.7);
    for(const q of Gp.C){ const e = q.k.r + q.k.rs - 1, s = Math.max(q.k.r, from); if(e < from) continue; const h = left(q) + T.pad*2; if(s===e) Gp.rh[e] = Math.max(Gp.rh[e], h); else need.push([s, e, h]); }
    need.sort((p,q)=>(p[1]-p[0]) - (q[1]-q[0])).forEach(([s,e,h])=>{ let t = 0; for(let i=s;i<=e;i++) t += Gp.rh[i]; if(t < h) Gp.rh[e] += h - t; });
    Gp.H = 0; for(let i=from;i<Gp.b;i++) Gp.H += Gp.rh[i];
  }
  // 묶음의 from~to 줄을 (x0, yt)에 그린다. cut: 마지막 줄을 중간에서 자름
  function slice(T, Gp, from, to, H, cut, x0, yt, force){
    const top = {}; let acc = 0; for(let i=from;i<to;i++){ top[i] = acc; acc += Gp.rh[i]; } top[to] = H;
    const box = Gp.C.filter(q=>q.k.r < to && q.k.r + q.k.rs > from).map(q=>{ const e = q.k.r + q.k.rs, t = top[Math.max(q.k.r, from)], b = e >= to ? H : top[e]; return {q, t, b, fin: e < to || (e===to && !cut)}; });
    for(const {q, t, b} of box) if(q.k.bg) page.drawRectangle({x:x0+q.x, y:yt-b, width:q.w, height:b-t, color:hex(q.k.bg)});
    for(const {q, t, b, fin} of box){
      const free = b - t - T.pad*2; let used = 0, j = q.i; const whole = fin && q.i===0 && q.k.r >= from;
      while(j < q.at.length && (fin || force || used + q.at[j].h <= free + 0.05)) used += q.at[j++].h;
      let yy = yt - t - T.pad - (whole && q.k.va ? Math.max(0, (free - used)*(q.k.va==="bottom" ? 1 : 0.5)) : 0);
      for(; q.i<j; q.i++){ const a = q.at[q.i]; if(!a.gap) a.draw(x0 + q.x + T.pad, yy); yy -= a.h; }
    }
    if(T.plain) for(const {q, t, b} of box) page.drawRectangle({x:x0+q.x, y:yt-b, width:q.w, height:b-t, borderColor:line, borderWidth:0.6});
    else for(const {q, t, b} of box){ const B4 = q.k.bd || [], X = x0 + q.x, seg = (s, x1, y1, x2, y2)=>{ if(s) page.drawLine({start:{x:x1,y:y1}, end:{x:x2,y:y2}, thickness: Math.min(2.4, Math.max(0.4, s.w||0.5)), color: s.c ? hex(s.c) : ink}); };
      seg(B4[0], X, yt-t, X+q.w, yt-t); seg(B4[1], X+q.w, yt-t, X+q.w, yt-b); seg(B4[2], X, yt-b, X+q.w, yt-b); seg(B4[3], X, yt-t, X, yt-b); }
  }
  // 표를 쪽에 흘린다: 묶음째 넘기되, 큰 묶음·긴 칸은 쪽 끝에서 잘라 다음 쪽에 잇는다. 쪽이 넘어가면 머리 줄을 되풀이한다
  function table(b){
    const T = norm(b, W); if(!T.nr) return;
    if(b.rich && T.nr===1 && y < PH - M - 1){ const h1 = layG(T, 0, 1).H; if(h1 < 46 && y - h1 - base*3 < M) newPage(); }   // 제목처럼 쓴 한 줄 표가 쪽 끝에 혼자 남지 않게
    const x0 = M + T.dx, full = PH - M*2, gs = groups(T); let hdr = 0;
    while(hdr < gs.length && gs[hdr][0] < T.hd) hdr++;
    const hr = hdr ? [0, gs[hdr-1][1]] : null; let hh = 0;
    if(hr){ const h = layG(T, hr[0], hr[1]); hh = h.H; if(hh > full*0.3) hh = 0; }
    const brk = first=>{ newPage(); if(hh && !first){ const h = layG(T, hr[0], hr[1]); slice(T, h, hr[0], hr[1], h.H, false, x0, y); y -= h.H; } };
    gs.forEach(([a, e], gi)=>{
      const Gp = layG(T, a, e), inHead = gi < hdr; let r = a, guard = 0;
      while(r < e && guard++ < 4000){
        const fresh = y > PH - M - (inHead ? 0 : hh) - 1; let av = y - M;
        if(gi===0 && r===a && !fresh && hh && gs[1]){ const nx = layG(T, gs[1][0], gs[1][1]); if(Gp.H + Math.min(nx.H, 60) > av && Gp.H < full*0.5){ brk(true); continue; } }   // 머리 줄만 쪽 끝에 남지 않게
        if(Gp.H <= av + 0.05){ slice(T, Gp, r, e, Gp.H, false, x0, y); y -= Gp.H; r = e; break; }
        if(!fresh && Gp.H <= full*0.3){ brk(inHead); continue; }
        let h = 0, q = r; while(q < e && h + Gp.rh[q] <= av) h += Gp.rh[q++];
        const rest = av - h, tall = Gp.rh[q] > full*0.3;
        const can = tall && rest > 40 && Gp.C.some(k=>k.k.r <= q && k.k.r + k.k.rs > q && k.i < k.at.length && k.at[k.i].h <= rest - T.pad*2);
        if(can){ const mh = Math.min(T.mh(q), Gp.rh[q]); slice(T, Gp, r, q + 1, av, true, x0, y); r = q;
          const over = Math.max(0, mh - rest), more = Gp.C.some(k=>k.k.r <= q && k.k.r + k.k.rs - 1===q && k.i < k.at.length); if(!more && over < 8){ r++; if(r >= e) break; }
          solve(T, Gp, r, r===q ? over : false); if(r===q) for(const k of Gp.C) while(k.i > 0 && k.i < k.at.length && k.at[k.i].gap) k.i++; brk(inHead); }
        else if(q > r){ slice(T, Gp, r, q, h, false, x0, y); r = q; solve(T, Gp, r, false); brk(inHead); }
        else if(!fresh) brk(inHead);
        else { slice(T, Gp, r, r + 1, Math.min(Gp.rh[r], av), false, x0, y, true); y -= Math.min(Gp.rh[r], av); r++; if(r < e) solve(T, Gp, r, false); }   // 한 쪽보다 큰 조각은 그대로 그리고 넘어간다
      }
    });
  }
  // 목록 번호
  const cnt = new Map();
  const mark = b=>{   // 묶음(list)마다 번호를 센다. 안쪽 목록은 묶음이 따로라 1부터
    if(b.mk) return b.mk;   // 원래 문서의 번호·글머리 글자 그대로(워드·한글에서 읽은 목록)
    if(!b.ord) return ["•","◦","▪"][b.lv%3];
    const nn = (cnt.get(b.list) ?? ((b.start||1)-1)) + 1; cnt.set(b.list, nn);
    return b.lv%3===0 ? nn + "." : b.lv%3===1 ? String.fromCharCode(96 + ((nn-1)%26) + 1) + "." : (["i","ii","iii","iv","v","vi","vii","viii","ix","x"][nn-1] || nn) + ".";
  };
  const HS = [0, 20, 16, 13.5, 12];
  let prevB = null;
  // 한 문단에 나란히 든 그림은 한 줄에 놓는다(로고 여러 개 등)
  const rowUp = L=>{ const o2 = []; for(const b of L){ const l = o2[o2.length-1]; if(b.t==="img" && b.pk && l && l.t==="imgs" && l.pk===b.pk) l.list.push(b); else if(b.t==="img" && b.pk) o2.push({t:"imgs", rich:1, pk:b.pk, al:b.al, list:[b]}); else o2.push(b); } return o2; };
  const deep = L=>rowUp(L).map(b=>b.t==="tbl" && b.rich ? {...b, rich:{...b.rich, cells:b.rich.cells.map(c=>({...c, bl:deep(c.bl)}))}} : b);
  if(RICH) B = deep(B);
  // 표 칸 속 그림은 먼저 넣어 둔다(칸 높이를 알아야 해서)
  const imgs = L=>L.flatMap(b=>b.t==="img" ? [b] : b.t==="imgs" ? b.list : b.t==="tbl" && b.rich ? b.rich.cells.flatMap(c=>imgs(c.bl)) : []);
  for(const b of B.filter(x=>x.rich)) for(const im of imgs([b])) if(im.data){ try{ im.im = im.ext==="png" ? await doc.embedPng(im.data) : await doc.embedJpg(im.data); }catch(_){ skipped++; } }
  for(let bi=0; bi<B.length; bi++){ const b = B[bi], nextB = B[bi+1];
    if(b.rich && b.t!=="tbl"){
      // 바로 뒤가 표인 한 줄짜리 문단(표 제목)은 표와 떨어지지 않게
      if(nextB && nextB.t==="tbl" && !b.blank && (b.rs||[]).length && y - base*7 < M && y < PH - M - 1 && (b.rs||[]).reduce((a,r)=>a + (r.x||"").length, 0) < 60) newPage();
      richBlock(b, prevB); prevB = b; continue; }
    prevB = b;
    if(b.t==="h"){ const sz = Math.max(HS[b.lv] || 12, base + 1); if(y - sz*3 < M) newPage(); para((b.rs||[]).map(r=>({...r, b:1})), {sz, before: y > PH - M - 1 ? 0 : sz*0.7, after: sz*0.4, lh:1.35}); }
    else if(b.t==="p") para(b.rs, {x: M + (b.q||0)*12 + (b.ind||0)*14, w: W - (b.q||0)*12 - (b.ind||0)*14, bar: !!b.q, color: b.q ? sub : ink});
    else if(b.t==="li"){
      const sz = base, mk = mark(b), ind = Math.max(14, width(clean(mk), F.r, sz) + 7) + b.lv*16;
      const L0 = y; void L0;
      const rs = [...(b.check ? [{x: b.check}] : []), ...(b.rs||[])];
      const L = wrap(rs, W - ind - 4 - (b.q ? 12 : 0), sz), h = sz*LH;
      L.forEach((ln, i)=>{ room(h); const yb = y - sz*1.05 - (h - sz*1.25)/2;
        if(i===0) page.drawText(clean(mk), {x: M + (b.q?12:0) + ind - width(clean(mk), F.r, sz) - 5, y: yb, size: sz, font: F.r, color: ink});
        drawLine(ln, M + (b.q?12:0) + ind, yb, sz, ink); y -= h; });
      y -= sz*0.2;
    }
    else if(b.t==="code"){ const sz = base*0.9; (b.lines||[""]).forEach(l=>para([{x: l || " ", c:1}], {sz, bg: shade, after: 0, lh: 1.45, x: M + (b.ind||0)*14, w: W - (b.ind||0)*14})); y -= base*0.6; }
    else if(b.t==="hr"){ room(12); y -= 6; page.drawLine({start:{x:M, y}, end:{x:PW-M, y}, thickness:0.6, color:line}); y -= 8; }
    else if(b.t==="pb") breakPage(b);
    else if(b.t==="tbl"){ y -= RICH ? (y > PH - M - 1 ? 0 : base*0.3) : base*0.4; table(b); y -= RICH ? base*0.5 : base*0.8; }
    else if(b.t==="img" && b.data){   // 그림: 원래 크기(pt)를 넘지 않게, 쪽 너비·높이에 맞춰 가운데
      let im = null; try{ im = b.ext==="png" ? await doc.embedPng(b.data) : await doc.embedJpg(b.data); }catch(_){ skipped++; continue; }
      let w = b.w || im.width*0.75, h = b.h || im.height*0.75; const k = Math.min(1, W/w, (PH - M*2)/h); w *= k; h *= k;
      if(y - h < M) newPage();
      page.drawImage(im, {x: M + (b.al==="left" ? 0 : b.al==="right" ? W - w : (W - w)/2), y: y - h, width: w, height: h}); y -= h + base*0.8;
    }
    else if(b.t==="title"){ para((b.rs||[]).map(r=>({...r, b:1})), {sz: 11, color: sub, after: 6}); }
  }
  // 링크 누르기
  for(const L of links){
    const a = doc.context.obj({Type:"Annot", Subtype:"Link", Rect:L.r, Border:[0,0,0], A:{Type:"Action", S:"URI", URI: PDFString.of(L.u)}});
    const ref = doc.context.register(a); const ann = L.page.node.lookup(PDFName.of("Annots"));
    if(ann) ann.push(ref); else L.page.node.set(PDFName.of("Annots"), doc.context.obj([ref]));
  }
  // 글꼴에 없던 글자(한자·이모지) 그림
  const gi = new Map();
  for(const g of glyphPuts){
    const k = g.t + (g.b ? "b" : "") + g.col.red + "," + g.col.green + "," + g.col.blue; let e = gi.get(k);
    if(!e){ const r = G.png(g.t, g.b, g.col); try{ e = {im: await doc.embedPng(r.data), r}; }catch(_){ e = {}; } gi.set(k, e); }
    if(e.im) g.page.drawImage(e.im, {x: g.x - e.r.px*g.sz, y: g.y - e.r.base*g.sz, width: e.r.w*g.sz, height: e.r.h*g.sz});
  }
  // 원래 문서의 머리말·꼬리말(글자만, 한 줄)
  const hfLine = (t, al, yy)=>{ let z = 8; const x0 = clean(t).trim(); if(!x0) return; while(z > 5 && width(x0, F.r, z) > W) z -= 0.5;
    const w = width(x0, F.r, z), at = p=>al==="right" ? p.getWidth() - M - w : al==="center" ? (p.getWidth() - w)/2 : M; pages.forEach(p=>p.drawText(x0, {x: at(p), y: typeof yy==="function" ? yy(p) : yy, size:z, font:F.r, color:sub})); };
  if(o.hdr && o.hdr.s) hfLine(o.hdr.s, o.hdr.al, p=>p.getHeight() - M*0.55);
  if(o.ftr && o.ftr.s) hfLine(o.ftr.s, o.ftr.al, o.pageNum!==false && pages.length>1 && o.ftr.al==="center" ? M*0.68 : M*0.45);
  // 쪽 번호
  if(o.pageNum!==false && pages.length>1) pages.forEach((p,i)=>{ const t = `${i+1} / ${pages.length}`; p.drawText(t, {x: p.getWidth()/2 - width(t, F.r, 8)/2, y: M*0.45, size: 8, font: F.r, color: sub}); });
  if(o.title) doc.setTitle(o.title);
  doc.setProducer("SHIFT AI 무료 도구"); doc.setCreator("SHIFT AI 무료 도구");
  const bytes = await doc.save();
  return {bytes, pages: pages.length, missing, skipped};
}
// 문서의 본문 글자 크기(가장 많이 쓴 크기)를 고른 크기(작게·보통·크게)에 맞추는 배율
function docScale(B, base){
  const n = {}; const see = rs=>(rs||[]).forEach(r=>{ if(r.sz && r.x) n[r.sz] = (n[r.sz]||0) + r.x.length; });
  const go = L=>L.forEach(b=>{ see(b.rs); if(b.t==="tbl" && b.rich) b.rich.cells.forEach(c=>go(c.bl)); });
  B.forEach(b=>{ if(b.t!=="tbl") see(b.rs); });
  if(Object.values(n).reduce((a,v)=>a+v, 0) < 200) go(B.filter(b=>b.t==="tbl"));   // 본문 글이 거의 없는 서식은 표 안 글자로
  const top = Object.entries(n).sort((a,b)=>b[1]-a[1])[0]; if(!top) return 1;
  return Math.min(1.6, Math.max(0.6, base / +top[0]));
}
// 글꼴에 없는 글자를 이 기기의 글꼴로 그리기
let GL = null;
function glyphs(){
  if(GL) return GL;
  const PX = 96, c = document.createElement("canvas"), x = c.getContext("2d", {willReadFrequently:true}), fam = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR","Noto Sans KR",sans-serif';
  const font = b=>`${b ? "700 " : ""}${PX}px ${fam}`, ws = new Map(), oks = new Map();
  const shot = t=>{ c.width = PX*2; c.height = PX*2; x.font = font(); x.textBaseline = "alphabetic"; x.fillStyle = "#000"; x.fillText(t, PX*0.3, PX*1.3); return x.getImageData(0,0,c.width,c.height).data; };
  const sum = d=>{ let h = 7, n = 0; for(let i=3;i<d.length;i+=4) if(d[i]>40){ n++; h = (h*31 + i) | 0; } return n ? h + ":" + n : ""; };
  let tofu = null;
  GL = {
    w: t=>{ let v = ws.get(t); if(v===undefined){ x.font = font(); v = x.measureText(t).width/PX || 1; ws.set(t, v); } return v; },
    ok: t=>{ let v = oks.get(t); if(v===undefined){ if(!tofu) tofu = new Set(["\u{10FFFD}", "\uFFFF", "\u{E0FF0}"].map(u=>sum(shot(u)))); const k = sum(shot(t)); v = !!k && !tofu.has(k); oks.set(t, v); } return v; },
    png: (t, b, col)=>{ const w = GL.w(t), px = 0.08, base = 0.3, W = w + px*2, H = 1.35; c.width = Math.ceil(W*PX); c.height = Math.ceil(H*PX);
      x.font = font(b); x.textBaseline = "alphabetic"; x.fillStyle = `rgb(${[col.red,col.green,col.blue].map(v=>Math.round(v*255)).join(",")})`; x.fillText(t, px*PX, (H-base)*PX);
      return {data: c.toDataURL("image/png"), w:W, h:H, px, base}; }
  };
  return GL;
}
window.SHIFT_PDFW = {make, script};
})();
