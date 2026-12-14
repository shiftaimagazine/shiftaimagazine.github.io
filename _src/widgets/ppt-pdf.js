// SHIFT AI 무료 도구 — PPT → PDF. .pptx 를 /lib/jszip/(MIT)로 풀어 슬라이드 XML 을 직접 읽고, 공용 /assets/pdf-kit.js(pdf-lib + 프리텐다드)로
// 슬라이드 한 장을 PDF 한 쪽에 같은 자리로 그린다. 글자는 글자 그대로(찾기·복사 됨), 그림은 원본 그대로 넣는다.
// 읽는 것: 슬라이드 크기, 마스터·레이아웃(배경·장식 도형·개체 틀 자리·글자 모양 상속), 테마 색, 글 상자(줄 바꿈·정렬·글머리 기호·번호·자동 맞춤),
//   그림(자르기), 기본 도형(사각형·둥근 사각형·타원·삼각형·화살표·갈매기 등)과 자유형, 선, 묶은 도형, 회전, 표, 스마트아트(그려 둔 모양).
// 못 하는 것: 차트(자리만 표시), EMF·WMF 그림, 그러데이션(평균 색), 그림자·3D·애니메이션, 원래 글꼴(프리텐다드로 바뀜), 기울임은 비스듬히 흉내.
// 파일은 이 브라우저 안에서만 다룬다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("ppDrop")) return;
const KIT = "/assets/pdf-kit.js", MAXF = 10, EMU = 12700;
const kit = ()=>new Promise((ok,no)=>{ if(window.SHIFT_PK) return ok(window.SHIFT_PK); const s = document.createElement("script"); s.src = KIT; s.onload = ()=>ok(window.SHIFT_PK); s.onerror = ()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
let K = null, files = [], busy = false, outs = [];

// ---------- XML 도우미(이름공간은 localName 으로만 본다) ----------
const kids = (el, n)=>el ? [...el.children].filter(c=>c.localName===n) : [];
const kid = (el, n)=>el ? [...el.children].find(c=>c.localName===n) || null : null;
const path = (el, ...ns)=>{ for(const n of ns){ el = kid(el, n); if(!el) return null; } return el; };
const desc = (el, n)=>el ? el.getElementsByTagNameNS("*", n)[0] || null : null;
const att = (el, n, d)=>{ if(!el) return d; const v = el.getAttribute(n); return v==null ? d : v; };
const num = (el, n, d)=>{ const v = att(el, n, null); return v==null || v==="" ? d : +v; };
const RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rid = (el, n)=>el ? (el.getAttributeNS(RNS, n) || el.getAttribute("r:" + n)) : null;
const parseXml = s=>new DOMParser().parseFromString(s, "application/xml");
const dirOf = p=>p.slice(0, p.lastIndexOf("/") + 1);
function resolve(base, t){ if(t.startsWith("/")) return t.slice(1); const parts = (dirOf(base) + t).split("/"), out = []; for(const x of parts){ if(x==="..") out.pop(); else if(x!=="." && x!=="") out.push(x); } return out.join("/"); }

// ---------- 색 ----------
const PRST = {black:"000000", white:"FFFFFF", red:"FF0000", green:"008000", blue:"0000FF", yellow:"FFFF00", gray:"808080", grey:"808080", darkGray:"A9A9A9", lightGray:"D3D3D3", orange:"FFA500", navy:"000080", purple:"800080"};
function rgb2hsl(r, g, b){ const mx = Math.max(r,g,b), mn = Math.min(r,g,b), l = (mx+mn)/2; let h = 0, s = 0; if(mx!==mn){ const d = mx-mn; s = l>0.5 ? d/(2-mx-mn) : d/(mx+mn); h = mx===r ? (g-b)/d + (g<b?6:0) : mx===g ? (b-r)/d + 2 : (r-g)/d + 4; h /= 6; } return [h, s, l]; }
function hsl2rgb(h, s, l){ if(!s) return [l,l,l]; const f = (p,q,t)=>{ if(t<0) t+=1; if(t>1) t-=1; return t<1/6 ? p+(q-p)*6*t : t<1/2 ? q : t<2/3 ? p+(q-p)*(2/3-t)*6 : p; }; const q = l<0.5 ? l*(1+s) : l+s-l*s, p = 2*l-q; return [f(p,q,h+1/3), f(p,q,h), f(p,q,h-1/3)]; }
const toLin = c=>c <= 0.04045 ? c/12.92 : Math.pow((c + 0.055)/1.055, 2.4), fromLin = c=>{ c = Math.max(0, Math.min(1, c)); return c <= 0.0031308 ? c*12.92 : 1.055*Math.pow(c, 1/2.4) - 0.055; };
function colorOf(ce, C){   // ce: 색 요소(srgbClr·schemeClr …) → {r,g,b,a} 0~1
  if(!ce) return null;
  let hex = null, n = ce.localName;
  if(n==="srgbClr") hex = att(ce, "val");
  else if(n==="schemeClr"){ let v = att(ce, "val"); if(v==="phClr") return C.ph ? {...C.ph} : null; v = (C.map && C.map[v]) || v; hex = C.theme[v]; }
  else if(n==="sysClr") hex = att(ce, "lastClr") || (att(ce, "val")==="window" ? "FFFFFF" : "000000");
  else if(n==="prstClr") hex = PRST[att(ce, "val")] || "000000";
  else if(n==="scrgbClr"){ hex = [num(ce,"r",0), num(ce,"g",0), num(ce,"b",0)].map(v=>Math.round(Math.min(1, v/100000)*255).toString(16).padStart(2,"0")).join(""); }
  else if(n==="hslClr"){ const c = hsl2rgb(num(ce,"hue",0)/21600000, num(ce,"sat",0)/100000, num(ce,"lum",0)/100000); hex = c.map(v=>Math.round(v*255).toString(16).padStart(2,"0")).join(""); }
  if(!hex || !/^[0-9a-f]{6}$/i.test(hex)) return null;
  let r = parseInt(hex.slice(0,2),16)/255, g = parseInt(hex.slice(2,4),16)/255, b = parseInt(hex.slice(4,6),16)/255, a = 1;
  for(const m of ce.children){ const v = num(m, "val", 0)/100000;
    if(m.localName==="alpha") a = v;
    else if(m.localName==="tint"){ [r,g,b] = [r,g,b].map(c=>fromLin(toLin(c)*v + (1 - v))); }   // 파워포인트는 tint·shade 를 선형 빛 공간에서 섞는다
    else if(m.localName==="shade"){ [r,g,b] = [r,g,b].map(c=>fromLin(toLin(c)*v)); }
    else if(["lumMod","lumOff","satMod"].includes(m.localName)){ let [h,s,l] = rgb2hsl(r,g,b); if(m.localName==="lumMod") l *= v; else if(m.localName==="lumOff") l += v; else s *= v; [r,g,b] = hsl2rgb(h, Math.max(0,Math.min(1,s)), Math.max(0,Math.min(1,l))); } }
  return {r, g, b, a};
}
const colorIn = (el, C)=>el ? colorOf([...el.children].find(c=>/Clr$/.test(c.localName)), C) : null;
const toRgb = c=>window.PDFLib.rgb(Math.max(0,Math.min(1,c.r)), Math.max(0,Math.min(1,c.g)), Math.max(0,Math.min(1,c.b)));
// 채우기: {c:색} | {img:rid} | {none:1} | null(정하지 않음)
function fillOf(el, C){
  if(!el) return null;
  for(const f of el.children){
    if(f.localName==="noFill") return {none:1};
    if(f.localName==="solidFill") return {c: colorIn(f, C)};
    if(f.localName==="gradFill"){ const gs = kids(kid(f, "gsLst"), "gs").map(g=>colorIn(g, C)).filter(Boolean); if(!gs.length) return null;
      const lin = kid(f, "lin"); return {c: {r: gs.reduce((a,c)=>a+c.r,0)/gs.length, g: gs.reduce((a,c)=>a+c.g,0)/gs.length, b: gs.reduce((a,c)=>a+c.b,0)/gs.length, a: gs[0].a}, grad: gs, ang: lin ? num(lin, "ang", 0)/60000 : null}; }
    if(f.localName==="pattFill") return {c: colorIn(kid(f, "fgClr"), C)};
    if(f.localName==="blipFill") return {img: rid(kid(f, "blip"), "embed"), src: kid(f, "srcRect")};
    if(f.localName==="grpFill") return C.grp || null;
  }
  return null;
}
function lineOf(spPr, style, C){
  const ln = kid(spPr, "ln");
  if(ln){ const f = fillOf(ln, C); if(f && f.none) return null;
    const w = num(ln, "w", 9525)/EMU, c = f && f.c ? f.c : (style ? colorIn(kid(style, "lnRef"), C) : null);
    return c ? {c, w: Math.max(0.25, w), dash: att(kid(ln, "prstDash"), "val", "solid")} : null; }
  if(style){ const r = kid(style, "lnRef"); if(r && num(r, "idx", 0) > 0){ const c = colorIn(r, C); return c ? {c, w: 0.75 * Math.max(1, num(r, "idx", 1)), dash:"solid"} : null; } }
  return null;
}

// ---------- 도형 모양(SVG 경로, 왼쪽 위 0, 아래로 +) ----------
const adj = (geom, name, d)=>{ const g = kids(kid(geom, "avLst"), "gd").find(x=>att(x, "name")===name || (name==="adj1" && att(x,"name")==="adj")) ; if(!g) return d; const m = /val\s+(-?\d+)/.exec(att(g, "fmla", "")); return m ? +m[1] : d; };
const P = pts=>"M" + pts.map(p=>p.map(v=>+v.toFixed(2)).join(" ")).join(" L") + " Z";
function ellipsePath(w, h){ const k = 0.5523, rx = w/2, ry = h/2; return `M ${w} ${ry} C ${w} ${ry+ry*k} ${rx+rx*k} ${h} ${rx} ${h} C ${rx-rx*k} ${h} 0 ${ry+ry*k} 0 ${ry} C 0 ${ry-ry*k} ${rx-rx*k} 0 ${rx} 0 C ${rx+rx*k} 0 ${w} ${ry-ry*k} ${w} ${ry} Z`; }
function roundRectPath(w, h, r){ r = Math.max(0, Math.min(r, w/2, h/2)); const k = 0.5523*r; return `M ${r} 0 L ${w-r} 0 C ${w-r+k} 0 ${w} ${r-k} ${w} ${r} L ${w} ${h-r} C ${w} ${h-r+k} ${w-r+k} ${h} ${w-r} ${h} L ${r} ${h} C ${r-k} ${h} 0 ${h-r+k} 0 ${h-r} L 0 ${r} C 0 ${r-k} ${r-k} 0 ${r} 0 Z`; }
function presetPath(prst, w, h, geom){
  const ss = Math.min(w, h), a = (n, d)=>adj(geom, n, d)/100000;
  switch(prst){
    case "rect": case "flowChartProcess": case "textBox": return null;
    case "roundRect": case "flowChartAlternateProcess": return roundRectPath(w, h, ss*a("adj", 16667));
    case "flowChartTerminator": return roundRectPath(w, h, ss/2);
    case "ellipse": case "flowChartConnector": return ellipsePath(w, h);
    case "triangle": { const x = w*a("adj", 50000); return P([[x,0],[w,h],[0,h]]); }
    case "rtTriangle": return P([[0,0],[w,h],[0,h]]);
    case "diamond": case "flowChartDecision": return P([[w/2,0],[w,h/2],[w/2,h],[0,h/2]]);
    case "parallelogram": case "flowChartInputOutput": { const o = Math.min(w, ss*a("adj", 25000)); return P([[o,0],[w,0],[w-o,h],[0,h]]); }
    case "trapezoid": { const o = Math.min(w/2, ss*a("adj", 25000)); return P([[o,0],[w-o,0],[w,h],[0,h]]); }
    case "pentagon": return P([[w/2,0],[w,h*0.38],[w*0.81,h],[w*0.19,h],[0,h*0.38]]);
    case "hexagon": { const o = Math.min(w/2, ss*a("adj", 25000)); return P([[o,0],[w-o,0],[w,h/2],[w-o,h],[o,h],[0,h/2]]); }
    case "octagon": { const o = Math.min(w/2, h/2, ss*a("adj", 29289)); return P([[o,0],[w-o,0],[w,o],[w,h-o],[w-o,h],[o,h],[0,h-o],[0,o]]); }
    case "homePlate": { const o = Math.min(w, ss*a("adj", 50000)); return P([[0,0],[w-o,0],[w,h/2],[w-o,h],[0,h]]); }
    case "chevron": { const o = Math.min(w, ss*a("adj", 50000)); return P([[0,0],[w-o,0],[w,h/2],[w-o,h],[0,h],[o,h/2]]); }
    case "rightArrow": case "leftArrow": { const sh = h*a("adj1", 50000), hd = Math.min(w, ss*a("adj2", 50000)), t = (h-sh)/2;
      const pts = [[0,t],[w-hd,t],[w-hd,0],[w,h/2],[w-hd,h],[w-hd,h-t],[0,h-t]]; return P(prst==="leftArrow" ? pts.map(([x,y])=>[w-x,y]) : pts); }
    case "upArrow": case "downArrow": { const sw = w*a("adj1", 50000), hd = Math.min(h, ss*a("adj2", 50000)), t = (w-sw)/2;
      const pts = [[t,h],[t,hd],[0,hd],[w/2,0],[w,hd],[w-t,hd],[w-t,h]]; return P(prst==="downArrow" ? pts.map(([x,y])=>[x,h-y]) : pts); }
    case "leftRightArrow": { const sh = h*a("adj1", 50000), hd = Math.min(w/2, ss*a("adj2", 50000)), t = (h-sh)/2; return P([[0,h/2],[hd,0],[hd,t],[w-hd,t],[w-hd,0],[w,h/2],[w-hd,h],[w-hd,h-t],[hd,h-t],[hd,h]]); }
    case "star5": { const out = []; for(let i=0;i<10;i++){ const r = i%2 ? 0.38 : 0.5, t = -Math.PI/2 + i*Math.PI/5; out.push([w/2 + Math.cos(t)*w*r, h*0.52 + Math.sin(t)*h*r*1.05]); } return P(out); }
    case "plus": case "mathPlus": { const o = ss*a("adj", 25000); return P([[o,0],[w-o,0],[w-o,o],[w,o],[w,h-o],[w-o,h-o],[w-o,h],[o,h],[o,h-o],[0,h-o],[0,o],[o,o]]); }
    case "snip1Rect": { const o = ss*a("adj", 16667); return P([[0,0],[w-o,0],[w,o],[w,h],[0,h]]); }
    case "round2SameRect": { const r = ss*a("adj1", 16667), k = 0.5523*r; return `M ${r} 0 L ${w-r} 0 C ${w-r+k} 0 ${w} ${r-k} ${w} ${r} L ${w} ${h} L 0 ${h} L 0 ${r} C 0 ${r-k} ${r-k} 0 ${r} 0 Z`; }
    case "donut": return ellipsePath(w, h);
    case "wedgeRoundRectCallout": return roundRectPath(w, h, ss*0.1667);
    case "can": case "cube": case "flowChartDocument": case "wedgeRectCallout": return null;
    default: return undefined;   // 모르는 모양
  }
}
// 도형 안 글 자리(OOXML 도형 정의의 rect 를 어림) → [왼, 위, 오른, 아래]
function txRect(prst, w, h, geom){
  const ss = Math.min(w, h), a = (n, d)=>adj(geom, n, d)/100000;
  switch(prst){
    case "ellipse": case "flowChartConnector": case "donut": return [w*0.146, h*0.146, w*0.854, h*0.854];
    case "triangle": { const x1 = w*a("adj", 50000)/2; return [x1, h/2, x1 + w/2, h]; }
    case "rtTriangle": return [w/12, h*7/12, w*7/12, h*11/12];
    case "diamond": case "flowChartDecision": return [w/4, h/4, w*3/4, h*3/4];
    case "roundRect": case "flowChartAlternateProcess": { const r = ss*a("adj", 16667)*0.29289; return [r, r, w-r, h-r]; }
    case "chevron": { const o = Math.min(w, ss*a("adj", 50000)); return [o, 0, w - o, h]; }
    case "homePlate": { const o = Math.min(w, ss*a("adj", 50000)); return [0, 0, w - o/2, h]; }
    case "rightArrow": { const sh = h*a("adj1", 50000), hd = Math.min(w, ss*a("adj2", 50000)); return [0, (h-sh)/2, w - hd*(sh/h)/2, h - (h-sh)/2]; }
    case "leftArrow": { const sh = h*a("adj1", 50000), hd = Math.min(w, ss*a("adj2", 50000)); return [hd*(sh/h)/2, (h-sh)/2, w, h - (h-sh)/2]; }
    case "parallelogram": case "trapezoid": { const o = Math.min(w/2, ss*a("adj", 25000)); return [o*0.67, h*0.1, w - o*0.67, h*0.9]; }
    case "hexagon": case "octagon": { const o = Math.min(w/2, ss*a("adj", 25000)); return [o*0.5, h*0.1, w - o*0.5, h*0.9]; }
    case "star5": return [w*0.31, h*0.38, w*0.69, h*0.76];
    case "pentagon": return [w*0.19, h*0.38, w*0.81, h];
    default: return [0, 0, w, h];
  }
}
function custPath(geom, w, h){
  let d = "";
  for(const pth of kids(kid(geom, "pathLst"), "path")){
    const pw = num(pth, "w", 0) || w*EMU, ph = num(pth, "h", 0) || h*EMU, sx = w/pw, sy = h/ph;
    const pt = el=>{ const p = kid(el, "pt"); return [num(p, "x", 0)*sx, num(p, "y", 0)*sy]; };
    let cur = [0, 0];
    for(const c of pth.children){
      if(c.localName==="moveTo"){ cur = pt(c); d += `M ${cur[0]} ${cur[1]} `; }
      else if(c.localName==="lnTo"){ cur = pt(c); d += `L ${cur[0]} ${cur[1]} `; }
      else if(c.localName==="cubicBezTo"){ const p = kids(c, "pt").map(e=>[num(e,"x",0)*sx, num(e,"y",0)*sy]); if(p.length===3){ d += `C ${p[0][0]} ${p[0][1]} ${p[1][0]} ${p[1][1]} ${p[2][0]} ${p[2][1]} `; cur = p[2]; } }
      else if(c.localName==="quadBezTo"){ const p = kids(c, "pt").map(e=>[num(e,"x",0)*sx, num(e,"y",0)*sy]); if(p.length===2){ d += `Q ${p[0][0]} ${p[0][1]} ${p[1][0]} ${p[1][1]} `; cur = p[1]; } }
      else if(c.localName==="close") d += "Z ";
      else if(c.localName==="arcTo"){   // 타원 호 → 선분 여러 개
        const wR = num(c,"wR",0)*sx, hR = num(c,"hR",0)*sy, st = num(c,"stAng",0)/60000*Math.PI/180, sw = num(c,"swAng",0)/60000*Math.PI/180;
        const cx = cur[0] - wR*Math.cos(st), cy = cur[1] - hR*Math.sin(st), n = Math.max(2, Math.ceil(Math.abs(sw)/(Math.PI/12)));
        for(let i=1;i<=n;i++){ const t = st + sw*i/n; cur = [cx + wR*Math.cos(t), cy + hR*Math.sin(t)]; d += `L ${cur[0]} ${cur[1]} `; }
      }
    }
  }
  return d.trim() || null;
}

// ---------- 글자 ----------
const LV = ["lvl1pPr","lvl2pPr","lvl3pPr","lvl4pPr","lvl5pPr","lvl6pPr","lvl7pPr","lvl8pPr","lvl9pPr"];
function mergeP(dst, p, C){   // a:pPr 계열 → 문단 속성
  if(!p) return dst;
  for(const k of ["algn","marL","indent","lvl"]) if(p.hasAttribute(k)) dst[k] = k==="algn" ? p.getAttribute(k) : +p.getAttribute(k);
  for(const c of p.children){
    const n = c.localName;
    if(n==="lnSpc"||n==="spcBef"||n==="spcAft"){ const pc = kid(c, "spcPct"), pt = kid(c, "spcPts"); dst[n] = pc ? {pct: num(pc,"val",100000)/100000} : pt ? {pt: num(pt,"val",0)/100} : dst[n]; }
    else if(n==="buNone") dst.bu = null;
    else if(n==="buChar") dst.bu = {ch: att(c, "char", "•")};
    else if(n==="buAutoNum") dst.bu = {num: att(c, "type", "arabicPeriod"), start: num(c, "startAt", 1)};
    else if(n==="buFont") dst.buFont = att(c, "typeface", "");
    else if(n==="buClr") dst.buClr = colorIn(c, C);
    else if(n==="buSzPct") dst.buSz = num(c, "val", 100000)/100000;
    else if(n==="defRPr") dst.r = mergeR({...(dst.r||{})}, c, C);
  }
  return dst;
}
function mergeR(dst, r, C){
  if(!r) return dst;
  if(r.hasAttribute("sz")) dst.sz = num(r, "sz", 1800)/100;
  if(r.hasAttribute("b")) dst.b = r.getAttribute("b")==="1" || r.getAttribute("b")==="true";
  if(r.hasAttribute("i")) dst.i = r.getAttribute("i")==="1" || r.getAttribute("i")==="true";
  if(r.hasAttribute("u")) dst.u = r.getAttribute("u")!=="none";
  if(r.hasAttribute("strike")) dst.s = r.getAttribute("strike")!=="noStrike";
  if(r.hasAttribute("baseline")) dst.base = num(r, "baseline", 0)/100000;
  if(r.hasAttribute("cap")) dst.cap = r.getAttribute("cap");
  const f = fillOf(r, C); if(f && f.c) dst.c = f.c;
  return dst;
}
function mergeBody(dst, b){
  if(!b) return dst;
  for(const k of ["lIns","tIns","rIns","bIns"]) if(b.hasAttribute(k)) dst[k] = num(b, k, 0)/EMU;
  for(const k of ["anchor","wrap","vert","anchorCtr"]) if(b.hasAttribute(k)) dst[k] = b.getAttribute(k);
  const na = kid(b, "normAutofit"); if(na){ dst.scale = num(na, "fontScale", 100000)/100000; dst.lnRed = num(na, "lnSpcReduction", 0)/100000; }
  if(kid(b, "noAutofit") || kid(b, "spAutoFit")){ dst.scale = 1; dst.lnRed = 0; }
  return dst;
}
const ROMAN = n=>{ const t = [[1000,"M"],[900,"CM"],[500,"D"],[400,"CD"],[100,"C"],[90,"XC"],[50,"L"],[40,"XL"],[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]]; let s = ""; for(const [v,c] of t) while(n>=v){ s += c; n -= v; } return s; };
function autoNum(type, n){
  const al = String.fromCharCode(96 + ((n-1)%26) + 1), base = /^alphaLc/.test(type) ? al : /^alphaUc/.test(type) ? al.toUpperCase() : /^romanLc/.test(type) ? ROMAN(n).toLowerCase() : /^romanUc/.test(type) ? ROMAN(n) : /circleNum/.test(type) ? String.fromCharCode(0x2460 + Math.min(19, n-1)) : /^ea|hangul|ganada/i.test(type) ? "가나다라마바사아자차카타파하"[(n-1)%14] : String(n);
  return /ParenBoth/.test(type) ? `(${base})` : /ParenR/.test(type) ? `${base})` : /Period/.test(type) ? `${base}.` : /Plain/.test(type) ? base : `${base}.`;
}

// ---------- 슬라이드 읽고 그리기 ----------
async function convert(f, prog){
  const JSZip = await K.zip(), L = await K.lib();
  let z; try{ z = await JSZip.loadAsync(await f.arrayBuffer()); }catch(_){ throw new Error("파워포인트 파일을 열지 못했습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다."); }
  const xmlCache = new Map(), relCache = new Map();
  const xml = async p=>{ if(xmlCache.has(p)) return xmlCache.get(p); const e = z.file(p); const d = e ? parseXml(await e.async("string")) : null; xmlCache.set(p, d); return d; };
  const rels = async p=>{ if(relCache.has(p)) return relCache.get(p); const rp = dirOf(p) + "_rels/" + p.slice(p.lastIndexOf("/")+1) + ".rels", d = await xml(rp), m = {};
    if(d) for(const r of d.documentElement.children){ const t = att(r, "Target", ""); m[att(r, "Id")] = {t: att(r, "TargetMode")==="External" ? null : resolve(p, t), type: att(r, "Type", "")}; }
    relCache.set(p, m); return m; };
  const pres = await xml("ppt/presentation.xml"); if(!pres) throw new Error("파워포인트(.pptx) 파일에서 슬라이드를 찾지 못했습니다.");
  const pr = await rels("ppt/presentation.xml"), sz = desc(pres.documentElement, "sldSz");
  const SW = num(sz, "cx", 9144000)/EMU, SH = num(sz, "cy", 6858000)/EMU;
  const defTxt = desc(pres.documentElement, "defaultTextStyle");
  const order = kids(desc(pres.documentElement, "sldIdLst"), "sldId").map(s=>pr[rid(s, "id")]).filter(Boolean).map(r=>r.t);
  const doc = await L.PDFDocument.create(), F = {r: await K.font(doc, "Regular"), b: await K.font(doc, "Bold")};
  const fk = F.r.embedder && F.r.embedder.font, okc = new Map();
  const clean = s=>{ let o = ""; for(const ch of s){ const c = ch.codePointAt(0); if(c<32 && c!==9) continue; let ok = okc.get(c); if(ok===undefined){ ok = !fk || fk.hasGlyphForCodePoint(c); okc.set(c, ok); } o += ok ? (c===9 ? "    " : ch) : (c===0xF0B7 || c===0xF0A7 || c===0xF0D8 ? "•" : ""); } return o; };
  const imgCache = new Map(), miss = {chart:0, img:0, other:0};
  async function image(part, src, flipH, flipV){   // 그림 바이트 → pdf-lib 그림(자르기·뒤집기는 캔버스로)
    const key = part + "|" + (src ? [...src.attributes].map(a=>a.name+a.value).join() : "") + flipH + flipV; if(imgCache.has(key)) return imgCache.get(key);
    const e = z.file(part); if(!e){ imgCache.set(key, null); return null; }
    const ext = (part.split(".").pop()||"").toLowerCase(), bytes = await e.async("uint8array");
    let out = null;
    const crop = src && ["l","t","r","b"].some(k=>num(src, k, 0));
    try{
      if(!crop && !flipH && !flipV && (ext==="png" || ext==="jpg" || ext==="jpeg")) out = ext==="png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      else if(ext==="emf" || ext==="wmf" || ext==="tif" || ext==="tiff"){ out = null; }
      else {
        const type = ext==="svg" ? "image/svg+xml" : ext==="jpg" || ext==="jpeg" ? "image/jpeg" : "image/" + ext, url = URL.createObjectURL(new Blob([bytes], {type}));
        const im = await new Promise((ok,no)=>{ const i = new Image(); i.onload = ()=>ok(i); i.onerror = no; i.src = url; }); URL.revokeObjectURL(url);
        let W = im.naturalWidth || 800, H = im.naturalHeight || 600;
        const l = num(src,"l",0)/100000, t = num(src,"t",0)/100000, r = num(src,"r",0)/100000, b = num(src,"b",0)/100000;
        const cw = Math.max(1, Math.round(W*(1-l-r))), ch = Math.max(1, Math.round(H*(1-t-b))), c = document.createElement("canvas"); c.width = cw; c.height = ch;
        const x = c.getContext("2d"); x.translate(flipH ? cw : 0, flipV ? ch : 0); x.scale(flipH ? -1 : 1, flipV ? -1 : 1); x.drawImage(im, -W*l, -H*t, W, H);
        const jpg = ext==="jpg" || ext==="jpeg";
        const blob = await new Promise(res=>c.toBlob(res, jpg ? "image/jpeg" : "image/png", 0.92)); c.width = c.height = 0;
        const bb = new Uint8Array(await blob.arrayBuffer()); out = jpg ? await doc.embedJpg(bb) : await doc.embedPng(bb);
      }
    }catch(_){ out = null; }
    imgCache.set(key, out); return out;
  }
  // 테마·색 지도
  async function ctxOf(masterPath){
    const mr = await rels(masterPath), md = await xml(masterPath), tr = Object.values(mr).find(r=>/theme$/.test(r.type));
    const th = tr ? await xml(tr.t) : null, theme = {};
    const cs = th ? desc(th.documentElement, "clrScheme") : null;
    if(cs) for(const c of cs.children){ const col = [...c.children][0]; theme[c.localName] = col ? (col.localName==="sysClr" ? att(col, "lastClr", "000000") : att(col, "val", "000000")) : "000000"; }
    const cm = desc(md.documentElement, "clrMap"), map = {};
    if(cm) for(const a of cm.attributes) map[a.name] = a.value;
    return {theme, map, master: md, masterPath};
  }
  const masters = new Map();
  let pageNo = 0;
  const includeHidden = $("ppHidden").checked;
  for(let si=0; si<order.length; si++){
    const sp = order[si], sd = await xml(sp); if(!sd) continue;
    if(att(sd.documentElement, "show")==="0" && !includeHidden) continue;
    prog(si, order.length);
    const sr = await rels(sp), lr = Object.values(sr).find(r=>/slideLayout$/.test(r.type)), lp = lr && lr.t, ld = lp ? await xml(lp) : null;
    const lrr = lp ? await rels(lp) : {}, mr = Object.values(lrr).find(r=>/slideMaster$/.test(r.type)), mp = mr && mr.t;
    if(mp && !masters.has(mp)) masters.set(mp, await ctxOf(mp));
    const M = mp ? masters.get(mp) : {theme:{}, map:{}, master:null};
    const C = {theme: M.theme, map: M.map};
    const page = doc.addPage([SW, SH]); pageNo++;
    // 개체 틀 찾기
    const phOf = sp=>{ const ph = desc(kid(sp, "nvSpPr") || kid(sp, "nvPicPr") || kid(sp, "nvGraphicFramePr"), "ph"); return ph ? {type: att(ph, "type", "obj"), idx: att(ph, "idx", null)} : null; };
    const phList = d=>d ? [...d.documentElement.getElementsByTagNameNS("*", "sp")].map(s=>({s, ph: phOf(s)})).filter(x=>x.ph) : [];
    const lph = phList(ld), mph = M.master ? phList({documentElement: M.master.documentElement}) : [];
    const norm = t=>t==="ctrTitle" ? "title" : t==="subTitle" || t==="obj" ? "body" : t;
    const findPh = (list, ph)=>{ if(!ph) return null; let x = ph.idx!=null ? list.find(o=>o.ph.idx===ph.idx && (ph.type==="obj" || norm(o.ph.type)===norm(ph.type) || o.ph.type==="obj")) : null;
      if(!x) x = list.find(o=>o.ph.type===ph.type) || list.find(o=>norm(o.ph.type)===norm(ph.type)); return x ? x.s : null; };
    // 배경
    const bgOf = d=>d ? desc(path(d.documentElement, "cSld"), "bg") : null;
    const bg = bgOf(sd) || bgOf(ld) || (M.master ? bgOf(M.master) : null);
    if(bg){ const bp = kid(bg, "bgPr"), br = kid(bg, "bgRef"); let f = bp ? fillOf(bp, C) : br ? {c: colorIn(br, C)} : null;
      if(f && f.img){ const rr = (bgOf(sd) ? sr : bgOf(ld) ? lrr : await rels(mp))[f.img]; const im = rr && rr.t ? await image(rr.t, f.src) : null; if(im) page.drawImage(im, {x:0, y:0, width:SW, height:SH}); }
      else if(f && f.grad && f.grad.length>1){ drawGrad(page, f, 0, 0, SW, SH); }
      else if(f && f.c) page.drawRectangle({x:0, y:0, width:SW, height:SH, color: toRgb(f.c), opacity: f.c.a}); }
    // 그리기 순서: 마스터 장식 → 레이아웃 장식 → 슬라이드
    const showM = att(path(sd.documentElement), "showMasterSp", "1")!=="0" && (!ld || att(ld.documentElement, "showMasterSp", "1")!=="0");
    const layers = [];
    if(M.master && showM) layers.push({d: M.master, part: mp, deco: true});
    if(ld && att(sd.documentElement, "showMasterSp", "1")!=="0") layers.push({d: ld, part: lp, deco: true});
    layers.push({d: sd, part: sp, deco: false});
    for(const Ly of layers){
      const tree = path(Ly.d.documentElement, "cSld", "spTree"); if(!tree) continue;
      const R = await rels(Ly.part);
      await drawTree(tree, {x:0, y:0, sx:1, sy:1, ox:0, oy:0, rot:0, cx:SW/2, cy:SH/2}, Ly, R);
    }
    async function drawTree(tree, G, Ly, R){
      for(const el of tree.children){
        const n = el.localName;
        if(n==="grpSp"){
          const x = path(el, "grpSpPr", "xfrm"); if(!x){ await drawTree(el, G, Ly, R); continue; }
          const off = kid(x, "off"), ext = kid(x, "ext"), co = kid(x, "chOff"), ce = kid(x, "chExt");
          const gx = num(off,"x",0)/EMU, gy = num(off,"y",0)/EMU, gw = num(ext,"cx",0)/EMU, gh = num(ext,"cy",0)/EMU;
          const cx0 = num(co,"x",0)/EMU, cy0 = num(co,"y",0)/EMU, cw = num(ce,"cx",0)/EMU || gw, ch = num(ce,"cy",0)/EMU || gh;
          const [X, Y, W, H] = place(G, gx, gy, gw, gh), sx = W/(cw||1), sy = H/(ch||1);
          await drawTree(el, {x: X, y: Y, sx, sy, ox: cx0, oy: cy0, rot: G.rot + num(x, "rot", 0)/60000, cx: X + W/2, cy: Y + H/2, grp: fillOf(kid(el, "grpSpPr"), C)}, Ly, R);
        }
        else if(n==="sp" || n==="cxnSp" || n==="pic"){ if(Ly.deco && phOf(el)) continue; await drawShape(el, G, Ly, R); }
        else if(n==="graphicFrame"){ if(Ly.deco && phOf(el)) continue; await drawFrame(el, G, Ly, R); }
        else if(n==="AlternateContent"){ const fb = kid(el, "Fallback") || kid(el, "Choice"); if(fb) await drawTree(fb, G, Ly, R); }
      }
    }
    // 묶음 안 좌표 → 슬라이드 좌표(묶음 회전은 묶음 가운데를 축으로)
    function place(G, x, y, w, h){ return [G.x + (x - G.ox)*G.sx, G.y + (y - G.oy)*G.sy, w*G.sx, h*G.sy]; }
    function spin(G, X, Y, W, H){ if(!G.rot) return [X, Y]; const r = G.rot*Math.PI/180, cx = X + W/2 - G.cx, cy = Y + H/2 - G.cy, nx = cx*Math.cos(r) - cy*Math.sin(r), ny = cx*Math.sin(r) + cy*Math.cos(r); return [G.cx + nx - W/2, G.cy + ny - H/2]; }
    // 도형 틀 안 점(왼쪽 위 0, 아래 +) → PDF 점. rot 는 시계 방향(도)
    function mapper(X, Y, W, H, rot){ const r = rot*Math.PI/180, c = Math.cos(r), s = Math.sin(r), cx = X + W/2, cy = Y + H/2;
      return (lx, ly)=>{ const dx = lx - W/2, dy = ly - H/2; return {x: cx + dx*c - dy*s, y: SH - (cy + dx*s + dy*c)}; }; }
    function xfrmOf(el, G){
      const sp = kid(el, "spPr") || kid(el, "grpSpPr"), x = sp ? kid(sp, "xfrm") : kid(el, "xfrm");
      if(!x) return null;
      const off = kid(x, "off"), ext = kid(x, "ext");
      let [X, Y, W, H] = place(G, num(off,"x",0)/EMU, num(off,"y",0)/EMU, num(ext,"cx",0)/EMU, num(ext,"cy",0)/EMU);
      [X, Y] = spin(G, X, Y, W, H);
      return {X, Y, W, H, rot: (num(x, "rot", 0)/60000 + G.rot) % 360, flipH: att(x, "flipH")==="1", flipV: att(x, "flipV")==="1"};
    }
    async function drawShape(el, G, Ly, R){
      const ph = phOf(el), spPr = kid(el, "spPr"), style = kid(el, "style");
      let lay = Ly.deco ? null : findPh(lph, ph), mas = Ly.deco ? null : findPh(mph, ph) || (lay ? findPh(mph, phOf(lay)) : null);
      let xf = xfrmOf(el, G);
      if(!xf && lay) xf = xfrmOf(lay, {x:0,y:0,sx:1,sy:1,ox:0,oy:0,rot:0});
      if(!xf && mas) xf = xfrmOf(mas, {x:0,y:0,sx:1,sy:1,ox:0,oy:0,rot:0});
      if(!xf) return;
      const {X, Y, W, H, rot} = xf, mp_ = mapper(X, Y, W, H, rot), deg = L.degrees(-rot);
      const SC = {...C, grp: G.grp};
      if(el.localName==="pic"){
        const bf = kid(el, "blipFill"), b = kid(bf, "blip"), r = R[rid(b, "embed")];
        const im = r && r.t ? await image(r.t, kid(bf, "srcRect"), xf.flipH, xf.flipV) : null;
        if(im){ const o = mp_(0, H); page.drawImage(im, {x: o.x, y: o.y, width: W, height: H, rotate: deg}); }
        else { miss.img++; const o = mp_(0, 0); page.drawSvgPath(`M 0 0 L ${W} 0 L ${W} ${H} L 0 ${H} Z`, {x: o.x, y: o.y, rotate: deg, color: window.PDFLib.rgb(0.94,0.94,0.94), borderColor: window.PDFLib.rgb(0.7,0.7,0.7), borderWidth: 0.75}); }
        const ln = lineOf(kid(el, "spPr"), style, SC); if(ln) outline(mp_, W, H, null, ln, deg);
        return;
      }
      // 채우기·선
      const geom = spPr ? kid(spPr, "prstGeom") || kid(spPr, "custGeom") : null;
      let fill = fillOf(spPr, SC);
      if(!fill && style){ const fr = kid(style, "fillRef"); if(fr && num(fr, "idx", 0) > 0){ const c = colorIn(fr, SC); if(c) fill = {c}; } }
      if(!fill && lay && !Ly.deco){ const lf = fillOf(kid(lay, "spPr"), SC); if(lf) fill = lf; }
      const ln = el.localName==="cxnSp" || (geom && /line|Connector/i.test(att(geom, "prst", ""))) ? lineOf(spPr, style, SC) || null : lineOf(spPr, style, SC);
      const prst = geom ? (geom.localName==="custGeom" ? "cust" : att(geom, "prst", "rect")) : "rect";
      if(el.localName==="cxnSp" || /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(prst)){
        if(ln){ const a = xf.flipH ? [W, 0] : [0, 0], bb = xf.flipH ? [0, H] : [W, H]; if(xf.flipV){ a[1] = H - a[1]; bb[1] = H - bb[1]; }
          const p1 = mp_(...a), p2 = mp_(...bb); page.drawLine({start: p1, end: p2, thickness: ln.w, color: toRgb(ln.c), opacity: ln.c.a, dashArray: ln.dash!=="solid" ? [ln.w*3, ln.w*2] : undefined}); }
      } else if(fill || ln){
        let d = prst==="cust" ? custPath(geom, W, H) : presetPath(prst, W, H, geom);
        if(d===undefined) d = null;   // 모르는 모양은 사각형으로
        if(d && (xf.flipH || xf.flipV)) d = flipPath(d, W, H, xf.flipH, xf.flipV);
        if(fill && fill.img){ const r = R[fill.img], im = r && r.t ? await image(r.t, fill.src) : null; if(im){ const o = mp_(0, H); page.drawImage(im, {x:o.x, y:o.y, width:W, height:H, rotate:deg}); } fill = null; }
        if(fill && fill.grad && fill.grad.length>1 && !d && !rot) drawGrad(page, fill, X, Y, W, H);
        else outline(mp_, W, H, d, ln, deg, fill && !fill.none && fill.c ? fill.c : null);
        if(fill && fill.grad && fill.grad.length>1 && !d && !rot && ln) outline(mp_, W, H, null, ln, deg, null);
      }
      // 글자
      const tx = kid(el, "txBody");
      if(tx){ const [l, t, r, b] = el.localName==="sp" ? txRect(prst, W, H, geom) : [0, 0, W, H];
        // 글 자리를 도형 틀 안에서 옮겨도 회전 축(도형 가운데)은 그대로 두어야 한다 → 글 자리 가운데를 도형 회전으로 옮긴 뒤 같은 각도로 그린다
        const rr = rot*Math.PI/180, ox = (l + r)/2 - W/2, oy = (t + b)/2 - H/2;
        const nx = X + W/2 + ox*Math.cos(rr) - oy*Math.sin(rr), ny = Y + H/2 + ox*Math.sin(rr) + oy*Math.cos(rr);
        drawText(tx, {X: nx - (r - l)/2, Y: ny - (b - t)/2, W: r - l, H: b - t, rot}, {el, lay, mas, ph, style, SC, deco: Ly.deco}); }
    }
    function outline(mp_, W, H, d, ln, deg, fillC){
      const o = mp_(0, 0), p = d || `M 0 0 L ${W} 0 L ${W} ${H} L 0 ${H} Z`;
      const opt = {x: o.x, y: o.y, rotate: deg};
      if(fillC){ opt.color = toRgb(fillC); opt.opacity = fillC.a; }
      if(ln){ opt.borderColor = toRgb(ln.c); opt.borderWidth = ln.w; opt.borderOpacity = ln.c.a; if(ln.dash!=="solid") opt.borderDashArray = [ln.w*3, ln.w*2]; }
      if(!fillC && !ln) return;
      page.drawSvgPath(p, opt);
    }
    async function drawFrame(el, G, Ly, R){
      const xf = xfrmOf(el, G); if(!xf) return;
      const gd = desc(el, "graphicData"), uri = att(gd, "uri", "");
      const tbl = desc(gd, "tbl");
      if(tbl){ drawTable(tbl, xf); return; }
      if(/diagram/.test(uri)){   // 스마트아트: 파워포인트가 그려 둔 모양(drawing)이 있으면 그것을 그린다
        const rel = Object.values(R).find(r=>/diagramDrawing$/.test(r.type));
        const dd = rel && rel.t ? await xml(rel.t) : null, dtree = dd ? desc(dd.documentElement, "spTree") : null;
        if(dtree){ await drawTree(dtree, {x: xf.X, y: xf.Y, sx: 1, sy: 1, ox: 0, oy: 0, rot: 0, cx: xf.X + xf.W/2, cy: xf.Y + xf.H/2}, {...Ly, deco: false}, await rels(rel.t)); return; }
      }
      // 차트 등: 자리만 표시
      if(/chart/.test(uri)) miss.chart++; else miss.other++;
      const mp_ = mapper(xf.X, xf.Y, xf.W, xf.H, xf.rot), o = mp_(0, 0);
      page.drawSvgPath(`M 0 0 L ${xf.W} 0 L ${xf.W} ${xf.H} L 0 ${xf.H} Z`, {x:o.x, y:o.y, rotate: L.degrees(-xf.rot), color: window.PDFLib.rgb(0.96,0.96,0.95), borderColor: window.PDFLib.rgb(0.75,0.75,0.75), borderWidth: 0.75, borderDashArray: [4, 3]});
      const t = /chart/.test(uri) ? "차트 — 이 변환에서는 옮기지 못했습니다" : "이 개체는 옮기지 못했습니다", sz = Math.max(8, Math.min(16, xf.W/22)), w = F.r.widthOfTextAtSize(t, sz);
      const p = mp_((xf.W - w)/2, xf.H/2 + sz*0.35); page.drawText(t, {x: p.x, y: p.y, size: sz, font: F.r, color: window.PDFLib.rgb(0.45,0.45,0.45), rotate: L.degrees(-xf.rot)});
    }
    // 표: 열 너비·줄 높이(글이 넘치면 늘림), 칸 합치기, 칸 채우기·테두리, 기본 표 스타일(보통 스타일 2 - 강조 1)을 흉내
    function drawTable(tbl, xf){
      const cols = kids(kid(tbl, "tblGrid"), "gridCol").map(c=>num(c, "w", 0)/EMU), rows = kids(tbl, "tr"), tp = kid(tbl, "tblPr");
      const first = att(tp, "firstRow")==="1", band = att(tp, "bandRow")==="1", sid = (desc(tp, "tableStyleId") || {}).textContent || "{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}";
      const medium2 = /5C22544A-7EE6-4342-B048-85BDC9FD1C3A/i.test(sid);
      const A1 = C.theme.accent1 || "4472C4", hex = (h, t)=>{ const r = parseInt(h.slice(0,2),16)/255, g = parseInt(h.slice(2,4),16)/255, b = parseInt(h.slice(4,6),16)/255; return {r: 1-(1-r)*t, g: 1-(1-g)*t, b: 1-(1-b)*t, a:1}; };
      const hts = rows.map(r=>num(r, "h", 0)/EMU), x0 = xf.X, y0 = xf.Y;
      // 줄 높이: 칸 글 높이에 맞춰 늘림
      rows.forEach((tr, ri)=>{ let ci = 0; for(const tc of kids(tr, "tc")){ const span = num(tc, "gridSpan", 1); if(att(tc,"hMerge")==="1" || att(tc,"vMerge")==="1" || num(tc,"rowSpan",1)>1){ ci += span; continue; }
        const w = cols.slice(ci, ci+span).reduce((a,v)=>a+v, 0), tcp = kid(tc, "tcPr"), tb = kid(tc, "txBody");
        if(tb){ const h = measureText(tb, w - num(tcp,"marL",91440)/EMU - num(tcp,"marR",91440)/EMU, {tbl: true, head: first && ri===0, SC: C}) + num(tcp,"marT",45720)/EMU + num(tcp,"marB",45720)/EMU; if(h > hts[ri]) hts[ri] = h; }
        ci += span; } });
      const mp_ = (lx, ly)=>({x: x0 + lx, y: SH - (y0 + ly)});
      let y = 0;
      rows.forEach((tr, ri)=>{
        let x = 0, ci = 0;
        for(const tc of kids(tr, "tc")){
          const span = num(tc, "gridSpan", 1), rs = num(tc, "rowSpan", 1), w = cols.slice(ci, ci+span).reduce((a,v)=>a+v, 0), h = hts.slice(ri, ri+rs).reduce((a,v)=>a+v, 0);
          if(att(tc,"hMerge")==="1" || att(tc,"vMerge")==="1"){ x += w; ci += span; continue; }
          const tcp = kid(tc, "tcPr"), head = first && ri===0;
          let fc = fillOf(tcp, C); fc = fc && fc.c ? fc.c : fc && fc.none ? null : medium2 ? (head ? hex(A1, 1) : band && (ri - (first?1:0)) % 2===0 ? hex(A1, 0.4) : hex(A1, 0.2)) : null;
          const o = mp_(x, y + h);
          if(fc) page.drawRectangle({x: o.x, y: o.y, width: w, height: h, color: toRgb(fc), opacity: fc.a});
          // 테두리: 칸에 적힌 선, 없으면 기본 스타일(흰 선) 또는 회색 선
          for(const [k, a, b] of [["lnL",[x,y],[x,y+h]],["lnR",[x+w,y],[x+w,y+h]],["lnT",[x,y],[x+w,y]],["lnB",[x,y+h],[x+w,y+h]]]){
            const lnEl = kid(tcp, k); let lc = null, lw = 1;
            if(lnEl){ const f = fillOf(lnEl, C); if(f && f.c){ lc = f.c; lw = num(lnEl, "w", 12700)/EMU; } else if(f && f.none) continue; }
            if(!lc) lc = medium2 ? {r:1,g:1,b:1,a:1} : {r:0.6,g:0.6,b:0.6,a:1};
            page.drawLine({start: mp_(...a), end: mp_(...b), thickness: lw, color: toRgb(lc)});
          }
          const tb = kid(tc, "txBody");
          if(tb) drawText(tb, {X: x0 + x, Y: y0 + y, W: w, H: h, rot: 0}, {tbl: true, tcPr: tcp, head, white: medium2 && head, SC: C});
          x += w; ci += span;
        }
        y += hts[ri];
      });
    }
    // 글 상자 그리기
    function styleChain(o){
      // 일반(바깥) → 구체(안쪽) 차례. 표 칸·장식 글은 기본 글꼴 모양만
      const chain = [];
      if(defTxt) chain.push(defTxt);
      if(!o.tbl && M.master){
        const ts = desc(M.master.documentElement, "txStyles"), t = o.ph ? (/title/i.test(o.ph.type) ? "titleStyle" : /^(body|subTitle|obj)$/.test(o.ph.type) ? "bodyStyle" : "otherStyle") : "otherStyle";
        if(ts){ const s = kid(ts, t); if(s) chain.push(s); }
        if(o.mas) chain.push(desc(kid(o.mas, "txBody"), "lstStyle"));
        if(o.lay) chain.push(desc(kid(o.lay, "txBody"), "lstStyle"));
      }
      return chain.filter(Boolean);   // 도형 자신의 lstStyle 은 layoutText 가 fontRef 색 다음에 따로 얹는다
    }
    function bodyOf(tx, o){
      const b = {lIns: 7.2, tIns: 3.6, rIns: 7.2, bIns: 3.6, anchor: "t", wrap: "square", scale: 1, lnRed: 0};
      if(o.tbl){ const t = o.tcPr; b.lIns = num(t,"marL",91440)/EMU; b.rIns = num(t,"marR",91440)/EMU; b.tIns = num(t,"marT",45720)/EMU; b.bIns = num(t,"marB",45720)/EMU; b.anchor = att(t, "anchor", "t"); return b; }
      if(o.mas) mergeBody(b, desc(kid(o.mas, "txBody"), "bodyPr"));
      if(o.lay) mergeBody(b, desc(kid(o.lay, "txBody"), "bodyPr"));
      mergeBody(b, kid(tx, "bodyPr"));
      return b;
    }
    function layoutText(tx, width, o){
      const chain = styleChain(o), body = bodyOf(tx, o), lines = [], counters = [];
      let fontColor = null;
      if(o.style){ const fr = kid(o.style, "fontRef"); if(fr) fontColor = colorIn(fr, o.SC); }
      if(o.white) fontColor = {r:1,g:1,b:1,a:1};
      let total = 0, firstPara = true;
      for(const p of kids(tx, "p")){
        const pPr = kid(p, "pPr"), lvl = num(pPr, "lvl", 0);
        // 상속 차례: 기본 글 모양 → 마스터 글 모양 → 마스터·레이아웃 개체 틀 → 도형 스타일 글자 색(fontRef) → 도형 lstStyle → 문단 pPr
        const P0 = {algn: "l", marL: 0, indent: 0, r: {sz: 18}};
        for(const s of chain) mergeP(P0, kid(s, LV[lvl]), o.SC);
        if(fontColor) P0.r.c = fontColor;
        if(o.el) mergeP(P0, kid(kid(kid(o.el, "txBody"), "lstStyle"), LV[lvl]), o.SC);
        mergeP(P0, pPr, o.SC);
        const sc = body.scale || 1, baseR = {...P0.r};
        if(o.head) baseR.b = true;
        // 글 조각
        const runs = [];
        for(const r of p.children){
          if(r.localName==="r" || r.localName==="fld"){ const R0 = mergeR({...baseR}, kid(r, "rPr"), o.SC); let t = (kid(r, "t") || {}).textContent || ""; if(R0.cap==="all") t = t.toUpperCase(); runs.push({t, R: R0}); }
          else if(r.localName==="br") runs.push({br: true, R: mergeR({...baseR}, kid(r, "rPr"), o.SC)});
        }
        const endR = mergeR({...baseR}, kid(p, "endParaRPr"), o.SC);
        const maxSz = (runs.length ? Math.max(...runs.map(r=>r.R.sz || 18)) : endR.sz || 18) * sc;
        // 글머리
        while(counters.length > lvl + 1) counters.pop();
        let bullet = null;
        const hasText = runs.some(r=>r.t && r.t.trim());
        if(P0.bu && P0.bu.num && hasText){ counters[lvl] = (counters[lvl] || (P0.bu.start - 1)) + 1; bullet = autoNum(P0.bu.num, counters[lvl]); }
        else if(hasText){ counters[lvl] = 0; if(P0.bu && P0.bu.ch!=null){ let ch = P0.bu.ch; if(/Wingdings|Symbol|Webdings/i.test(P0.buFont||"")) ch = "•"; bullet = clean(ch) || "•"; } }
        const marL = P0.marL/EMU, ind = P0.indent/EMU, avail = Math.max(10, width - marL);
        const lnF = P0.lnSpc ? (P0.lnSpc.pct ? P0.lnSpc.pct*(1 - (body.lnRed||0)) : null) : 1 - (body.lnRed||0), lnPt = P0.lnSpc && P0.lnSpc.pt;
        const lineH = sz=>lnPt || sz*1.2*(lnF || 1);
        const bef = firstPara ? 0 : P0.spcBef ? (P0.spcBef.pt != null ? P0.spcBef.pt : P0.spcBef.pct*maxSz*1.2) : 0, aft = P0.spcAft ? (P0.spcAft.pt != null ? P0.spcAft.pt : P0.spcAft.pct*maxSz*1.2) : 0;
        total += bef; const startIdx = lines.length;
        // 줄 나누기(빈칸에서, 너무 긴 낱말은 글자 단위)
        const pieces = [];
        for(const r of runs){ if(r.br){ pieces.push({br: true}); continue; } const f = r.R.b ? F.b : F.r, sz = (r.R.sz || 18)*sc;
          for(const x of clean(r.t).match(/\S+|\s+/g) || []) pieces.push({x, f, sz, R: r.R, sp: /^\s+$/.test(x)}); }
        let cur = [], cw = 0, firstLine = true;
        const wrapOn = body.wrap!=="none";
        const push = ()=>{ while(cur.length && cur[cur.length-1].sp){ cw -= cur.pop().w; } const sz = cur.length ? Math.max(...cur.map(c=>c.sz)) : maxSz;
          const fx = firstLine && !bullet ? ind : 0;   // 글머리가 있으면 글머리는 marL+indent, 글은 marL 에서. 없으면 첫 줄만 marL+indent
          lines.push({items: cur, w: cw, sz, h: lineH(sz), algn: P0.algn, x0: marL + fx, bullet: firstLine ? bullet : null, bx: marL + ind, bR: P0, endR, first: firstLine});
          total += lineH(sz); cur = []; cw = 0; firstLine = false; };
        for(const pc of pieces){
          if(pc.br){ push(); continue; }
          const w = pc.f.widthOfTextAtSize(pc.x, pc.sz), lim = avail - (firstLine && !bullet ? ind : 0);
          if(pc.sp && !cur.length) continue;
          if(wrapOn && cw + w > lim && cur.length){ push(); if(pc.sp) continue; }
          if(wrapOn && w > lim){ let buf = ""; for(const ch of pc.x){ const bw = pc.f.widthOfTextAtSize(buf + ch, pc.sz); if(cw + bw > (avail - (firstLine && !bullet ? ind : 0)) && (buf || cur.length)){ if(buf){ const ww = pc.f.widthOfTextAtSize(buf, pc.sz); cur.push({...pc, x: buf, w: ww}); cw += ww; } push(); buf = ch; } else buf += ch; }
            if(buf){ const ww = pc.f.widthOfTextAtSize(buf, pc.sz); cur.push({...pc, x: buf, w: ww}); cw += ww; } continue; }
          cur.push({...pc, w}); cw += w;
        }
        push();
        total += aft; if(lines.length) lines[lines.length-1].aft = aft; if(lines[startIdx]) lines[startIdx].bef = bef;
        firstPara = false;
      }
      return {lines, total, body};
    }
    function measureText(tx, width, o){ const {total} = layoutText(tx, width, o); return total; }
    function drawText(tx, box, o){
      let {X, Y, W, H, rot} = box;
      const probe = bodyOf(tx, o);
      if(probe.vert==="vert" || probe.vert==="eaVert"){ const cx = X + W/2, cy = Y + H/2; [W, H] = [H, W]; X = cx - W/2; Y = cy - H/2; rot = (rot + 90) % 360; }
      else if(probe.vert==="vert270"){ const cx = X + W/2, cy = Y + H/2; [W, H] = [H, W]; X = cx - W/2; Y = cy - H/2; rot = (rot + 270) % 360; }
      const inner = W - probe.lIns - probe.rIns;
      const {lines, total, body} = layoutText(tx, inner, o);
      if(!lines.some(l=>l.items.length)) return;
      const mp_ = mapper(X, Y, W, H, rot), deg = L.degrees(-rot);
      let y = body.tIns;
      const room = H - body.tIns - body.bIns;
      if(body.anchor==="ctr") y += (room - total)/2; else if(body.anchor==="b") y += room - total;
      for(const ln of lines){
        y += ln.bef || 0;
        const base = y + ln.sz*0.95 + (ln.h - ln.sz*1.2)/2;
        const lim = body.wrap==="none" ? Math.max(ln.w, inner - ln.x0) : inner - ln.x0;
        let x = body.lIns + ln.x0 + (ln.algn==="ctr" ? (lim - ln.w)/2 : ln.algn==="r" ? lim - ln.w : 0);
        if(ln.bullet && ln.items.length){ const bR = ln.items[0].R, bsz = ln.items[0].sz*(ln.bR.buSz || 1)*(ln.bullet==="•" ? 1.35 : 1), bc = ln.bR.buClr || bR.c || {r:0,g:0,b:0,a:1};   // 프리텐다드의 •는 Arial 보다 작아 키운다
          const p = mp_(body.lIns + ln.bx, base); page.drawText(ln.bullet, {x: p.x, y: p.y, size: bsz, font: F.r, color: toRgb(bc), opacity: bc.a, rotate: deg}); }
        for(const it of ln.items){
          if(!it.sp){ const c = it.R.c || {r:0,g:0,b:0,a:1}, dy = it.R.base ? -it.R.base*it.sz : 0, s = it.R.base ? it.sz*0.65 : it.sz, p = mp_(x, base + dy);
            page.drawText(it.x, {x: p.x, y: p.y, size: s, font: it.f, color: toRgb(c), opacity: c.a, rotate: deg, xSkew: it.R.i ? L.degrees(12) : undefined});
            if(it.R.u){ const a = mp_(x, base + s*0.12), b = mp_(x + it.w, base + s*0.12); page.drawLine({start: a, end: b, thickness: Math.max(0.5, s/18), color: toRgb(c)}); }
            if(it.R.s){ const a = mp_(x, base - s*0.3), b = mp_(x + it.w, base - s*0.3); page.drawLine({start: a, end: b, thickness: Math.max(0.5, s/18), color: toRgb(c)}); } }
          x += it.w;
        }
        y += ln.h + (ln.aft || 0);
      }
    }
  }
  if(!pageNo) throw new Error("넣을 슬라이드가 없습니다. 모든 슬라이드가 숨김이면 '숨긴 슬라이드도 넣기'를 켜세요.");
  doc.setTitle(f.name.replace(/\.(pptx|ppsx|potx)$/i, "")); doc.setProducer("SHIFT AI 무료 도구"); doc.setCreator("SHIFT AI 무료 도구");
  return {bytes: await doc.save(), pages: pageNo, slides: order.length, miss};
}
function flipPath(d, W, H, fh, fv){ return d.replace(/(-?\d*\.?\d+(?:e-?\d+)?)\s+(-?\d*\.?\d+(?:e-?\d+)?)/g, (m, a, b)=>`${fh ? W - +a : +a} ${fv ? H - +b : +b}`); }
function drawGrad(page, f, X, Y, W, H){   // 선형 그러데이션을 띠 48개로
  const gs = f.grad, n = 48, ang = ((f.ang||0) % 360 + 360) % 360, vert = (ang > 45 && ang < 135) || (ang > 225 && ang < 315), SHp = page.getHeight();
  const at = t=>{ const k = t*(gs.length-1), i = Math.min(gs.length-2, Math.floor(k)), u = k - i, a = gs[i], b = gs[i+1]; return {r: a.r+(b.r-a.r)*u, g: a.g+(b.g-a.g)*u, b: a.b+(b.b-a.b)*u, a: a.a+(b.a-a.a)*u}; };
  for(let i=0;i<n;i++){ let t = (i+0.5)/n; if(ang >= 135 && ang < 315) t = 1 - t; const c = at(t);
    if(vert) page.drawRectangle({x: X, y: SHp - (Y + H*(i+1)/n) - 0.3, width: W, height: H/n + 0.6, color: toRgb(c), opacity: c.a});
    else page.drawRectangle({x: X + W*i/n - 0.3, y: SHp - Y - H, width: W/n + 0.6, height: H, color: toRgb(c), opacity: c.a}); }
}

// ---------- 화면 ----------
function addFiles(fs){
  const ok = fs.filter(f=>/\.(pptx|ppsx|potx)$/i.test(f.name)), old = fs.filter(f=>/\.(ppt|pps|pot)$/i.test(f.name));
  if(old.length) K && K.toast(".ppt 옛 형식은 파워포인트에서 .pptx로 다시 저장해 주세요");
  if(!ok.length){ if(!old.length && K) K.toast("파워포인트(.pptx) 파일만 넣을 수 있습니다"); return; }
  for(const f of ok){ if(files.length >= MAXF){ K.toast(`한 번에 ${MAXF}개까지입니다`); break; } files.push(f); }
  clearOut(); draw();
}
function draw(){
  $("ppList").innerHTML = files.map((f,i)=>`<li class="one"><div class="pmn"><b>${K.esc(f.name)}</b><span>${K.kb(f.size)}</span></div><span class="pmbtn"><button type="button" data-rm="${i}" aria-label="빼기">✕</button></span></li>`).join("");
  $("ppGo").disabled = busy || !files.length;
  $("ppGo").textContent = files.length > 1 ? `${files.length}개 PDF로 바꾸기` : "PDF로 바꾸기";
  $("ppStatus").textContent = files.length ? `파일 ${files.length}개` : "";
}
function clearOut(){ outs.forEach(o=>URL.revokeObjectURL(o.url)); outs = []; $("ppOut").innerHTML = ""; $("ppPrev").innerHTML = ""; $("ppHint").textContent = ""; }
async function go(){
  if(busy || !files.length) return; busy = true; draw(); clearOut(); $("ppBar").hidden = false;
  const notes = [];
  for(let i=0;i<files.length;i++){
    const f = files[i];
    $("ppHint").textContent = `${f.name} 바꾸는 중…`;
    try{
      const r = await convert(f, (s, n)=>{ $("ppBar").firstElementChild.style.width = Math.round(((i + s/n)/files.length)*100) + "%"; });
      const blob = new Blob([r.bytes], {type: "application/pdf"}), name = K.safeName(f.name.replace(/\.(pptx|ppsx|potx)$/i, ""), "발표") + ".pdf";
      outs.push({name, blob, url: URL.createObjectURL(blob), pages: r.pages});
      const m = []; if(r.miss.chart) m.push(`차트 ${r.miss.chart}개`); if(r.miss.img) m.push(`EMF·WMF 등 그림 ${r.miss.img}개`); if(r.miss.other) m.push(`기타 개체 ${r.miss.other}개`);
      if(m.length) notes.push(`${f.name}: ${m.join(", ")}는 옮기지 못해 자리만 표시했습니다.`);
      if(r.pages < r.slides) notes.push(`${f.name}: 숨긴 슬라이드 ${r.slides - r.pages}장은 넣지 않았습니다.`);
    }catch(e){ notes.push(`${f.name}: ${e.message || "바꾸지 못했습니다."}`); }
  }
  $("ppOut").innerHTML = outs.map(o=>`<div class="hitem"><div class="hthumb dpic">PDF</div><div><b>${K.esc(o.name)}</b><span>${o.pages}쪽 · ${K.kb(o.blob.size)}</span></div><a class="ghost" href="${o.url}" download="${K.esc(o.name)}">내려받기</a></div>`).join("");
  if(outs.length===1) K.save(outs[0].blob, outs[0].name);
  else if(outs.length > 1){ const Z = await K.zip(), zz = new Z(); outs.forEach(o=>zz.file(o.name, o.blob)); K.save(await zz.generateAsync({type:"blob"}), "PPT-PDF.zip", "application/zip"); }
  $("ppHint").textContent = (outs.length ? (outs.length===1 ? "PDF를 내려받았습니다." : `PDF ${outs.length}개를 ZIP으로 내려받았습니다.`) + " " : "") + notes.join(" ");
  // 첫 파일 앞쪽 미리 보기
  if(outs[0]) try{ const d = await K.openJs(new Uint8Array(await outs[0].blob.arrayBuffer())); const n = Math.min(3, d.numPages);
    $("ppPrev").innerHTML = Array.from({length:n}, (_,i)=>`<figure><canvas data-p="${i+1}"></canvas><figcaption>${i+1}쪽</figcaption></figure>`).join("");
    for(const cv of $("ppPrev").querySelectorAll("canvas")){ const pg = await d.getPage(+cv.dataset.p), v1 = pg.getViewport({scale:1}), vp = pg.getViewport({scale: 480/v1.width}); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); await pg.render({canvasContext: cv.getContext("2d"), viewport: vp}).promise; }
  }catch(_){}
  busy = false; $("ppBar").hidden = true; $("ppBar").firstElementChild.style.width = "0"; draw();
}
kit().then(k=>{ K = k; K.dropZone($("ppDrop"), $("ppFile"), addFiles); draw(); }).catch(()=>{ $("ppStatus").textContent = "프로그램을 받지 못했습니다. 새로 고침해 주세요."; });
$("ppList").addEventListener("click", e=>{ const b = e.target.closest("[data-rm]"); if(!b || busy) return; files.splice(+b.dataset.rm, 1); clearOut(); draw(); });
$("ppHidden").addEventListener("change", clearOut);
$("ppGo").addEventListener("click", go);
})();
