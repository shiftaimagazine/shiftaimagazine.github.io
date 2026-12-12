// SHIFT AI 무료 도구 공용 — 글·표를 한국어 PDF 로 쓰기. 워드·한글·엑셀·AI 답변 → PDF 도구가 같이 쓴다.
// 블록 모양은 /assets/doc-model.js 와 같다({t:'h'|'p'|'li'|'code'|'tbl'|'hr'|'pb'|'img'}). 그림(img)은 PNG·JPG 바이트(data, ext)만 받는다. 쪽 배치(줄 바꿈·쪽 넘김·표 머리 줄 되풀이)는 여기서 직접 한다.
// PDF 는 /lib/pdf-lib/(MIT)로 쓰고, 글꼴은 /lib/fonts/pretendard/ 의 프리텐다드(OFL-1.1, 원본 그대로)를 @pdf-lib/fontkit(MIT)으로 넣되 쓴 글자만 담는다(subset).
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
  const [reg, bold] = await Promise.all([getFont("Regular"), needBold ? getFont("Bold") : null]);
  padFix(reg);
  const F = {r: await doc.embedFont(reg, {subset:true})}; F.b = bold ? await doc.embedFont(bold, {subset:true}) : F.r;
  const fk = F.r.embedder && F.r.embedder.font;   // 글꼴에 없는 글자(이모지 등)는 빼고 센다
  let missing = 0, skipped = 0;
  const okc = new Map();
  const clean = s=>{ let out = ""; for(const ch of String(s).replace(/\t/g, "    ")){ const c = ch.codePointAt(0);
      if(c<32) continue; let ok = okc.get(c); if(ok===undefined){ ok = !fk || fk.hasGlyphForCodePoint(c); okc.set(c, ok); }
      if(ok) out += ch; else if(c!==0xFE0F && c!==0x200D){ missing++; } }
    return out; };
  const [pw0, ph0] = SIZES[o.page||"A4"] || SIZES.A4, land = !!o.landscape;
  const PW = (land ? ph0 : pw0)*PT, PH = (land ? pw0 : ph0)*PT, M = (o.margin ?? 18)*PT;
  const base = o.size || 10.5, LH = o.lh || 1.6, W = PW - M*2;
  const ink = rgb(0.1,0.1,0.1), sub = rgb(0.35,0.35,0.35), line = rgb(0.75,0.75,0.75), link = rgb(0.02,0.39,0.76), shade = rgb(0.95,0.95,0.95);
  let page, y;
  const pages = [];
  const newPage = ()=>{ page = doc.addPage([PW, PH]); pages.push(page); y = PH - M; };
  newPage();
  const room = h=>{ if(y - h < M){ newPage(); return true; } return false; };
  const width = (t, f, sz)=>f.widthOfTextAtSize(t, sz);
  // 글자 덩어리 → 낱말(어절) 조각. 줄은 빈칸에서만 바꾸고, 한 줄보다 긴 낱말(주소 등)만 글자 단위로 자른다
  function pieces(rs){
    const P = [];
    for(const r of rs||[]){
      if(r.br){ P.push({br:1}); continue; }
      const f = r.b ? F.b : F.r;
      String(r.x||"").split("\n").forEach((ln, i)=>{
        if(i) P.push({br:1});
        for(const x of clean(ln).match(/\S+|\s+/g) || []) P.push({x, f, u:r.u, c:r.c, s:r.s, sp:/^\s+$/.test(x)});
      });
    }
    return P;
  }
  // 한 줄씩 나누기: [{items:[{x,f,w,u}], w}]
  function wrap(rs, maxW, sz){
    const L = []; let cur = [], cw = 0;
    const push = ()=>{ while(cur.length && cur[cur.length-1].sp){ cw -= cur.pop().w; } L.push({items:cur, w:cw}); cur = []; cw = 0; };
    for(const p of pieces(rs)){
      if(p.br){ push(); continue; }
      let w = width(p.x, p.f, sz);
      if(p.sp && !cur.length && !p.c) continue;
      if(cw + w > maxW && cur.length){ push(); if(p.sp) continue; }
      if(w > maxW){   // 너무 긴 낱말(주소 등)은 글자 단위로 자른다
        let buf = "";
        for(const ch of p.x){ const cw2 = width(buf + ch, p.f, sz); if(cw + cw2 > maxW && (buf || cur.length)){ if(buf){ cur.push({...p, x:buf, w:width(buf,p.f,sz)}); cw += width(buf,p.f,sz); } push(); buf = ch; } else buf += ch; }
        if(buf){ const bw = width(buf, p.f, sz); cur.push({...p, x:buf, w:bw}); cw += bw; }
        continue;
      }
      cur.push({...p, w}); cw += w;
    }
    if(cur.length || !L.length) push();
    return L;
  }
  const links = [];
  function drawLine(ln, x, yb, sz, color, align, boxW){
    let dx = align==="right" ? boxW - ln.w : align==="center" ? (boxW - ln.w)/2 : 0;
    for(const it of ln.items){
      if(!it.sp) page.drawText(it.x, {x: x+dx, y: yb, size: sz, font: it.f, color: it.u ? link : (it.c ? rgb(0.25,0.25,0.25) : color)});
      if(it.u){ page.drawLine({start:{x:x+dx, y:yb-1.2}, end:{x:x+dx+it.w, y:yb-1.2}, thickness:0.5, color:link}); links.push({page, r:[x+dx, yb-2, x+dx+it.w, yb+sz], u:it.u}); }
      if(it.s && !it.sp) page.drawLine({start:{x:x+dx, y:yb+sz*0.32}, end:{x:x+dx+it.w, y:yb+sz*0.32}, thickness:0.6, color});
      dx += it.w;
    }
  }
  function para(rs, {sz=base, x=M, w=W, color=ink, before=0, after=sz*0.55, lh=LH, align, bar, bg}={}){
    const L = wrap(rs, w - (bar ? 10 : 0) - (bg ? 8 : 0), sz), h = sz*lh;
    y -= before; if(y < M + h) newPage();
    L.forEach((ln,i)=>{
      if(room(h)) {}
      const yb = y - sz*1.05 - (h - sz*1.25)/2;
      if(bg) page.drawRectangle({x, y: y - h, width: w, height: h, color: bg});
      if(bar) page.drawRectangle({x, y: y - h, width: 2.2, height: h, color: line});
      drawLine(ln, x + (bar ? 10 : 0) + (bg ? 4 : 0), yb, sz, color, align, w - (bar ? 10 : 0));
      y -= h;
      void i;
    });
    y -= after;
  }
  // 표: 열 너비는 글자 길이에 맞춰 나누고, 쪽이 넘어가면 머리 줄을 되풀이한다
  function table(b){
    const rows = b.rows || []; if(!rows.length) return;
    const n = Math.max(...rows.map(r=>r.length)); if(!n) return;
    let sz = o.tableSize || Math.min(base, 10), pad = 4;
    const natural = c=>Math.max(16, ...rows.map((r,ri)=>Math.min(260, ...[width(clean((r[c]||[]).map(x=>x.x||"").join("")), ri===0 ? F.b : F.r, sz) + pad*2])));
    const minW = c=>Math.max(14, ...rows.map(r=>{ const t = clean((r[c]||[]).map(x=>x.x||"").join("")); const longest = (t.match(/[^\sᄀ-ᇿ　-鿿가-힯]+/g)||[""]).reduce((a,s)=>s.length>a.length?s:a, ""); return Math.min(90, width(longest, F.r, sz) + pad*2); }));
    let nat = Array.from({length:n}, (_,c)=>natural(c));
    const tot = nat.reduce((a,v)=>a+v, 0);
    let cw;
    if(tot <= W) cw = nat.map(v=>v*W/tot > v*1.6 ? v + (W - tot)/n : v*W/tot);
    else { const mn = Array.from({length:n}, (_,c)=>minW(c)), mt = mn.reduce((a,v)=>a+v,0);
      if(mt >= W) cw = mn.map(v=>v*W/mt);
      else { const extra = W - mt, want = nat.map((v,i)=>Math.max(0, v - mn[i])), wt = want.reduce((a,v)=>a+v,0) || 1; cw = mn.map((v,i)=>v + extra*want[i]/wt); } }
    const sum = cw.reduce((a,v)=>a+v,0); cw = cw.map(v=>v*W/sum);
    const head = b.head!==false;
    const layout = (r, ri)=>{ const cells = Array.from({length:n}, (_,c)=>wrap((r[c]||[]).map(x=>ri===0 && head ? {...x, b:1} : x), cw[c] - pad*2, sz)); return {cells, h: Math.max(...cells.map(L=>L.length)) * sz*1.4 + pad*2}; };
    const H0 = head ? layout(rows[0], 0) : null;
    const drawRow = (lay, ri)=>{
      let x = M;
      if(ri===0 && head) page.drawRectangle({x:M, y:y-lay.h, width:W, height:lay.h, color:shade});
      lay.cells.forEach((L,c)=>{
        L.forEach((ln,k)=>drawLine(ln, x + pad, y - pad - sz*1.05 - k*sz*1.4 - sz*0.1, sz, ink, (b.align||[])[c], cw[c] - pad*2));
        page.drawRectangle({x, y:y-lay.h, width:cw[c], height:lay.h, borderColor:line, borderWidth:0.6});
        x += cw[c];
      });
      y -= lay.h;
    };
    y -= base*0.4;
    rows.forEach((r, ri)=>{
      const lay = ri===0 && H0 ? H0 : layout(r, ri);
      if(y - lay.h < M){ newPage(); if(head && ri>0) drawRow(H0, 0); }
      drawRow(lay, ri);
    });
    y -= base*0.8;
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
  for(const b of B){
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
    else if(b.t==="pb"){ if(y < PH - M - 1) newPage(); }
    else if(b.t==="tbl") table(b);
    else if(b.t==="img" && b.data){   // 그림: 원래 크기(pt)를 넘지 않게, 쪽 너비·높이에 맞춰 가운데
      let im = null; try{ im = b.ext==="png" ? await doc.embedPng(b.data) : await doc.embedJpg(b.data); }catch(_){ skipped++; continue; }
      let w = b.w || im.width*0.75, h = b.h || im.height*0.75; const k = Math.min(1, W/w, (PH - M*2)/h); w *= k; h *= k;
      if(y - h < M) newPage();
      page.drawImage(im, {x: M + (W - w)/2, y: y - h, width: w, height: h}); y -= h + base*0.8;
    }
    else if(b.t==="title"){ para((b.rs||[]).map(r=>({...r, b:1})), {sz: 11, color: sub, after: 6}); }
  }
  // 링크 누르기
  for(const L of links){
    const a = doc.context.obj({Type:"Annot", Subtype:"Link", Rect:L.r, Border:[0,0,0], A:{Type:"Action", S:"URI", URI: PDFString.of(L.u)}});
    const ref = doc.context.register(a); const ann = L.page.node.lookup(PDFName.of("Annots"));
    if(ann) ann.push(ref); else L.page.node.set(PDFName.of("Annots"), doc.context.obj([ref]));
  }
  // 쪽 번호
  if(o.pageNum!==false && pages.length>1) pages.forEach((p,i)=>{ const t = `${i+1} / ${pages.length}`; p.drawText(t, {x: PW/2 - width(t, F.r, 8)/2, y: M*0.45, size: 8, font: F.r, color: sub}); });
  if(o.title) doc.setTitle(o.title);
  doc.setProducer("SHIFT AI 무료 도구"); doc.setCreator("SHIFT AI 무료 도구");
  const bytes = await doc.save();
  return {bytes, pages: pages.length, missing, skipped};
}
window.SHIFT_PDFW = {make, script};
})();
