// SHIFT AI 무료 도구 — 엑셀 모양 읽기(엑셀 → PDF 가 씀). .xlsx 의 XML 을 직접 읽어 '화면에 보이는 그대로'의 글자(숫자 서식 적용)와
// 칸 색 · 글꼴 · 테두리 · 맞춤 · 합친 칸 · 열 너비 · 줄 높이 · 숨긴 행·열 · 인쇄 영역 · 반복할 머리 줄을 돌려준다.
// 숫자 서식 규칙은 ECMA-376(OOXML) 18.8.31 numFmts 를 따른다. 값만 필요한 도구는 excel-csv.js 의 readAny 를 그대로 쓴다.
(function(){
"use strict";
const kids = (el, name)=>Array.from(el.getElementsByTagNameNS("*", name)), one = (el, name)=>el ? el.getElementsByTagNameNS("*", name)[0] || null : null;
const child = (el, name)=>{ if(!el) return null; for(const c of el.children) if(c.localName===name) return c; return null; };
const xml = s=>new DOMParser().parseFromString(s, "application/xml");
const colN = s=>{ let n = 0; for(const ch of s) n = n*26 + ch.charCodeAt(0)-64; return n-1; };
const on = e=>!!e && !/^(0|false|none)$/.test(e.getAttribute("val")||"1");

// ---------- 숫자 서식 ----------
const BI = {1:"0", 2:"0.00", 3:"#,##0", 4:"#,##0.00", 5:'"₩"#,##0;-"₩"#,##0', 6:'"₩"#,##0;[Red]-"₩"#,##0', 7:'"₩"#,##0.00;-"₩"#,##0.00', 8:'"₩"#,##0.00;[Red]-"₩"#,##0.00', 9:"0%", 10:"0.00%", 11:"0.00E+00", 12:"# ?/?", 13:"# ??/??",
  14:"yyyy-mm-dd", 15:"d-mmm-yy", 16:"d-mmm", 17:"mmm-yy", 18:"h:mm AM/PM", 19:"h:mm:ss AM/PM", 20:"h:mm", 21:"h:mm:ss", 22:"yyyy-mm-dd h:mm",
  27:'yyyy"年" mm"月" dd"日"', 28:"mm-dd", 29:"mm-dd", 30:"mm-dd-yy", 31:'yyyy"년" mm"월" dd"일"', 32:'h"시" mm"분"', 33:'h"시" mm"분" ss"초"', 34:"yyyy-mm-dd", 35:"yyyy-mm-dd", 36:'yyyy"年" mm"月" dd"日"',
  37:"#,##0;-#,##0", 38:"#,##0;[Red]-#,##0", 39:"#,##0.00;-#,##0.00", 40:"#,##0.00;[Red]-#,##0.00", 41:'#,##0;-#,##0;"-"', 42:'"₩"#,##0;-"₩"#,##0;"₩"-', 43:'#,##0.00;-#,##0.00;"-"', 44:'"₩"#,##0.00;-"₩"#,##0.00;"₩"-', 45:"mm:ss", 46:"[h]:mm:ss", 47:"mm:ss.0", 48:"##0.0E+0", 49:"@",
  50:'yyyy"年" mm"月" dd"日"', 51:"mm-dd", 52:"yyyy-mm-dd", 53:"yyyy-mm-dd", 54:"mm-dd", 55:"yyyy-mm-dd", 56:"yyyy-mm-dd", 57:'yyyy"年" mm"月" dd"日"', 58:"mm-dd"};
const RED = {RED:"FF0000", BLUE:"0000FF", GREEN:"008000", BLACK:"000000", WHITE:"FFFFFF", CYAN:"00B0B0", MAGENTA:"FF00FF", YELLOW:"B8A000", "빨강":"FF0000", "파랑":"0000FF", "녹색":"008000", "검정":"000000"};
// 서식 글자를 조각으로: {q:글자 그대로} {n:자리 기호} {d:날짜 기호} {ap:오전오후} {at:1}
const cache = new Map();
function parse(code){
  let P = cache.get(code); if(P) return P;
  P = []; let cur = {t:[], col:null, cond:null}; const push = o=>cur.t.push(o);
  for(let i=0;i<code.length;i++){ const c = code[i];
    if(c==='"'){ const j = code.indexOf('"', i+1), e = j<0 ? code.length : j; push({q: code.slice(i+1, e)}); i = e; continue; }
    if(c==="\\"){ push({q: code[++i] || ""}); continue; }
    if(c==="_"){ i++; push({sp:1}); continue; }
    if(c==="*"){ i++; continue; }
    if(c===";"){ P.push(cur); cur = {t:[], col:null, cond:null}; continue; }
    if(c==="["){ const j = code.indexOf("]", i); if(j<0){ push({q:c}); continue; } const s = code.slice(i+1, j); i = j; let m;
      if(/^h+$|^m+$|^s+$/i.test(s)) push({d: s.toLowerCase(), el:1});
      else if((m = s.match(/^\$([^-]*)(-.*)?$/))){ if(m[1]) push({q: m[1]}); }
      else if((m = s.match(/^(>=|<=|<>|=|>|<)(-?[\d.]+)$/))) cur.cond = [m[1], +m[2]];
      else if(RED[s.toUpperCase()] || RED[s]) cur.col = RED[s.toUpperCase()] || RED[s];
      else if(/^(color|색)\s*\d+$/i.test(s)) cur.col = IDX[+s.replace(/\D/g,"") + 7] || null;
      continue; }
    let m = code.slice(i).match(/^(AM\/PM|A\/P|오전\/오후)/i); if(m){ push({ap: m[0]}); i += m[0].length - 1; continue; }
    m = code.slice(i).match(/^(y+|m+|d+|h+|s+|a{3,4}|g+(?=e)|e(?![+-]))/i); if(m && !/^general/i.test(code.slice(i))){ push({d: m[0].toLowerCase()}); i += m[0].length - 1; continue; }
    if(/^general/i.test(code.slice(i))){ push({g:1}); i += 6; continue; }
    if(/^E[+-]/i.test(code.slice(i))){ push({e: code[i+1]}); i++; continue; }
    if(/[0#?]/.test(c)){ push({n:c}); continue; }
    if(c===".") { push({dot:1}); continue; } if(c===","){ push({cm:1}); continue; } if(c==="%"){ push({pc:1}); continue; } if(c==="@"){ push({at:1}); continue; }
    if(c==="/" ){ push({sl:1}); continue; }
    push({q:c});
  }
  P.push(cur);
  P.forEach(s=>{ s.date = s.t.some(o=>o.d || o.ap); });
  if(cache.size > 2000) cache.clear(); cache.set(code, P); return P;
}
const comma = s=>s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
function general(n){
  if(!isFinite(n)) return String(n); const a = Math.abs(n);
  if(a>=1e11 && a<1e15 && Number.isInteger(n)) return String(n);
  if(a>=1e11 || (a && a<1e-9)) return n.toExponential(5).replace(/\.?0+e/, "e").replace(/e([+-])(\d)$/, "E$10$2").replace("e", "E");
  return String(+n.toPrecision(10)).includes("e") ? n.toFixed(9).replace(/\.?0+$/, "") : String(+n.toPrecision(10));
}
const round = (x, d)=>{ const s = Math.abs(x) < 1e15 ? (Math.round(+(x + "e" + d)) + "e-" + d) : x; const v = +s; return (isNaN(v) ? +x.toFixed(d) : v).toFixed(d); };
function number(t, n){   // n ≥ 0
  let pct = 0, dot = false, ip = [], dp = [], exp = null, frac = t.some(o=>o.sl) && t.some(o=>o.n), lastN = -1;
  t.forEach((o,i)=>{ if(o.n) lastN = i; if(o.pc) pct++; });
  let scale = 0, thou = false, seen = false;
  t.forEach((o,i)=>{ if(o.dot) dot = true; if(o.e) exp = {s:o.e, d:0, i}; else if(o.n){ if(exp) exp.d++; else (dot ? dp : ip).push(o.n); seen = true; } else if(o.cm && seen){ if(i > lastN) scale++; else if(!dot) thou = true; } });
  let v = n*Math.pow(100, pct)/Math.pow(1000, scale);
  if(frac) return fraction(t, v);
  let es = "";
  if(exp){ let e = v ? Math.floor(Math.log10(v)) : 0; const k = Math.max(1, ip.length); e = Math.floor(e/k)*k; v = v/Math.pow(10, e); if(+round(v, dp.length) >= Math.pow(10, k)){ v /= Math.pow(10, k); e += k; }
    es = "E" + (e<0 ? "-" : exp.s==="+" ? "+" : "") + String(Math.abs(e)).padStart(exp.d, "0"); }
  let [I, D=""] = round(v, dp.length).split(".");
  if(I==="0" && !ip.includes("0")) I = "";   // # 만 있으면 0 은 비움
  const need = ip.length - ip.findIndex(c=>c==="0"); if(ip.includes("0") && I.length < need) I = I.padStart(need, "0");
  let q = ip.findIndex(c=>c==="?"); if(q>=0) I = I.padStart(ip.length, " ");
  let cut = D.length; while(cut && D[cut-1]==="0" && dp[cut-1]==="#") cut--; D = D.slice(0, cut).split("").map((c,i)=>c==="0" && dp[i]==="?" && !/[1-9]/.test(D.slice(i)) ? " " : c).join("");
  if(thou) I = comma(I);
  // 자리 기호 사이에 낀 글자(000-0000 등): 뒤에서부터 채움
  const inIdx = t.map((o,i)=>o.n && !(exp && i>exp.i) ? i : -1).filter(i=>i>=0), firstN = inIdx[0], mid = !thou && ip.length && t.slice(firstN, lastN).some((o,i)=>o.q!=null && !t.slice(0, firstN+i).some(z=>z.dot));
  let out = "", putI = false, putD = false, ii = 0; const lead = mid ? Math.max(0, I.length - ip.length) : 0, Ip = mid ? I.padStart(ip.length, "\0") : I; let di = 0, dOn = false;
  t.forEach((o,i)=>{
    if(o.q!=null) out += o.q; else if(o.sp) out += " "; else if(o.pc) out += "%";
    else if(o.dot){ dOn = true; if(!putI && !ip.length) putI = true; out += "."; }
    else if(o.e) out += es;
    else if(o.n){ if(exp && i>exp.i) return;
      if(dOn){ out += D[di] ?? ""; di++; }
      else if(mid){ const c = ii===0 ? Ip.slice(0, lead + 1) : Ip[lead + ii]; out += (c||"").replace(/\0/g, ""); ii++; }
      else if(!putI){ out += I; putI = true; } }
  });
  return out;
}
function fraction(t, v){
  const si = t.findIndex(o=>o.sl), before = t.slice(0, si), hasInt = before.some((o,i)=>o.n && before.slice(i).some(z=>z.q===" ")), den = t.slice(si+1), nd = den.filter(o=>o.n).length, fixed = den.map(o=>o.q||"").join("").match(/\d+/);
  let I = hasInt ? Math.floor(v) : 0, f = v - I, bn = 0, bd = 1;
  if(fixed){ bd = +fixed[0]; bn = Math.round(f*bd); } else { let best = 1e9; const mx = Math.pow(10, Math.max(1, nd)) - 1; for(let d=1; d<=mx; d++){ const n = Math.round(f*d), e = Math.abs(f - n/d); if(e < best - 1e-12){ best = e; bn = n; bd = d; if(e < 1e-12) break; } } }
  if(hasInt && bn===bd){ I++; bn = 0; }
  if(hasInt) return bn ? (I ? I + " " : "") + bn + "/" + bd : String(I); return bn + "/" + bd;
}
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"], MONL = ["January","February","March","April","May","June","July","August","September","October","November","December"], DAY = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"], DAYL = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"], DK = "일월화수목금토";
function dateStr(t, n){
  if(n < 0) return "########"; const sub = t.reduce((a,o,i)=>o.dot && t[i+1] && t[i+1].n==="0" ? t.slice(i+1).findIndex(z=>z.n!=="0") < 0 ? t.length - i - 1 : t.slice(i+1).findIndex(z=>z.n!=="0") : a, 0);
  const unit = Math.pow(10, sub), tot = Math.round(n*86400*unit)/unit, day = Math.floor(tot/86400 + 1e-9), sec = tot - day*86400, D = new Date(Math.round((day - (day < 61 ? 25568 : 25569))*86400000));
  const Y = D.getUTCFullYear(), M = D.getUTCMonth(), dd = D.getUTCDate(), w = D.getUTCDay(), h = Math.floor(sec/3600 + 1e-9), mi = Math.floor((sec - h*3600)/60 + 1e-9), s = sec - h*3600 - mi*60, ap = t.some(o=>o.ap), p2 = x=>String(x).padStart(2, "0");
  let out = "", skip = 0;
  t.forEach((o, i)=>{
    if(skip){ skip--; return; }
    if(o.q!=null){ out += o.q; return; } if(o.sp){ out += " "; return; } if(o.sl){ out += "/"; return; } if(o.cm){ out += ","; return; }
    if(o.ap){ out += /오전/.test(o.ap) ? (h<12 ? "오전" : "오후") : /^A\/P$/i.test(o.ap) ? (h<12 ? "A" : "P") : (h<12 ? "AM" : "PM"); return; }
    if(o.dot){ if(sub && t[i+1] && t[i+1].n){ out += "." + String(Math.round((s % 1)*unit) % unit).padStart(sub, "0"); skip = sub; } else out += "."; return; }
    if(o.n){ out += o.n==="0" ? "0" : ""; return; }
    if(!o.d) return; const c = o.d[0], L = o.d.length;
    if(o.el){ const v = c==="h" ? Math.floor(tot/3600 + 1e-9) : c==="m" ? Math.floor(tot/60 + 1e-9) : Math.floor(tot + 1e-9); out += String(v).padStart(L, "0"); return; }
    if(c==="m"){ // 분인지 달인지: 바로 앞이 시, 바로 뒤가 초면 분
      const prev = t.slice(0, i).reverse().find(z=>z.d), next = t.slice(i+1).find(z=>z.d), min = L<=2 && ((prev && prev.d[0]==="h") || (next && next.d[0]==="s"));
      out += min ? (L===2 ? p2(mi) : mi) : L===1 ? M+1 : L===2 ? p2(M+1) : L===3 ? MON[M] : L===5 ? MON[M][0] : MONL[M]; return; }
    out += c==="y" || c==="e" ? (L<=2 && c==="y" ? p2(Y%100) : Y) : c==="d" ? (L===1 ? dd : L===2 ? p2(dd) : L===3 ? DAY[w] : DAYL[w]) : c==="a" ? (L===3 ? DK[w] : DK[w] + "요일")
      : c==="h" ? (v=>L===2 ? p2(v) : v)(ap ? (h%12 || 12) : h) : c==="s" ? (L===2 ? p2(Math.floor(s + 1e-9)) : Math.floor(s + 1e-9)) : "";
  });
  return out;
}
// 값 n 을 서식 code 로: {x: 글자, col: 서식이 정한 글자색}
function format(n, code){
  if(!code || /^general$/i.test(code)) return {x: general(n)};
  if(typeof n==="string"){ const S = parse(code), s = S.length>=4 ? S[3] : S.length===1 && S[0].t.some(o=>o.at) ? S[0] : null; return s ? {x: s.t.map(o=>o.at ? n : o.q ?? (o.sp ? " " : "")).join(""), col: s.col} : {x:n}; }
  const S = parse(code), cond = S.some(s=>s.cond); let s, v = n, neg = false;
  if(cond){ const ok = c=>!c || (c[0]===">" ? n>c[1] : c[0]===">=" ? n>=c[1] : c[0]==="<" ? n<c[1] : c[0]==="<=" ? n<=c[1] : c[0]==="=" ? n===c[1] : n!==c[1]); s = S.slice(0,3).find(q=>q.cond && ok(q.cond)) || S.find((q,i)=>!q.cond && i<3) || S[0]; neg = n<0; v = Math.abs(n); if(neg && s.cond && s.cond[1]<=0 && s.cond[0][0]==="<") neg = false; }
  else if(n<0 && S.length>1 && S[1]){ s = S[1]; v = -n; } else if(n===0 && S.length>2) s = S[2]; else { s = S[0]; if(n<0){ neg = true; v = -n; } }
  if(!s.t.length) return {x:"", col:s.col};
  if(s.date) return {x: dateStr(s.t, n), col:s.col};
  if(s.t.some(o=>o.g)) return {x: (neg ? "-" : "") + s.t.map(o=>o.g ? general(v) : o.q ?? (o.sp ? " " : "")).join(""), col:s.col};
  if(s.t.some(o=>o.at) && !s.t.some(o=>o.n)) return {x: s.t.map(o=>o.at ? general(n) : o.q ?? "").join(""), col:s.col};
  let x = number(s.t, v); if(neg && /[1-9]/.test(x)) x = "-" + x;
  return {x, col:s.col};
}

// ---------- 색 ----------
const IDX = ("000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333").split(" ");
const THEME0 = ["FFFFFF","000000","E7E6E6","44546A","4472C4","ED7D31","A5A5A5","FFC000","5B9BD5","70AD47","0563C1","954F72"];
function tint(hex, t){ if(!t) return hex; let [r,g,b] = [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255); const mx = Math.max(r,g,b), mn = Math.min(r,g,b); let h = 0, s = 0, l = (mx+mn)/2;
  if(mx!==mn){ const d = mx-mn; s = l>.5 ? d/(2-mx-mn) : d/(mx+mn); h = mx===r ? (g-b)/d + (g<b?6:0) : mx===g ? (b-r)/d+2 : (r-g)/d+4; h /= 6; }
  l = t<0 ? l*(1+t) : l*(1-t) + t; const q = l<.5 ? l*(1+s) : l+s-l*s, p = 2*l-q, f = x=>{ x = (x+1)%1; return x<1/6 ? p+(q-p)*6*x : x<1/2 ? q : x<2/3 ? p+(q-p)*(2/3-x)*6 : p; };
  return [f(h+1/3), f(h), f(h-1/3)].map(v=>Math.round(Math.min(1, Math.max(0, v))*255).toString(16).padStart(2,"0")).join("").toUpperCase(); }

// ---------- 읽기 ----------
async function read(buf, JSZip, lim){
  const z = await JSZip.loadAsync(buf), get = p=>z.file(p) ? z.file(p).async("string") : Promise.resolve(null);
  const wb = xml(await get("xl/workbook.xml")), rels = xml(await get("xl/_rels/workbook.xml.rels") || "<r/>"), rel = {}; kids(rels,"Relationship").forEach(r=>rel[r.getAttribute("Id")] = r.getAttribute("Target"));
  const d1904 = kids(wb,"workbookPr").some(e=>/^(1|true)$/.test(e.getAttribute("date1904")||"")) ? 1462 : 0;
  // 테마 색
  const TH = THEME0.slice(), tf = Object.keys(z.files).find(n=>/^xl\/theme\/theme\d*\.xml$/.test(n));
  if(tf){ const sch = one(xml(await get(tf)), "clrScheme"); if(sch) ["lt1","dk1","lt2","dk2","accent1","accent2","accent3","accent4","accent5","accent6","hlink","folHlink"].forEach((n,i)=>{ const e = child(sch, n), c = e && e.children[0]; const v = c && (c.getAttribute("lastClr") || c.getAttribute("val")); if(/^[0-9a-f]{6}$/i.test(v||"")) TH[i] = v.toUpperCase(); }); }
  const color = e=>{ if(!e) return null; const a = e.getAttribute("rgb"), th = e.getAttribute("theme"), ix = e.getAttribute("indexed"), t = +(e.getAttribute("tint")||0); let h = a ? a.slice(-6).toUpperCase() : th!=null ? TH[+th] : ix!=null ? (+ix>=64 ? null : IDX[+ix]) : null; return h ? tint(h, t) : null; };
  const font = e=>{ const f = {b:on(child(e,"b"))?1:0, i:on(child(e,"i"))?1:0, un:on(child(e,"u"))?1:0, s:on(child(e,"strike"))?1:0, sz:+((child(e,"sz")||{getAttribute(){return 0}}).getAttribute("val"))||0, col:color(child(e,"color"))}; const va = child(e,"vertAlign"); if(va) f.v = va.getAttribute("val")==="superscript" ? 1 : va.getAttribute("val")==="subscript" ? -1 : 0; if(f.col==="000000") f.col = null; return f; };
  const FN = [], FL = [], BD = [], XF = [], NF = {}, stx = await get("xl/styles.xml");
  if(stx){ const S = xml(stx), sec = n=>child(S.documentElement, n);
    kids(S,"numFmt").forEach(f=>NF[f.getAttribute("numFmtId")] = f.getAttribute("formatCode")||"");
    const L = n=>{ const e = sec(n); return e ? Array.from(e.children) : []; };
    L("fonts").forEach(e=>FN.push(font(e)));
    L("fills").forEach(e=>{ const p = child(e,"patternFill"), g = child(e,"gradientFill"); if(g){ FL.push(color(one(g,"color"))); return; } const t = p && p.getAttribute("patternType"); if(!t || t==="none"){ FL.push(null); return; } const fg = color(child(p,"fgColor")), bg = color(child(p,"bgColor")); FL.push(t==="solid" ? fg : t==="gray125" && !fg ? null : fg || bg || "E6E6E6"); });
    const side = e=>{ const t = e && e.getAttribute("style"); if(!t || t==="none") return null; return {w: {hair:.35, thin:.6, dotted:.5, dashed:.6, dashDot:.6, dashDotDot:.6, medium:1.25, mediumDashed:1.25, mediumDashDot:1.25, mediumDashDotDot:1.25, slantDashDot:1.25, thick:2, double:1}[t] || .6, c: color(child(e,"color"))}; };
    L("borders").forEach(e=>{ const b = ["top","right","bottom","left"].map(n=>side(child(e, n) || (n==="right" ? child(e,"end") : n==="left" ? child(e,"start") : null))); BD.push(b.some(Boolean) ? b : null); });
    L("cellXfs").forEach(x=>{ const id = +x.getAttribute("numFmtId")||0, a = child(x,"alignment"), ga = n=>a ? a.getAttribute(n) : null;
      XF.push({nf: NF[id] ?? BI[id] ?? null, f: FN[+x.getAttribute("fontId")||0] || {}, bg: FL[+x.getAttribute("fillId")||0] || null, bd: BD[+x.getAttribute("borderId")||0] || null, al: ga("horizontal"), va: ga("vertical"), wr: /^(1|true)$/.test(ga("wrapText")||""), ind: +ga("indent")||0}); }); }
  const SS = [], sx = await get("xl/sharedStrings.xml"), runs = si=>{ const R = Array.from(si.children).filter(e=>e.localName==="r"); if(!R.length) return {x: Array.from(si.children).filter(e=>e.localName==="t").map(e=>e.textContent).join("")}; const rs = R.map(r=>({x:(child(r,"t")||{textContent:""}).textContent, ...(child(r,"rPr") ? {f:font(child(r,"rPr"))} : {})})); return {x: rs.map(r=>r.x).join(""), rs: rs.some(r=>r.f) ? rs : null}; };
  if(sx) Array.from(xml(sx).documentElement.children).forEach(e=>{ if(e.localName==="si") SS.push(runs(e)); });
  const DN = {}; kids(wb,"definedName").forEach(d=>{ const n = d.getAttribute("name")||"", i = d.getAttribute("localSheetId"); if(i!=null && /^_xlnm\.Print_(Area|Titles)$/.test(n)) (DN[i] = DN[i] || {})[n.slice(12)] = d.textContent; });
  const out = [], W = kids(wb,"sheet");
  for(let si=0; si<W.length; si++){ const s = W[si]; if(/hidden/i.test(s.getAttribute("state")||"")) continue;
    const rid = s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id"); let p = rel[rid]||""; p = p.startsWith("/") ? p.slice(1) : "xl/" + p.replace(/^\.\//,"");
    const x0 = await get(p); if(!x0) continue; const D = xml(x0), root = D.documentElement, sh = {name: s.getAttribute("name")||`시트${out.length+1}`, rows:[], ht:[], hidR:new Set(), hidC:new Set(), cw:{}, merges:[], cut:0};
    const sf = child(root,"sheetFormatPr"); sh.dw = sf ? +sf.getAttribute("defaultColWidth") || (+sf.getAttribute("baseColWidth")||8) + .43 : 8.43; const px = w=>Math.trunc((256*w + Math.trunc(128/7))/256*7)*.75; sh.dwp = px(sh.dw);
    kids(D,"col").forEach(c=>{ const a = +c.getAttribute("min")-1, b = Math.min(+c.getAttribute("max")-1, a + 300), w = +c.getAttribute("width"); for(let i=a;i<=b;i++){ if(/^(1|true)$/.test(c.getAttribute("hidden")||"") || w===0) sh.hidC.add(i); else if(w) sh.cw[i] = px(w); } });
    const sd = child(root,"sheetData"); let n = 0;
    Array.from(sd ? sd.children : []).forEach((r, ri)=>{ const rn = (+r.getAttribute("r") || ri+1) - 1; if(/^(1|true)$/.test(r.getAttribute("hidden")||"")){ sh.hidR.add(rn); return; } if(++n > lim){ sh.cut++; return; }
      if(r.getAttribute("ht")) sh.ht[rn] = +r.getAttribute("ht"); const row = sh.rows[rn] = [];
      Array.from(r.children).forEach((c, ci)=>{ if(c.localName!=="c") return; const ref = c.getAttribute("r"), col = ref ? colN(ref.replace(/\d+/g,"")) : ci, t = c.getAttribute("t"), X = XF[+(c.getAttribute("s")||0)] || {f:{}}, ve = child(c,"v"), v = ve ? ve.textContent : "";
        const q = {X, x:""};
        if(t==="s"){ const e = v!=="" ? SS[+v] : null; if(e){ q.x = e.x; q.rs = e.rs; } } else if(t==="inlineStr"){ const e = child(c,"is"); if(e){ const y = runs(e); q.x = y.x; q.rs = y.rs; } }
        else if(t==="b"){ q.x = v==="" ? "" : v==="1" ? "TRUE" : "FALSE"; q.k = "b"; } else if(t==="e"){ q.x = v; q.k = "b"; } else if(t==="str") q.x = v;
        else if(v!==""){ const num = +v; if(isNaN(num)) q.x = v; else { const date = X.nf && parse(X.nf).some(z=>z.date), y = format(date ? num + d1904 : num, X.nf); q.x = y.x; q.col = y.col; q.k = "n"; } }
        if(q.k==null && q.x && X.nf && X.nf!=="@" && /@/.test(X.nf)) q.x = format(q.x, X.nf).x;
        if(q.x!=="" || X.bg || X.bd) row[col] = q; }); });
    kids(D,"mergeCell").forEach(m=>{ const g = (m.getAttribute("ref")||"").match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/); if(g) sh.merges.push([+g[2]-1, colN(g[1]), +g[4]-1, colN(g[3])]); });
    const pane = one(D,"pane"); if(pane && /frozen/i.test(pane.getAttribute("state")||"")){ sh.fr = +pane.getAttribute("ySplit")||0; sh.fc = +pane.getAttribute("xSplit")||0; }
    sh.dr = !!child(root,"drawing"); const ps = child(root,"pageSetup"); sh.land = !!ps && ps.getAttribute("orientation")==="landscape";
    const dn = DN[si] || {}, ar = (dn.Area||"").match(/!\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/); if(ar && !/,/.test((dn.Area||"").replace(/'[^']*'/g,""))) sh.area = [+ar[2]-1, colN(ar[1]), +ar[4]-1, colN(ar[3])];
    const ti = (dn.Titles||"").match(/!\$?(\d+):\$?(\d+)/); if(ti) sh.titles = [+ti[1]-1, +ti[2]-1];
    // 엑셀 '표'(Ctrl+T): 머리 줄
    const sr = xml(await get(p.replace(/([^/]+)$/, "_rels/$1.rels")) || "<r/>"); sh.tables = [];
    for(const r of kids(sr,"Relationship")) if(/\/table$/.test(r.getAttribute("Type")||"")){ const tp = r.getAttribute("Target")||"", tx = await get(tp.startsWith("/") ? tp.slice(1) : "xl/" + tp.replace(/^\.\.\//,"")); const e = tx && xml(tx).documentElement, g = e && (e.getAttribute("ref")||"").match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/); if(g && e.getAttribute("headerRowCount")!=="0") sh.tables.push([+g[2]-1, colN(g[1]), +g[4]-1, colN(g[3])]); }
    out.push(sh);
  }
  return out;
}
window.SHIFT_XLOOK = window.SHIFT_XLOOK || {read, format, general};
})();
