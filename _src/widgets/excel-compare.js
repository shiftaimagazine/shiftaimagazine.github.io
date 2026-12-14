// SHIFT AI 무료 도구 — 두 명단 비교(엑셀 두 파일 · 한 파일의 두 시트 · 붙여 넣은 목록).
// 기준 열(이름 · 사번 · 연락처 …)로 두 표의 줄을 맞춰 '둘 다 있음 · 한쪽에만 있음 · 값이 다름 · 한 명단 안 겹침'으로 나누고,
// 비슷한 값(한 글자 다름 · 이름이 들어 있음)은 따로 보여 줘 사람이 '같음'으로 묶게 한다. 띄어쓰기 · 하이픈 · 대소문자 차이는 같은 값으로 본다.
// 엑셀 읽기는 /assets/excel-csv.js 의 window.SHIFT_XL(JSZip 으로 XML 을 직접 읽음), 결과 .xlsx 는 같은 JSZip 으로 색 칸을 넣어 직접 쓴다.
// 명단은 이 브라우저 안에서만 처리하고 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("lcDropA")) return;
const ZIP = "/lib/jszip/jszip.min.js", PAGE = 200, SIM_MAX = 1500000;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const zipLib = ()=>script(ZIP, ()=>!!window.JSZip).then(()=>window.JSZip);
const XL = ()=>script("/assets/excel-csv.js", ()=>!!window.SHIFT_XL).then(()=>window.SHIFT_XL);
const nf = n=>Number(n).toLocaleString("ko-KR");
const pad = n=>String(n).padStart(2,"0");

// 칸 값: 문자열 | 숫자 | true/false | {d: 엑셀 날짜 일련번호, k: "d"|"dt"|"t"} (SHIFT_XL 과 같은 꼴)
const isDate = v=>v && typeof v==="object" && "d" in v;
const blank = v=>v==null || (typeof v==="string" ? !v.trim() : v==="");
function show(v){
  if(v==null || v==="") return "";
  if(isDate(v)){ const d = new Date(Math.round((v.d - 25569) * 86400000));
    const ymd = `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`, hm = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    return v.k==="t" ? hm : v.k==="dt" ? `${ymd} ${hm}` : ymd; }
  if(typeof v==="boolean") return v ? "TRUE" : "FALSE";
  if(typeof v==="number") return String(+v.toPrecision(15));
  return String(v);
}
const colL = n=>{ let s = ""; n++; while(n){ const m = (n-1)%26; s = String.fromCharCode(65+m) + s; n = Math.floor((n-1)/26); } return s; };
const colN = s=>{ let n=0; for(const ch of s) n = n*26 + ch.charCodeAt(0)-64; return n-1; };

// ---------- 같은 값으로 보기(정규화) ----------
// 숫자는 1,000 · 30,000원 · 숫자 칸을 같은 값으로, 날짜는 2026.12.1 · 2026-12-01 · 엑셀 날짜를 같은 값으로 본다.
// 옵션: sp 띄어쓰기 무시 · dg 전화번호 같은 번호는 숫자만(하이픈 · 점 · 괄호 · 앞자리 0 · +82) · cs 대소문자 무시 · pr 괄호 속 글자 무시(기준 열만)
function digitsOf(s){
  let t = s;
  if(/^\+\s*82/.test(t)) t = "0" + t.replace(/^\+\s*82[\s\-.)]*/, "").replace(/^0/, "");
  if(!/^[\d\s\-.()/]+$/.test(t) || /^\d+\.\d+$/.test(t)) return null;
  const d = t.replace(/\D/g, "");
  return d ? d.replace(/^0+(?=\d)/, "") : null;
}
function canon(v, o, key){
  if(v==null || v==="") return "";
  if(isDate(v)) return "D" + show(v);
  if(typeof v==="number") return isFinite(v) ? "N" + (+v.toPrecision(15)) : "S" + String(v);
  if(typeof v==="boolean") return v ? "STRUE" : "SFALSE";
  let s = String(v).normalize("NFKC").replace(/[​-‍﻿ ]/g, " ").trim();
  if(key && o.pr) s = s.replace(/\s*[(\[{<][^)\]}>]*[)\]}>]\s*/g, " ").trim();
  if(!s) return "";
  const m = s.replace(/^[₩$]\s*/, "").replace(/\s*원$/, "");
  if(/^-?\d+$/.test(m)) return "N" + (m[0]==="-" ? "-" : "") + m.replace(/^-?0*(?=\d)/, "");
  if(/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(m) || /^-?\d+\.\d+$/.test(m)) return "N" + (+m.replace(/,/g, ""));
  const d = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?\.?$/);
  if(d && +d[2]>=1 && +d[2]<=12 && +d[3]>=1 && +d[3]<=31) return "D" + d[1] + "-" + pad(d[2]) + "-" + pad(d[3]);
  if(o.dg){ const g = digitsOf(s); if(g!==null && g.length>=4) return "N" + g; }
  s = o.sp ? s.replace(/\s+/g, "") : s.replace(/\s+/g, " ");
  if(o.cs) s = s.toLowerCase();
  return "S" + s;
}

// ---------- 열 이름 ----------
const hn = s=>show(s).normalize("NFKC").toLowerCase().replace(/[\s_\-·.:/()（）\[\]]/g, "");
// 같은 뜻의 열 이름 무리. [무리, 기준 열로 고를 때 가산점, 이름들]
const GROUPS = [
  ["id", 5, "사번 사원번호 직원번호 학번 회원번호 고객번호 아이디 id 계정 회원id 사용자id userid 접수번호 신청번호 주문번호 수험번호 등록번호 관리번호"],
  ["biz", 5, "사업자번호 사업자등록번호"],
  ["email", 4, "이메일 메일 이메일주소 메일주소 전자우편 email e-mail mail"],
  ["code", 4, "코드 상품코드 제품코드 품목코드 품번 sku 바코드 모델명 모델번호"],
  ["name", 3, "이름 성명 성함 name 이름한글 한글이름 고객명 고객이름 회원명 회원이름 학생명 학생이름 사원명 직원명 참석자 참석자명 신청자 신청자명 입금자 입금자명 예금주 보낸분 보내는분 보낸사람 의뢰인 수령인 수취인 받는분 참가자 참가자명 대상자 성명한글"],
  ["phone", 2, "연락처 전화 전화번호 휴대폰 휴대폰번호 핸드폰 핸드폰번호 휴대전화 휴대전화번호 phone mobile tel hp 연락처휴대폰"],
  ["org", 1, "회사 회사명 업체 업체명 거래처 거래처명 상호 기관 기관명 학교 학교명"],
  ["item", 1, "상품명 품명 품목 제품명 상품 제품"],
  ["birth", 0, "생년월일 생일 출생일"],
  ["dept", 0, "소속 부서 부서명 팀 팀명 소속팀 소속부서"],
  ["rank", 0, "직급 직위 직책"],
  ["grade", 0, "등급 회원등급"],
  ["money", 0, "금액 입금액 입금금액 납부액 납부금액 결제금액 회비 참가비"],
  ["date", 0, "날짜 일자 입금일 입금일자 신청일 신청일자 등록일 가입일 결제일 주문일"],
  ["addr", 0, "주소 배송지 거주지"],
].map(([g, w, xs])=>({g, w, set: new Set(xs.split(" ").map(hn))}));
const grpOf = h=>{ const k = hn(h); for(const x of GROUPS) if(x.set.has(k)) return x; return null; };
// 열 이름 줄 찾기에 쓰는 낱말(이 낱말이 든 칸이 있는 줄은 열 이름 줄일 가능성이 큼)
const HEADW = new Set(("번호 순번 연번 no 주소 소속 부서 팀 직급 직위 직책 회사 업체 거래처 상호 기관 학교 학과 학년 반 성별 나이 비고 메모 상태 구분 분류 종류 "
  + "수량 금액 단가 가격 합계 날짜 일자 일시 시간 입금 출금 잔액 회비 참가비 등급 지역 담당 담당자 내용 제목 링크 url 참석 출석 결제 주문 배송 생년월일 "
  + "name email phone code date total amount qty status type category title dept team grade note").split(" ").map(hn));
const isHeadWord = s=>{ const k = hn(s); if(!k || k.length>14) return false;
  return HEADW.has(k) || !!grpOf(s) || /(번호|일자|일시|금액|코드|주소|이름|명단|연락처|여부|수량|날짜)$/.test(k); };
const looksData = v=>{ if(blank(v)) return false; if(typeof v!=="string") return true; const s = v.trim();
  return /^[+\d][\d\s\-.()/,]*$/.test(s) || /@/.test(s) || /^\d{4}[-./년]/.test(s) || s.length>40; };

// ---------- 두 칸(A · B) ----------
const side = k=>({k, name: k+" 명단", touched: false, src: null, text: "", sheet: 0, head: "auto", err: ""});
let S = {A: side("A"), B: side("B")};
let keys = null, keysUser = false, cols = null, colsUser = false, manual = [], tab = "", shown = PAGE, R = null, busy = 0;
const opt = ()=>({sp: $("lcOSp").checked, dg: $("lcODg").checked, cs: $("lcOCs").checked, pr: $("lcOPr").checked});
const nm = k=>(S[k].name || k+" 명단").trim() || k+" 명단";

// 붙여 넣은 글 → 표: 엑셀에서 복사한 칸(탭) · CSV · 한 줄에 하나 · 쉼표로 이은 한 줄
function parseDelim(s, d){
  const rows = []; let row = [], cell = "", q = false;
  for(let i=0;i<s.length;i++){
    const c = s[i];
    if(q){ if(c==='"'){ if(s[i+1]==='"'){ cell+='"'; i++; } else q = false; } else cell += c; continue; }
    if(c==='"' && cell===""){ q = true; continue; }
    if(c===d){ row.push(cell); cell = ""; continue; }
    if(c==="\n"){ row.push(cell); rows.push(row); row = []; cell = ""; continue; }
    cell += c;
  }
  if(cell!=="" || row.length){ row.push(cell); rows.push(row); }
  return rows;
}
function parseText(s){
  s = s.replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  if(!s.trim()) return [];
  if(s.includes("\t")) return parseDelim(s, "\t");
  const lines = s.split("\n"), full = lines.filter(l=>l.trim());
  if(full.length===1){
    const one = full[0].trim();
    if(/[,，、;·]/.test(one)) return one.split(/\s*[,，、;·]\s*/).filter(x=>x.trim()).map(x=>[x.trim()]);
    const parts = one.split(/\s+/);
    if(parts.length>=2 && parts.every(p=>/^[가-힣]{2,5}$/.test(p))) return parts.map(x=>[x]);
    return [[one]];
  }
  const cm = full.map(l=>(l.match(/,/g)||[]).length);
  if(cm[0]>0 && cm.filter(n=>n===cm[0]).length >= full.length*0.8) return parseDelim(s, ",");
  // 한 줄에 하나: 앞 번호(1. · 1) · -) 와 끝의 '님'은 대부분의 줄에 있을 때만 뗀다(카톡에서 복사한 명단)
  let xs = lines.map(l=>l.trim());
  const num = /^(?:\d{1,4}\s*[.)]\s*|[-•·*▪◦]\s+)/;
  if(xs.filter(l=>num.test(l)).length >= full.length*0.6) xs = xs.map(l=>l.replace(num, ""));
  if(xs.filter(l=>/[가-힣]님$/.test(l)).length >= full.length*0.6) xs = xs.map(l=>l.replace(/([가-힣])님$/, "$1"));
  else xs = xs.map(l=>/^[가-힣]{2,4}님$/.test(l) ? l.slice(0, -1) : l);   // '이서연님'처럼 이름에만 붙은 '님'은 한 줄만 있어도 뗀다
  return xs.map(l=>[l]);
}

// 세로로 합친 칸(부서 같은 칸을 여러 줄에 걸쳐 합친 것)은 같은 값으로 채워 비교한다. 가로로만 합친 제목 줄은 그대로 둔다.
function fillMerges(rows, merges){
  for(const ref of merges || []){
    const m = String(ref).match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/); if(!m) continue;
    const c = colN(m[1]), r1 = +m[2]-1, r2 = +m[4]-1; if(r2<=r1) continue;
    const v = (rows[r1]||[])[c]; if(blank(v)) continue;
    for(let r=r1+1; r<=r2 && r<rows.length; r++){ const row = rows[r] || (rows[r] = []); if(blank(row[c])) row[c] = v; }
  }
  return rows;
}
// 열 이름 줄 찾기: 위쪽 12줄 가운데 열 이름 낱말이 든 줄(칸이 많은 줄 먼저), 없으면 여러 열 표의 '글자만 있는 첫 줄' 아래에 숫자 · 날짜 · 번호가 오는지 본다.
function guessHead(rows){
  const top = rows.slice(0, 12), filled = r=>(r||[]).filter(v=>!blank(v));
  let best = -1, bn = 0;
  top.forEach((r,i)=>{ const f = filled(r); if(!f.length) return;
    const hw = f.filter(v=>typeof v==="string" && isHeadWord(v)).length, bad = f.filter(looksData).length;
    if(hw && !bad && f.length > bn){ best = i; bn = f.length; } });
  if(best>=0) return best;
  const width = Math.max(0, ...rows.slice(0, 60).map(r=>filled(r).length));
  if(width<2) return -1;
  const i = top.findIndex(r=>filled(r).length>=2);
  if(i<0) return -1;
  const f = filled(top[i]);
  if(f.length < width*0.6 || f.some(v=>typeof v!=="string" || looksData(v)) || new Set(f.map(v=>v.trim())).size!==f.length) return -1;
  const below = rows.slice(i+1, i+30);
  for(let c=0;c<(top[i]||[]).length;c++) if(!blank(top[i][c]) && below.filter(r=>r && looksData(r[c])).length >= Math.max(1, below.length*0.5)) return i;
  return -1;
}
const TOTAL = /^\s*(합\s*계|소\s*계|총\s*계|누\s*계|총\s*합|total|subtotal|sum)\s*$/i;
// 한 칸의 표: {head, rows, no(원래 줄 번호), total(합계 줄 표시), headRow, auto}
function table(k){
  const s = S[k]; if(!s.src) return null;
  const raw = s.src.sheets[s.sheet] ? s.src.sheets[s.sheet].rows : [];
  const auto = guessHead(raw);
  const hr = s.head==="auto" ? auto : s.head==="0" ? -1 : Math.min(+s.head - 1, Math.max(0, raw.length-1));
  const width = Math.max(0, ...raw.slice(0, 5000).map(r=>(r||[]).length), hr>=0 ? (raw[hr]||[]).length : 0);
  const head = [], seen = new Map();
  for(let c=0;c<width;c++){
    let h = hr>=0 ? show((raw[hr]||[])[c]).replace(/\s+/g, " ").trim() : "";
    if(!h) h = s.src.kind==="text" && width===1 ? "값" : colL(c) + "열";
    const n = (seen.get(h)||0) + 1; seen.set(h, n); head.push(n>1 ? `${h} ${n}` : h);
  }
  const rows = [], no = [], total = [];
  for(let r=hr+1; r<raw.length; r++){
    const row = raw[r]; if(!row || row.every(blank)) continue;
    rows.push(Array.from({length: width}, (_, c)=>row[c] ?? "")); no.push(r+1);
    const first = row.find(v=>!blank(v)); total.push(typeof first==="string" && TOTAL.test(first));
  }
  return {k, head, rows, no, total, headRow: hr, auto, kind: s.src.kind};
}

// ---------- 기준 열 · 비교할 열 고르기 ----------
function colInfo(T, c, o){
  const set = new Set(); let n = 0, fill = 0;
  const lim = Math.min(T.rows.length, 4000);
  for(let i=0;i<lim;i++){ if(T.total[i]) continue; n++; const v = canon(T.rows[i][c], o, true); if(v){ fill++; set.add(v); } }
  return {set, fill: n ? fill/n : 0, uniq: fill ? set.size/fill : 0};
}
function autoKeys(TA, TB, o){
  const ia = TA.head.map((_,c)=>colInfo(TA, c, o)), ib = TB.head.map((_,c)=>colInfo(TB, c, o));
  const named = TA.headRow>=0 && TB.headRow>=0;
  let best = null, bs = -1;
  const many = TA.head.length * TB.head.length > 900;
  TA.head.forEach((ha, a)=>TB.head.forEach((hb, b)=>{
    const ga = grpOf(ha), gb = grpOf(hb), same = named && hn(ha)===hn(hb), grp = named && ga && gb && ga===gb;
    if(many && !same && !grp) return;
    const A = ia[a], B = ib[b]; if(A.fill<0.3 || B.fill<0.3) return;
    const [x, y] = A.set.size<=B.set.size ? [A.set, B.set] : [B.set, A.set];
    let hit = 0; for(const v of x) if(y.has(v)) hit++;
    const ov = x.size ? hit/x.size : 0;
    const w = grp ? ga.w : 0;
    const sc = ov * (0.45 + 0.55*Math.min(A.uniq, B.uniq)) + (same ? 0.15 : grp ? 0.1 : 0) + w*0.04 - (ga && ga.g==="money" ? 0.3 : 0);
    if(sc > bs){ bs = sc; best = [a, b]; }
  }));
  return [best || [0, 0]];
}
function autoCols(TA, TB, K){
  const ka = new Set(K.map(x=>x[0])), kb = new Set(K.map(x=>x[1])), used = new Set(), out = [];
  if(TA.headRow<0 || TB.headRow<0) return out;
  TA.head.forEach((h, a)=>{ if(ka.has(a)) return;
    let b = TB.head.findIndex((x, j)=>!kb.has(j) && !used.has(j) && hn(x)===hn(h));
    if(b<0){ const g = grpOf(h);
      if(g){ const cand = TB.head.map((x, j)=>j).filter(j=>!kb.has(j) && !used.has(j) && grpOf(TB.head[j])===g);
        if(cand.length===1 && TA.head.filter((x, i)=>!ka.has(i) && grpOf(x)===g).length===1) b = cand[0]; } }
    if(b>=0){ used.add(b); out.push([a, b]); } });
  return out;
}

// ---------- 비교 ----------
function keyOf(T, i, K, side, o){
  const parts = K.map(x=>canon(T.rows[i][x[side]], o, true));
  return parts[0] ? parts.join("\u0001") : "";
}
const keyShow = (T, i, K, side)=>K.map(x=>show(T.rows[i][x[side]])).filter(Boolean).join(" / ");
function within1(a, b){
  if(a===b) return 0;
  const la = a.length, lb = b.length; if(Math.abs(la-lb)>1) return -1;
  let i = 0; while(i<la && i<lb && a[i]===b[i]) i++;
  if(la===lb){
    if(a.slice(i+1)===b.slice(i+1)) return 1;
    if(i+1<la && a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2)) return 2;
    return -1;
  }
  return (la>lb ? a.slice(i+1)===b.slice(i) : a.slice(i)===b.slice(i+1)) ? 1 : -1;
}
function similar(onlyA, onlyB){
  if(!onlyA.length || !onlyB.length) return {list: [], skip: false};
  if(onlyA.length*onlyB.length > SIM_MAX) return {list: [], skip: true};
  const cand = [];
  onlyA.forEach((ga, ia)=>{
    const a = ga.k.split("\u0001")[0], ta = a[0], xa = a.slice(1);
    onlyB.forEach((gb, ib)=>{
      const b = gb.k.split("\u0001")[0]; if(b[0]!==ta) return;
      const xb = b.slice(1);
      if(ta==="N"){ if(xa.length>=7 && xb.length>=7){ const d = within1(xa, xb); if(d>0) cand.push({ia, ib, sc: d===2 ? 3 : 2, why: d===2 ? "숫자 두 개 순서가 바뀜" : "숫자 하나 다름"}); } return; }
      if(ta!=="S") return;
      const [s, l] = xa.length<=xb.length ? [xa, xb] : [xb, xa];
      if(s.length>=2 && l.length>s.length && l.length-s.length<=10 && l.includes(s) && (s.length>=3 || /^[가-힣]+$/.test(s))){
        cand.push({ia, ib, sc: l.length-s.length<=4 ? 3 : 1, why: /^[가-힣]{2,5}$/.test(s) ? "이름이 들어 있음" : "값이 들어 있음"}); return; }
      if(s.length>=3){ const d = within1(xa, xb); if(d>0) cand.push({ia, ib, sc: d===2 ? 3 : 2, why: d===2 ? "글자 순서가 바뀜" : "한 글자 다름"}); }
    });
  });
  cand.sort((x, y)=>y.sc-x.sc || x.ia-y.ia || x.ib-y.ib);
  const ua = new Set(), ub = new Set(), list = [];
  for(const c of cand){ if(ua.has(c.ia) || ub.has(c.ib)) continue; ua.add(c.ia); ub.add(c.ib); list.push({a: onlyA[c.ia], b: onlyB[c.ib], why: c.why}); }
  return {list, skip: false};
}
function compare(){
  const TA = table("A"), TB = table("B"); if(!TA || !TB) return null;
  const o = opt();
  if(!keys || !keysUser || keys.some(([a, b])=>a>=TA.head.length || b>=TB.head.length)){ keys = autoKeys(TA, TB, o); keysUser = false; }
  if(!cols || !colsUser || cols.some(([a, b])=>a>=TA.head.length || b>=TB.head.length)){ cols = autoCols(TA, TB, keys); colsUser = false; }
  const K = keys, kset = new Set(K.map(x=>x[0])), C = cols.filter(([a])=>!kset.has(a));
  const group = (T, side)=>{ const m = new Map(), skip = {blank: 0, total: 0}, kOf = new Array(T.rows.length).fill("");
    T.rows.forEach((_, i)=>{ if(T.total[i]){ skip.total++; return; } const k = keyOf(T, i, K, side, o); kOf[i] = k;
      if(!k){ skip.blank++; return; } const g = m.get(k); if(g) g.push(i); else m.set(k, [i]); });
    return {m, skip, kOf}; };
  const GA = group(TA, 0), GB = group(TB, 1);
  // 손으로 '같음'으로 묶은 짝(줄 번호로 기억 → 옵션을 바꿔도 그대로)
  const alias = new Map(), aliasB = new Set(), man = [];
  manual = manual.filter(p=>p.ai<TA.rows.length && p.bi<TB.rows.length);
  for(const p of manual){ const ka = GA.kOf[p.ai], kb = GB.kOf[p.bi]; if(!ka || !kb || ka===kb || alias.has(ka) || aliasB.has(kb)) continue;
    if(GB.m.has(ka)) continue; alias.set(ka, kb); aliasB.add(kb); man.push(p); }
  const both = [], onlyA = [], onlyB = [], usedB = new Set();
  for(const [k, a] of GA.m){
    const bk = GB.m.has(k) ? k : alias.get(k);
    if(bk && GB.m.has(bk) && !usedB.has(bk)){ usedB.add(bk); both.push({k, a, b: GB.m.get(bk), man: bk!==k, chg: []}); }
    else onlyA.push({k, a});
  }
  for(const [k, b] of GB.m) if(!usedB.has(k)) onlyB.push({k, b});
  for(const g of both){ const ra = TA.rows[g.a[0]], rb = TB.rows[g.b[0]];
    for(const [ca, cb] of C) if(canon(ra[ca], o, false)!==canon(rb[cb], o, false)) g.chg.push([ca, cb]); }
  const dupA = [...GA.m].filter(([, a])=>a.length>1), dupB = [...GB.m].filter(([, b])=>b.length>1);
  const sim = similar(onlyA, onlyB);
  return {TA, TB, K, C, o, GA, GB, both, onlyA, onlyB, chg: both.filter(g=>g.chg.length), dupA, dupB, sim, man};
}

// ---------- 그리기: 두 칸 ----------
function srcInfo(k){
  const s = S[k], el = $("lcInfo"+k), set = $("lcSet"+k), prev = $("lcPrev"+k), file = $("lcFileBox"+k);
  const T = s.src ? table(k) : null;
  file.hidden = !(s.src && s.src.kind!=="text");
  $("lcDrop"+k).hidden = !file.hidden; $("lcText"+k).hidden = !file.hidden;
  if(s.err){ el.innerHTML = `<span class="lcbad">${esc(s.err)}</span>`; set.hidden = true; prev.hidden = true; return; }
  if(!T){ el.textContent = ""; set.hidden = true; prev.hidden = true; return; }
  if(!file.hidden){
    const sh = s.src.sheets;
    $("lcFName"+k).textContent = s.src.file;
    $("lcFMeta"+k).textContent = (sh.length>1 ? `시트 ${sh.length}장 · ` : "") + (s.src.kind==="xlsx" ? "엑셀" : s.src.kind==="json" ? "JSON" : "CSV");
  }
  const sel = $("lcSheet"+k), sh = s.src.sheets;
  sel.closest("label").hidden = sh.length<2;
  if(sh.length>1) sel.innerHTML = sh.map((x, i)=>`<option value="${i}"${i===s.sheet?" selected":""}>${esc(x.name)} (${nf(x.rows.filter(r=>r && !r.every(blank)).length)}줄)</option>`).join("");
  const hs = $("lcHead"+k), autoT = T.auto>=0 ? `자동 (${T.auto+1}번째 줄)` : "자동 (열 이름 없음)";
  hs.options[0].textContent = autoT; hs.value = s.head;
  set.hidden = false;
  const nT = T.total.filter(Boolean).length;
  el.innerHTML = `<b>${nf(T.rows.length - nT)}줄</b> · 열 ${T.head.length}개` + (T.headRow>=0 ? ` · 열 이름: ${esc(T.head.slice(0, 4).join(", "))}${T.head.length>4?" …":""}` : " · 열 이름 없음") + (nT ? ` · 합계 줄 ${nT}개 뺌` : "");
  if(!file.hidden && T.rows.length){
    const n = Math.min(3, T.rows.length), w = Math.min(T.head.length, 8);
    prev.innerHTML = `<table><thead><tr>${T.head.slice(0, w).map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${T.rows.slice(0, n).map(r=>`<tr>${r.slice(0, w).map(v=>`<td>${esc(show(v))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    prev.hidden = false;
  } else prev.hidden = true;
}

// ---------- 그리기: 맞추는 방법 ----------
function optsUI(r){
  const box = $("lcKeys"), cw = $("lcColsW");
  if(!r){ box.innerHTML = `<p class="hint">두 명단을 넣으면 기준 열을 알아서 고릅니다.</p>`; $("lcAddKey").hidden = true; cw.hidden = true; return; }
  const {TA, TB} = r;
  const opts = (T, cur)=>T.head.map((h, i)=>{ const ex = T.rows.slice(0, 40).map(x=>show(x[i])).find(Boolean) || "";
    return `<option value="${i}"${i===cur?" selected":""}>${esc(h)}${ex && ex!==h ? " · 예: " + esc(ex.slice(0, 14)) : ""}</option>`; }).join("");
  box.innerHTML = r.K.map(([a, b], i)=>`<div class="lckey"><span class="lck-l">${i ? "기준 열 " + (i+1) : "기준 열"}</span>`
    + `<label><span class="sr">${esc(nm("A"))} 기준 열</span><select data-kk="${i}" data-ks="0">${opts(TA, a)}</select></label><span class="lceq" aria-hidden="true">=</span>`
    + `<label><span class="sr">${esc(nm("B"))} 기준 열</span><select data-kk="${i}" data-ks="1">${opts(TB, b)}</select></label>`
    + (i ? `<button type="button" class="ghost mini" data-krm="${i}">빼기</button>` : `<small class="lck-n">${keysUser ? "직접 고름" : "자동으로 고름"}</small>`) + `</div>`).join("");
  $("lcAddKey").hidden = r.K.length>=3 || TA.head.length<2 || TB.head.length<2;
  // 비교할 열(값이 다른지 볼 열)
  const kset = new Set(r.K.map(x=>x[0])), kbs = new Set(r.K.map(x=>x[1]));
  const mapB = new Map(cols.map(([a, b])=>[a, b]));
  const rows = TA.head.map((h, a)=>{ if(kset.has(a)) return "";
    const cur = mapB.has(a) ? mapB.get(a) : -1;
    return `<label class="lccol"><span>${esc(h)}</span><span aria-hidden="true">↔</span><select data-col="${a}" aria-label="${esc(h)}와 비교할 ${esc(nm("B"))} 열"><option value="-1">비교 안 함</option>${TB.head.map((x, b)=>kbs.has(b) ? "" : `<option value="${b}"${b===cur?" selected":""}>${esc(x)}</option>`).join("")}</select></label>`; }).join("");
  cw.hidden = !rows;
  $("lcCols").innerHTML = rows;
  const on = r.C.map(([a, b])=>TA.head[a]===TB.head[b] ? TA.head[a] : `${TA.head[a]}↔${TB.head[b]}`);
  $("lcColsN").textContent = on.length ? `${on.length}개: ${on.slice(0, 4).join(", ")}${on.length>4?" …":""}` : "없음 (기준 열만 맞춰 봅니다)";
}

// ---------- 그리기: 결과 ----------
const LAB = ()=>({both: "둘 다 있음", a: nm("A")+"에만", b: nm("B")+"에만", chg: "값이 다름", dup: "한 명단 안 겹침"});
function counts(r){ return {both: r.both.length, a: r.onlyA.length, b: r.onlyB.length, chg: r.chg.length, dup: r.dupA.length + r.dupB.length}; }
function results(){
  const r = R, sum = $("lcSum"), out = $("lcOut"), st = $("lcStatus");
  const on = !!r && (r.TA.rows.length>0 && r.TB.rows.length>0);
  ["lcGo", "lcCopy", "lcKeysCopy"].forEach(id=>$(id).disabled = !on);
  if(!on){ sum.innerHTML = ""; out.innerHTML = ""; $("lcNote").hidden = true; $("lcSim").hidden = true;
    st.textContent = R ? "명단에 줄이 없습니다. 넣은 내용을 확인해 주세요." : (S.A.src || S.B.src ? "다른 쪽 명단도 넣어 주세요." : "두 명단을 넣으면 바로 비교합니다."); return; }
  const n = counts(r), L = LAB();
  st.textContent = `${nm("A")} ${nf(r.GA.m.size)}개 · ${nm("B")} ${nf(r.GB.m.size)}개를 비교했습니다.`;
  const order = ["a", "b", "chg", "both", "dup"].filter(t=>t!=="chg" || r.C.length).filter(t=>t!=="dup" || n.dup);
  if(!order.includes(tab) || (!n[tab] && tab!=="both")) tab = order.find(t=>n[t]) || "both";
  const sub = {a: `${nm("B")}에 없음`, b: `${nm("A")}에 없음`, chg: r.C.length ? r.C.slice(0, 3).map(([a])=>r.TA.head[a]).join(" · ") + (r.C.length>3?" …":"") + " 비교" : "", both: r.chg.length ? `값이 다른 ${nf(r.chg.length)}개 포함` : "기준값이 같은 줄", dup: "같은 기준값이 두 번 이상"};
  sum.innerHTML = ["both", "a", "b", "chg", "dup"].filter(t=>order.includes(t)).map(t=>`<button type="button" class="lcs lcs-${t}" data-tab="${t}" aria-pressed="${t===tab}"><b>${nf(n[t])}</b><span>${esc(L[t])}</span><small>${esc(sub[t])}</small></button>`).join("");
  // 알림
  const notes = [], bl = r.GA.skip.blank + r.GB.skip.blank, tt = r.GA.skip.total + r.GB.skip.total;
  if(bl) notes.push(`기준 열이 빈 줄 ${nf(bl)}개(${nm("A")} ${nf(r.GA.skip.blank)} · ${nm("B")} ${nf(r.GB.skip.blank)})는 비교하지 않았습니다. 엑셀 파일의 '전체' 시트에 '기준값 없음'으로 표시됩니다.`);
  if(tt) notes.push(`'합계'·'소계' 줄 ${nf(tt)}개는 비교하지 않았습니다.`);
  if(n.dup && r.K.length===1){ const nameK = grpOf(r.TA.head[r.K[0][0]]);
    notes.push(`같은 기준값이 두 번 이상 나오는 값이 ${nf(n.dup)}개 있습니다.` + (nameK && nameK.g==="name" ? " 동명이인이라면 '기준 열 더하기'로 연락처·생년월일을 함께 맞춰 보세요." : " 같은 사람이 두 번 들어갔는지 확인해 보세요.")); }
  if(!r.both.length && r.onlyA.length && r.onlyB.length) notes.push(`겹치는 값이 하나도 없습니다. 기준 열이 맞는지(위 2단계) 확인해 보세요.`);
  $("lcNote").innerHTML = notes.map(x=>`<li>${esc(x)}</li>`).join(""); $("lcNote").hidden = !notes.length;
  simUI(r);
  out.innerHTML = view(r, tab, shown);
}
function simUI(r){
  const box = $("lcSim"), list = r.sim.list, man = r.man;
  if(!list.length && !man.length && !r.sim.skip){ box.hidden = true; box.innerHTML = ""; return; }
  const sv = (T, i, s)=>esc(keyShow(T, i, r.K, s));
  let h = "";
  if(list.length) h += `<b class="lcsh">비슷한 값 ${nf(list.length)}쌍 <small>같은 사람·같은 항목이면 '같음'을 누르세요. 결과와 엑셀 파일에 바로 반영됩니다.</small></b><ul>`
    + list.slice(0, 30).map((x, i)=>`<li><span class="lcv">${sv(r.TA, x.a.a[0], 0)}</span><span class="lcar" aria-hidden="true">↔</span><span class="lcv">${sv(r.TB, x.b.b[0], 1)}</span><span class="lcwhy">${esc(x.why)}</span><button type="button" class="ghost mini" data-acc="${i}" aria-label="${sv(r.TA, x.a.a[0], 0)}, ${sv(r.TB, x.b.b[0], 1)} 같음으로 묶기">같음</button></li>`).join("")
    + `</ul>` + (list.length>30 ? `<p class="hint">나머지 ${nf(list.length-30)}쌍은 엑셀 파일의 '비슷한 값' 시트에 있습니다.</p>` : "")
    + (list.length>1 ? `<button type="button" class="ghost mini" id="lcAccAll">${nf(Math.min(list.length, 30))}쌍 모두 같음으로</button>` : "");
  if(r.sim.skip) h += `<p class="hint">한쪽에만 있는 값이 너무 많아 비슷한 값 찾기는 건너뛰었습니다.</p>`;
  if(man.length) h += `<b class="lcsh">같음으로 묶은 값 ${nf(man.length)}쌍</b><ul class="lcman">` + man.map((p, i)=>`<li><span class="lcv">${sv(r.TA, p.ai, 0)}</span><span class="lcar" aria-hidden="true">=</span><span class="lcv">${sv(r.TB, p.bi, 1)}</span><button type="button" class="ghost mini" data-unacc="${i}" aria-label="${sv(r.TA, p.ai, 0)}, ${sv(r.TB, p.bi, 1)} 묶음 되돌리기">되돌리기</button></li>`).join("") + `</ul>`;
  box.innerHTML = h; box.hidden = false;
}
const cell = v=>esc(show(v));
// 표 한 장: 화면 · 복사 · 엑셀이 같은 내용을 쓰게 [머리, 줄들(칸 = {v, c: 'k'|'chg'|''})] 로 만든다
function sheetOf(r, t){
  const {TA, TB, K, C} = r, ka = new Set(K.map(x=>x[0])), kb = new Set(K.map(x=>x[1]));
  const A = nm("A"), B = nm("B");
  if(t==="a" || t==="b"){
    const T = t==="a" ? TA : TB, ks = t==="a" ? ka : kb, gs = t==="a" ? r.onlyA : r.onlyB;
    const rows = []; for(const g of gs) for(const i of (t==="a" ? g.a : g.b)) rows.push([{v: T.no[i]}, ...T.rows[i].map((v, c)=>({v, c: ks.has(c) ? "k" : ""}))]);
    return {head: ["원래 줄", ...T.head], rows, keyCol: 1 + [...ks][0]};
  }
  if(t==="chg"){
    const rows = []; for(const g of r.chg){ const ra = TA.rows[g.a[0]], rb = TB.rows[g.b[0]];
      for(const [ca, cb] of g.chg) rows.push([{v: keyShow(TA, g.a[0], K, 0), c: "k"}, {v: TA.head[ca]===TB.head[cb] ? TA.head[ca] : `${TA.head[ca]} ↔ ${TB.head[cb]}`}, {v: ra[ca], c: "old"}, {v: rb[cb], c: "new"}, {v: TA.no[g.a[0]]}, {v: TB.no[g.b[0]]}]); }
    return {head: ["기준값", "다른 열", A+" 값", B+" 값", A+" 줄", B+" 줄"], rows, keyCol: 0};
  }
  if(t==="both"){
    const paired = new Set(C.map(x=>x[1])), extra = TB.head.map((_, b)=>b).filter(b=>!kb.has(b) && !paired.has(b));
    const rows = r.both.map(g=>{ const ra = TA.rows[g.a[0]], rb = TB.rows[g.b[0]], ch = new Map(g.chg.map(([a, b])=>[a, b]));
      return [{v: TA.no[g.a[0]]}, {v: TB.no[g.b[0]]}, ...ra.map((v, c)=>ch.has(c) ? {v, nv: rb[ch.get(c)], c: "chg"} : {v, c: ka.has(c) ? (g.man ? "km" : "k") : ""}), ...extra.map(b=>({v: rb[b]}))]; });
    return {head: [A+" 줄", B+" 줄", ...TA.head, ...extra.map(b=>`${B}: ${TB.head[b]}`)], rows, keyCol: 2 + [...ka][0]};
  }
  // dup
  const rows = [...r.dupA.map(([, a])=>[{v: A}, {v: keyShow(TA, a[0], K, 0), c: "k"}, {v: a.length + "번"}, {v: a.map(i=>TA.no[i]).join(", ")}]),
                ...r.dupB.map(([, b])=>[{v: B}, {v: keyShow(TB, b[0], K, 1), c: "k"}, {v: b.length + "번"}, {v: b.map(i=>TB.no[i]).join(", ")}])];
  return {head: ["명단", "기준값", "나온 수", "원래 줄"], rows, keyCol: 1};
}
function view(r, t, lim){
  const sh = sheetOf(r, t), L = LAB();
  if(!sh.rows.length) return `<p class="lcempty">${t==="a" ? `${esc(nm("A"))}에만 있는 값이 없습니다. ${esc(nm("A"))}의 모든 값이 ${esc(nm("B"))}에도 있습니다.` : t==="b" ? `${esc(nm("B"))}에만 있는 값이 없습니다. ${esc(nm("B"))}의 모든 값이 ${esc(nm("A"))}에도 있습니다.` : t==="chg" ? "기준값이 같은 줄의 비교한 열 값이 모두 같습니다." : "겹치는 값이 없습니다."}</p>`;
  const td = x=>x.c==="chg" ? `<td class="lcchg"><del>${cell(x.v)||"(빈칸)"}</del> <span aria-hidden="true">→</span><span class="sr">에서</span> <ins>${cell(x.nv)||"(빈칸)"}</ins></td>`
    : `<td${x.c==="k" ? ' class="lck"' : x.c==="km" ? ' class="lck lckm" title="비슷한 값으로 맞춤"' : x.c==="old" ? ' class="lcold"' : x.c==="new" ? ' class="lcnew"' : ""}>${cell(x.v)}</td>`;
  const more = sh.rows.length>lim ? `<button type="button" class="ghost" id="lcMore">${nf(Math.min(PAGE, sh.rows.length-lim))}줄 더 보기 <small>(${nf(lim)} / ${nf(sh.rows.length)})</small></button>` : "";
  return `<div class="lctbl" tabindex="0" role="region" aria-label="${esc(L[t])} 표"><table><caption class="sr">${esc(L[t])} ${nf(sh.rows.length)}줄</caption><thead><tr>${sh.head.map(h=>`<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>`
    + sh.rows.slice(0, lim).map(row=>`<tr>${row.map(td).join("")}</tr>`).join("") + `</tbody></table></div>` + more;
}

// ---------- 다시 계산 ----------
let tm = 0;
function run(soon){
  clearTimeout(tm);
  tm = setTimeout(()=>{
    try{ R = compare(); }catch(e){ console.error(e); R = null; $("lcStatus").textContent = "비교하지 못했습니다. 넣은 내용을 확인해 주세요."; }
    ["A", "B"].forEach(srcInfo); optsUI(R); results();
  }, soon ? 0 : 280);
}

// ---------- 넣기 ----------
async function loadFile(k, f, sheet){
  const s = S[k]; s.err = ""; $("lcStatus").textContent = "파일을 읽고 있습니다…"; busy++;
  try{
    const X = await XL(); const got = await X.readAny(f);
    const sheets = got.sheets.map(x=>({name: x.name, rows: fillMerges(x.rows.map(r=>Array.from(r||[], v=>v??"")), x.merges)})).filter(x=>x.rows.some(r=>r && !r.every(blank)));
    if(!sheets.length) throw new Error("내용이 있는 시트가 없습니다.");
    s.src = {kind: got.kind, file: f.name, sheets}; s.text = ""; $("lcText"+k).value = "";
    s.sheet = Math.min(sheet||0, sheets.length-1); s.head = "auto"; keysUser = false; colsUser = false; manual = [];
    if(!s.touched) setName(k, sheets.length>1 && sheet ? sheets[s.sheet].name : f.name.replace(/\.[^.]+$/, ""));
    return sheets;
  }catch(e){ s.src = null; s.err = `${f.name}: ${e.message || "읽지 못했습니다."}`; return null; }
  finally{ busy--; }
}
function setName(k, v){ v = String(v).replace(/\s+/g, " ").trim().slice(0, 20) || k+" 명단"; S[k].name = v; $("lcName"+k).value = v; }
async function takeFiles(k, fl){
  const fs = Array.from(fl||[]); if(!fs.length) return;
  if(fs.length>1){ await loadFile("A", fs[0]); await loadFile("B", fs[1]); if(fs.length>2) toast("앞의 두 파일만 넣었습니다"); run(true); return; }
  const sheets = await loadFile(k, fs[0]);
  // 시트가 두 장 이상인 파일 하나를 넣었고 다른 칸이 비어 있으면, 두 번째 시트를 다른 칸에 넣는다(엑셀 두 시트 비교)
  const o = k==="A" ? "B" : "A";
  if(sheets && sheets.length>1 && !S[o].src && !S[o].text.trim()){
    S[o].src = {kind: S[k].src.kind, file: fs[0].name, sheets}; S[o].sheet = k==="A" ? 1 : 0; S[o].head = "auto"; S[o].err = "";
    if(k==="B") S.B.sheet = 1;
    if(!S.A.touched) setName("A", sheets[S.A.sheet].name); if(!S.B.touched) setName("B", sheets[S.B.sheet].name);
    toast(`시트가 ${sheets.length}장이라 '${sheets[S.A.sheet].name}'·'${sheets[S.B.sheet].name}' 시트를 비교합니다`);
  }
  run(true);
}
["A", "B"].forEach(k=>{
  const drop = $("lcDrop"+k), inp = $("lcFile"+k), sideEl = $("lcSide"+k);
  inp.addEventListener("change", ()=>{ takeFiles(k, inp.files); inp.value = ""; });
  drop.addEventListener("keydown", e=>{ if(e.key==="Enter" || e.key===" "){ e.preventDefault(); inp.click(); } });
  sideEl.addEventListener("dragover", e=>{ if([...(e.dataTransfer.types||[])].includes("Files")){ e.preventDefault(); sideEl.classList.add("on"); } });
  sideEl.addEventListener("dragleave", e=>{ if(!sideEl.contains(e.relatedTarget)) sideEl.classList.remove("on"); });
  sideEl.addEventListener("drop", e=>{ if(!e.dataTransfer.files.length) return; e.preventDefault(); sideEl.classList.remove("on"); takeFiles(k, e.dataTransfer.files); });
  $("lcText"+k).addEventListener("input", e=>{ const s = S[k], v = e.target.value; s.text = v; s.err = "";
    const rows = parseText(v); s.src = rows.length ? {kind: "text", file: "", sheets: [{name: "붙여 넣은 글", rows}]} : null; s.sheet = 0;
    manual = []; run(); });
  $("lcName"+k).addEventListener("input", e=>{ S[k].name = e.target.value.slice(0, 20); S[k].touched = true; clearTimeout(tm); tm = setTimeout(()=>{ optsUI(R); results(); }, 250); });
  $("lcSheet"+k).addEventListener("change", e=>{ S[k].sheet = +e.target.value; S[k].head = "auto"; keysUser = false; colsUser = false; manual = [];
    if(!S[k].touched && S.A.src && S.B.src && S.A.src.file===S.B.src.file) setName(k, S[k].src.sheets[S[k].sheet].name); run(true); });
  $("lcHead"+k).addEventListener("change", e=>{ S[k].head = e.target.value; keysUser = false; colsUser = false; manual = []; run(true); });
  $("lcOther"+k).addEventListener("click", ()=>inp.click());
  $("lcDel"+k).addEventListener("click", ()=>{ const s = S[k]; s.src = null; s.text = ""; s.err = ""; s.sheet = 0; s.head = "auto"; if(!s.touched) setName(k, k+" 명단");
    $("lcText"+k).value = ""; keysUser = false; colsUser = false; manual = []; run(true); });
});
["lcOSp", "lcODg", "lcOCs", "lcOPr"].forEach(id=>$(id).addEventListener("change", ()=>run(true)));
// 기준 열 · 비교할 열
$("lcKeys").addEventListener("change", e=>{ const t = e.target.closest("select[data-kk]"); if(!t || !R) return;
  keys = R.K.map(x=>x.slice()); keys[+t.dataset.kk][+t.dataset.ks] = +t.value; keysUser = true; colsUser = false; manual = []; run(true); });
$("lcKeys").addEventListener("click", e=>{ const b = e.target.closest("[data-krm]"); if(!b || !R) return;
  keys = R.K.filter((_, i)=>i!==+b.dataset.krm).map(x=>x.slice()); keysUser = true; colsUser = false; run(true); });
$("lcAddKey").addEventListener("click", ()=>{ if(!R) return;
  const ka = new Set(R.K.map(x=>x[0])), kb = new Set(R.K.map(x=>x[1]));
  // 두 번째 기준: 비교할 열 짝 가운데 연락처 · 생년월일 · 이메일 먼저, 없으면 첫 짝
  const pick = R.C.find(([a])=>{ const g = grpOf(R.TA.head[a]); return g && ["phone", "birth", "email", "id"].includes(g.g); }) || R.C[0]
    || [R.TA.head.findIndex((_, i)=>!ka.has(i)), R.TB.head.findIndex((_, i)=>!kb.has(i))];
  if(pick[0]<0 || pick[1]<0) return;
  keys = [...R.K.map(x=>x.slice()), pick.slice()]; keysUser = true; colsUser = false; run(true);
  toast("기준 열을 더했습니다. 두 열 값이 모두 같아야 같은 줄로 봅니다"); });
$("lcCols").addEventListener("change", e=>{ const t = e.target.closest("select[data-col]"); if(!t) return;
  const a = +t.dataset.col, b = +t.value; cols = cols.filter(x=>x[0]!==a && x[1]!==b); if(b>=0) cols.push([a, b]); cols.sort((x, y)=>x[0]-y[0]); colsUser = true; run(true); });
// 결과
$("lcSum").addEventListener("click", e=>{ const b = e.target.closest("[data-tab]"); if(!b) return; tab = b.dataset.tab; shown = PAGE; results();
  const f = $("lcSum").querySelector(`[data-tab="${tab}"]`); if(f) f.focus(); });
$("lcOut").addEventListener("click", e=>{ if(e.target.closest("#lcMore")){ shown += PAGE; results(); } });
$("lcSim").addEventListener("click", e=>{
  if(!R) return;
  const a = e.target.closest("[data-acc]"), u = e.target.closest("[data-unacc]"), all = e.target.closest("#lcAccAll");
  const add = x=>manual.push({ai: x.a.a[0], bi: x.b.b[0]});
  if(a){ add(R.sim.list[+a.dataset.acc]); run(true); toast("같음으로 묶었습니다"); }
  else if(all){ R.sim.list.slice(0, 30).forEach(add); run(true); toast("모두 같음으로 묶었습니다"); }
  else if(u){ const p = R.man[+u.dataset.unacc]; manual = manual.filter(x=>!(x.ai===p.ai && x.bi===p.bi)); run(true); }
});

// ---------- 복사 ----------
const tsvCell = v=>{ const s = String(v ?? ""); return /[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function copyText(txt, msg){
  const done = ()=>toast(msg);
  const fb = ()=>{ const ta = document.createElement("textarea"); ta.value = txt; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
    try{ document.execCommand("copy"); done(); }catch(_){ toast("복사하지 못했습니다. 엑셀 파일로 받아 주세요."); } ta.remove(); };
  if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fb); else fb();
}
$("lcCopy").addEventListener("click", ()=>{ if(!R) return; const sh = sheetOf(R, tab);
  if(!sh.rows.length) return toast("복사할 줄이 없습니다");
  const txt = [sh.head, ...sh.rows.map(row=>row.map(x=>x.c==="chg" ? `${show(x.v)} → ${show(x.nv)}` : show(x.v)))].map(r=>r.map(tsvCell).join("\t")).join("\n");
  copyText(txt, `${nf(sh.rows.length)}줄을 복사했습니다. 엑셀에 그대로 붙여 넣으세요`); });
$("lcKeysCopy").addEventListener("click", ()=>{ if(!R) return; const sh = sheetOf(R, tab);
  const xs = [...new Set(sh.rows.map(row=>show(row[sh.keyCol].v)).filter(Boolean))];
  if(!xs.length) return toast("복사할 값이 없습니다");
  copyText(xs.join("\n"), `기준값 ${nf(xs.length)}개를 한 줄에 하나씩 복사했습니다`); });

// ---------- 엑셀로 받기(색 칸 · 첫 줄 고정 · 거르기 단추) ----------
const xesc = s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "").replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const wide = s=>{ let n=0; for(const ch of s) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1; return n; };
const STY = ["", "h", "t", "g", "r", "y", "x"], FONT = [0, 1, 2, 0, 0, 0, 0], FILL = [0, 2, 0, 3, 4, 5, 6];
function sheetXml(sh){   // sh: {rows: [[v]], st: [[스타일 글자]] | 줄마다 한 글자, head, widths}
  const rows = sh.rows, w = Math.max(1, ...rows.map(r=>r.length)), widths = sh.widths || Array(w).fill(8);
  if(!sh.widths) rows.slice(0, 2000).forEach(r=>r.forEach((v, c)=>{ widths[c] = Math.max(widths[c], Math.min(48, wide(show(v).split("\n")[0]) + 2)); }));
  const sOf = (r, c)=>{ const x = sh.st && sh.st[r]; return typeof x==="string" ? x : x ? x[c] || "" : ""; };
  const one = (v, r, c)=>{
    const ref = colL(c) + (r+1), si = STY.indexOf(sOf(r, c)), fmt = isDate(v) ? (v.k==="t" ? 3 : v.k==="dt" ? 2 : 1) : 0, s = fmt*7 + Math.max(0, si);
    const sa = s ? ` s="${s}"` : "";
    if(v==null || v===""){ return s ? `<c r="${ref}"${sa}/>` : ""; }
    if(isDate(v)) return `<c r="${ref}"${sa}><v>${v.d}</v></c>`;
    if(typeof v==="number" && isFinite(v)) return `<c r="${ref}"${sa}><v>${v}</v></c>`;
    if(typeof v==="boolean") return `<c r="${ref}" t="b"${sa}><v>${v?1:0}</v></c>`;
    const t = String(v);
    return `<c r="${ref}" t="inlineStr"${sa}><is><t${/^\s|\s$|\n/.test(t)?' xml:space="preserve"':""}>${xesc(t)}</t></is></c>`;
  };
  const sd = rows.map((r, i)=>{ const cs = r.map((v, c)=>one(v, i, c)).join(""); return cs ? `<row r="${i+1}">${cs}</row>` : ""; }).join("");
  const pane = sh.head && rows.length>1 ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const cl = `<cols>${widths.map((x, i)=>`<col min="${i+1}" max="${i+1}" width="${x}" customWidth="1"/>`).join("")}</cols>`;
  const af = sh.head && rows.length>1 ? `<autoFilter ref="A1:${colL(w-1)}${rows.length}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${pane}<sheetFormatPr defaultRowHeight="16.5"/>${cl}<sheetData>${sd}</sheetData>${af}</worksheet>`;
}
async function writeBook(sheets){
  const JSZip = await zipLib(), z = new JSZip(), n = sheets.length;
  z.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  z.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i)=>`<sheet name="${xesc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets>${sheets.some(s=>s.head && s.rows.length>1) ? `<definedNames>${sheets.map((s, i)=>s.head && s.rows.length>1 ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xesc(s.name.replace(/'/g, "''"))}'!$A$1:$${colL(Math.max(1, ...s.rows.map(r=>r.length))-1)}$${s.rows.length}</definedName>` : "").join("")}</definedNames>` : ""}</workbook>`);
  z.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}<Relationship Id="rId${n+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  const fills = ["none", "gray125", "FFF2F2F2", "FFE2F0D9", "FFFCE4D6", "FFFFF2CC", "FFEDEDED"].map(c=>c.length<8 ? `<fill><patternFill patternType="${c}"/></fill>` : `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join("");
  const xfs = [0, 164, 165, 166].flatMap(f=>STY.map((_, i)=>`<xf numFmtId="${f}" fontId="${FONT[i]}" fillId="${FILL[i]}" borderId="0" xfId="0"${f?' applyNumberFormat="1"':""}${FONT[i]?' applyFont="1"':""}${FILL[i]?' applyFill="1"':""}/>`)).join("");
  z.file("xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd hh:mm"/><numFmt numFmtId="166" formatCode="hh:mm"/></numFmts><fonts count="3"><font><sz val="11"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><b/><sz val="14"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font></fonts><fills count="7">${fills}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${4*STY.length}">${xfs}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  sheets.forEach((s, i)=>z.file(`xl/worksheets/sheet${i+1}.xml`, sheetXml(s)));
  return z.generateAsync({type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", compression: "DEFLATE"});
}
// 시트 이름: 31자 안 · 쓸 수 없는 글자 빼기 · 겹치지 않게
function sheetNames(xs){
  const used = new Set();
  return xs.map(x=>{ let b = String(x).replace(/[\\\/?*\[\]:]/g, " ").replace(/^'+|'+$/g, "").replace(/\s+/g, " ").trim().slice(0, 31) || "시트", s = b, i = 2;
    while(used.has(s.toLowerCase())){ const t = ` (${i++})`; s = b.slice(0, 31-t.length) + t; } used.add(s.toLowerCase()); return s; });
}
const fileSafe = s=>String(s).replace(/[\\\/:*?"<>|]+/g, " ").replace(/\s+/g, "").slice(0, 30);
function stamp(){ const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function book(r){
  const A = nm("A"), B = nm("B"), {TA, TB, K, C} = r, n = counts(r), o = r.o;
  const desc = (k, T)=>{ const s = S[k]; return s.src.kind==="text" ? `붙여 넣은 목록 · ${nf(T.rows.length)}줄` : `${s.src.file}${s.src.sheets.length>1 ? ` · 시트 '${s.src.sheets[s.sheet].name}'` : ""} · ${nf(T.rows.length)}줄`; };
  const how = [o.sp && "띄어쓰기 무시", o.dg && "번호는 숫자만 비교", o.cs && "대소문자 무시", o.pr && "괄호 속 글자 무시"].filter(Boolean).join(" · ") || "글자 그대로";
  const sum = [["두 명단 비교 결과"], ["SHIFT AI 무료 도구 · shiftaimagazine.com/tools/excel-compare/"], [],
    ["A", A, desc("A", TA)], ["B", B, desc("B", TB)],
    ["기준 열", K.map(([a, b])=>TA.head[a]===TB.head[b] ? TA.head[a] : `${TA.head[a]} = ${TB.head[b]}`).join(" + ")],
    ["값을 비교한 열", C.length ? C.map(([a, b])=>TA.head[a]===TB.head[b] ? TA.head[a] : `${TA.head[a]} = ${TB.head[b]}`).join(", ") : "없음"],
    ["맞추는 방법", how], ["비교한 때", stamp()], [],
    ["구분", "수", "설명"],
    ["둘 다 있음", n.both, n.chg ? `값이 다른 ${n.chg}개 포함` : "기준값이 같은 줄"],
    [A+"에만", n.a, B+"에 없는 값"], [B+"에만", n.b, A+"에 없는 값"],
    ...(C.length ? [["값이 다름", n.chg, "기준값은 같고 비교한 열 값이 다름"]] : []),
    ...(r.sim.list.length || r.man.length ? [["비슷한 값", r.sim.list.length, r.man.length ? `같음으로 묶은 ${r.man.length}쌍은 '둘 다 있음'에 넣음` : "한 글자 다름 · 이름이 들어 있음"]] : []),
    ...(r.dupA.length ? [[A+" 안 겹침", r.dupA.length, "같은 기준값이 두 번 이상"]] : []), ...(r.dupB.length ? [[B+" 안 겹침", r.dupB.length, "같은 기준값이 두 번 이상"]] : []),
    ...(r.GA.skip.blank + r.GB.skip.blank ? [["기준값이 빈 줄", r.GA.skip.blank + r.GB.skip.blank, "비교하지 않음"]] : [])];
  const sumSt = sum.map((row, i)=>i===0 ? "t" : i===10 ? "h" : row[0]===A+"에만" || row[0]===B+"에만" ? ["r", "r", ""] : row[0]==="값이 다름" ? ["y", "y", ""] : row[0]==="둘 다 있음" ? ["g", "g", ""] : "");
  const plain = sh=>({rows: [sh.head, ...sh.rows.map(row=>row.map(x=>x.c==="chg" ? `${show(x.v)} → ${show(x.nv)}` : x.v))],
    st: [ "h", ...sh.rows.map(row=>row.map(x=>x.c==="chg" ? "y" : ""))], head: true});
  const out = [{name: "요약", rows: sum, st: sumSt, widths: [18, 26, 52]}];
  out.push({name: A+"에만", ...plain(sheetOf(r, "a"))}, {name: B+"에만", ...plain(sheetOf(r, "b"))});
  if(C.length) out.push({name: "값이 다름", ...plain(sheetOf(r, "chg"))});
  out.push({name: "둘 다", ...plain(sheetOf(r, "both"))});
  if(r.sim.list.length || r.man.length){
    const rows = [[A+" 값", B+" 값", "비슷한 까닭", "같음으로 묶음", A+" 줄", B+" 줄"],
      ...r.man.map(p=>[keyShow(TA, p.ai, K, 0), keyShow(TB, p.bi, K, 1), "", "예", TA.no[p.ai], TB.no[p.bi]]),
      ...r.sim.list.map(x=>[keyShow(TA, x.a.a[0], K, 0), keyShow(TB, x.b.b[0], K, 1), x.why, "아니오", TA.no[x.a.a[0]], TB.no[x.b.b[0]]])];
    out.push({name: "비슷한 값", rows, st: ["h", ...rows.slice(1).map(x=>x[3]==="예" ? "g" : "")], head: true});
  }
  if(r.dupA.length || r.dupB.length) out.push({name: "겹침", ...plain(sheetOf(r, "dup"))});
  // 원래 표에 '비교 결과' 열을 붙인 시트(색으로 표시) — 엑셀의 거르기 단추로 골라 보기
  const whole = (k, T, G, side)=>{
    const other = k==="A" ? B : A, res = new Map();
    for(const g of r.both) for(const i of (side ? g.b : g.a)) res.set(i, {t: g.chg.length ? "값이 다름" : "둘 다 있음", s: g.chg.length ? "y" : "g", g});
    for(const g of (side ? r.onlyB : r.onlyA)) for(const i of (side ? g.b : g.a)) res.set(i, {t: other+"에 없음", s: "r"});
    const cnt = new Map(); for(const [, xs] of G.m) if(xs.length>1) for(const i of xs) cnt.set(i, xs.length);
    const rows = [["비교 결과", ...T.head, "다른 값"]], st = ["h"];
    T.rows.forEach((row, i)=>{
      const x = res.get(i); let t, s = "x", note = "";
      const chgCols = new Map();
      if(T.total[i]) t = "합계 줄(비교 안 함)";
      else if(!x) t = "기준값 없음(비교 안 함)";
      else { t = x.t; s = x.s;
        if(x.g){ if(x.g.man) t += " · 비슷한 값으로 맞춤";
          if(x.g.chg.length){ const ra = TA.rows[x.g.a[0]], rb = TB.rows[x.g.b[0]];
            note = x.g.chg.map(([ca, cb])=>`${side ? TB.head[cb] : TA.head[ca]}: ${show(side ? rb[cb] : ra[ca]) || "(빈칸)"} → ${show(side ? ra[ca] : rb[cb]) || "(빈칸)"}`).join(" / ");
            x.g.chg.forEach(([ca, cb])=>chgCols.set(side ? cb : ca, 1)); } }
        if(cnt.has(i)) t += ` · 이 명단에 ${cnt.get(i)}번`; }
      rows.push([t, ...row, note]); st.push([s, ...row.map((_, c)=>chgCols.has(c) ? "y" : ""), note ? "y" : ""]);
    });
    return {name: (k==="A" ? A : B) + " 전체", rows, st, head: true};
  };
  out.push(whole("A", TA, r.GA, 0), whole("B", TB, r.GB, 1));
  sheetNames(out.map(s=>s.name)).forEach((x, i)=>out[i].name = x);
  return out;
}
function saveFile(blob, name){ const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 4000); }
$("lcGo").addEventListener("click", async ()=>{
  if(!R) return; const b = $("lcGo"), t = b.textContent; b.disabled = true; b.textContent = "만드는 중…";
  try{ const blob = await writeBook(book(R)); if(await saveFile(blob, `비교결과_${fileSafe(nm("A"))}-${fileSafe(nm("B"))}.xlsx`) !== false) toast("엑셀 파일을 받았습니다"); }
  catch(e){ console.error(e); toast("엑셀 파일을 만들지 못했습니다. 새로 고침한 뒤 다시 해 주세요."); }
  finally{ b.disabled = false; b.textContent = t; }
});

// ---------- 서로 바꾸기 · 지우기 · 예시 ----------
$("lcSwap").addEventListener("click", ()=>{
  [S.A, S.B] = [S.B, S.A]; S.A.k = "A"; S.B.k = "B";
  ["A", "B"].forEach(k=>{ $("lcName"+k).value = S[k].name; $("lcText"+k).value = S[k].src && S[k].src.kind==="text" ? S[k].text : ""; });
  if(keys) keys = keys.map(([a, b])=>[b, a]); if(cols) cols = cols.map(([a, b])=>[b, a]);
  manual = manual.map(p=>({ai: p.bi, bi: p.ai})); run(true);
});
$("lcClear").addEventListener("click", ()=>{ S = {A: side("A"), B: side("B")}; keys = cols = null; keysUser = colsUser = false; manual = []; tab = "";
  ["A", "B"].forEach(k=>{ $("lcName"+k).value = k+" 명단"; $("lcText"+k).value = ""; }); run(true); });
// 예시 명단은 SHIFT가 지어낸 가상 명단(번호도 010-0000-…)
const SAMPLES = {
  pay: {A: ["송년회 신청", [["이름", "연락처", "소속", "회비"],
      ["김민수", "010-0000-1101", "영업팀", 30000], ["이서연", "010-0000-1102", "마케팅팀", 30000], ["박지훈", "010-0000-1103", "개발팀", 30000],
      ["최유진", "010-0000-1104", "인사팀", 30000], ["정하늘", "010-0000-1105", "영업팀", 30000], ["강도윤", "010-0000-1106", "개발팀", 30000],
      ["조은비", "010-0000-1107", "재무팀", 30000], ["윤서준", "010-0000-1108", "마케팅팀", 30000], ["장예린", "010-0000-1109", "디자인팀", 30000],
      ["임태호", "010-0000-1110", "영업팀", 30000], ["한지민", "010-0000-1111", "인사팀", 30000], ["오세훈", "010-0000-1112", "개발팀", 30000],
      ["서다은", "010-0000-1113", "재무팀", 30000], ["신동현", "010-0000-1114", "디자인팀", 30000], ["권나래", "010-0000-1115", "마케팅팀", 30000],
      ["이서연", "010-0000-1102", "마케팅팀", 30000]]],
    B: ["회비 입금", [["입금일", "입금자명", "입금액"],
      ["2026-12-01", "김민수", 30000], ["2026-12-01", "이서연", 30000], ["2026-12-02", "박지운", 30000], ["2026-12-02", "최 유진", 30000],
      ["2026-12-02", "정하늘", 20000], ["2026-12-03", "강도윤", 30000], ["2026-12-03", "조은비(송년회)", 30000], ["2026-12-04", "윤서준", 30000],
      ["2026-12-04", "임태호", 30000], ["2026-12-05", "한지민", 30000], ["2026-12-05", "오세훈", 30000], ["2026-12-06", "신동현", 30000],
      ["2026-12-06", "권나래회비", 30000], ["2026-12-07", "문성호", 30000]]]},
  month: {A: ["11월 회원", [["회원번호", "이름", "연락처", "등급"],
      ["M001", "김민수", "010-0000-2101", "일반"], ["M002", "이서연", "010-0000-2102", "VIP"], ["M003", "박지훈", "010-0000-2103", "일반"],
      ["M004", "최유진", "010-0000-2104", "일반"], ["M005", "정하늘", "010-0000-2105", "VIP"], ["M006", "강도윤", "010-0000-2106", "일반"],
      ["M007", "조은비", "010-0000-2107", "일반"], ["M008", "윤서준", "010-0000-2108", "일반"], ["M009", "장예린", "010-0000-2109", "VIP"],
      ["M010", "임태호", "010-0000-2110", "일반"]]],
    B: ["12월 회원", [["회원번호", "이름", "연락처", "등급"],
      ["M001", "김민수", "01000002101", "일반"], ["M002", "이서연", "010-0000-2102", "VIP"], ["M003", "박지훈", "010-0000-2103", "VIP"],
      ["M004", "최유진", "010-0000-2104", "일반"], ["M005", "정하늘", "010-0000-2105", "VIP"], ["M006", "강도윤", "010-0000-3106", "일반"],
      ["M008", "윤서준", "010-0000-2108", "일반"], ["M009", "장예린", "010 0000 2109", "VIP"], ["M010", "임태호", "010-0000-2110", "일반"],
      ["M011", "한지민", "010-0000-2111", "일반"], ["M012", "오세훈", "010-0000-2112", "일반"]]]},
};
document.querySelectorAll("[data-lcsample]").forEach(b=>b.addEventListener("click", ()=>{
  const x = SAMPLES[b.dataset.lcsample]; manual = []; keys = cols = null; keysUser = colsUser = false; tab = "";
  ["A", "B"].forEach(k=>{ const [name, rows] = x[k], s = S[k];
    s.src = {kind: "xlsx", file: name + ".xlsx", sheets: [{name: "Sheet1", rows: rows.map(r=>r.map(v=>/^\d{4}-\d{2}-\d{2}$/.test(v) ? {d: (Date.parse(v+"T00:00:00Z") - Date.UTC(1899, 11, 30))/86400000, k: "d"} : v))}]};
    s.text = ""; s.sheet = 0; s.head = "auto"; s.err = ""; s.touched = false; setName(k, name); $("lcText"+k).value = ""; });
  run(true); toast("예시 명단을 넣었습니다(SHIFT가 지어낸 가상 명단)");
}));
run(true);
})();
