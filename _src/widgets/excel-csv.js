// SHIFT AI 무료 도구 — 엑셀 CSV 변환(XLSX ↔ CSV ↔ JSON).
// .xlsx 는 /lib/jszip/(MIT)로 압축을 풀어 XML 을 직접 읽고 직접 쓴다(엑셀 합치기 도구와 같은 읽기·쓰기). CSV 는 UTF-8·EUC-KR 을 알아서 읽고,
// 엑셀용 UTF-8(BOM)·UTF-8·EUC-KR(CP949)로 쓴다. JSON 은 [{…}] 목록·[[…]] 표·{"data":[…]} 꼴을 읽고, 안에 든 객체는 'a.b' 열로 편다.
// 파일은 이 브라우저 안에서만 처리하고 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
const ZIP = "/lib/jszip/jszip.min.js", MAXF = 20, MAXROWS = 1048576;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const zipLib = ()=>script(ZIP, ()=>!!window.JSZip).then(()=>window.JSZip);
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const val = n=>document.querySelector(`input[name=${n}]:checked`).value;

// 칸 값: 문자열 | 숫자 | true/false | {d: 엑셀 날짜 일련번호, k: "d"|"dt"|"t"}
const isDate = v=>v && typeof v==="object" && "d" in v;
const blank = v=>v==null || v==="" ;
function show(v){
  if(blank(v)) return "";
  if(isDate(v)){ const ms = Math.round((v.d - 25569) * 86400000), d = new Date(ms), p = n=>String(n).padStart(2,"0");
    const ymd = `${d.getUTCFullYear()}-${p(d.getUTCMonth()+1)}-${p(d.getUTCDate())}`, hm = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
    return v.k==="t" ? hm : v.k==="dt" ? `${ymd} ${hm}` : ymd; }
  if(typeof v==="boolean") return v ? "TRUE" : "FALSE";
  if(typeof v==="number") return String(+v.toPrecision(15));
  return String(v);
}
// ---------- 읽기: CSV ----------
function decode(buf){
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength)), u16 = b[0]===0xFF && b[1]===0xFE ? "utf-16le" : b[0]===0xFE && b[1]===0xFF ? "utf-16be" : "";
  if(u16) return new TextDecoder(u16).decode(buf);   // 엑셀 '유니코드 텍스트'·메모장 'UTF-16' 저장본(12/29)
  try{ return new TextDecoder("utf-8", {fatal:true}).decode(buf); }catch(e){ return new TextDecoder("euc-kr").decode(buf); }
}
function parseDelim(s, tsv){
  s = s.replace(/^﻿/,"").replace(/\r\n?/g,"\n");
  const first = s.split("\n").slice(0,5).join("\n"), cnt = ch=>first.split(ch).length - 1;
  const d = tsv || cnt("\t")>cnt(",") ? "\t" : (cnt(";") > cnt(",") ? ";" : ",");
  const rows = []; let row = [], cell = "", q = false, quoted = false;
  const put = ()=>{ row.push(quoted ? cell : num(cell)); cell = ""; quoted = false; };
  for(let i=0;i<s.length;i++){
    const c = s[i];
    if(q){ if(c==='"'){ if(s[i+1]==='"'){ cell+='"'; i++; } else q = false; } else cell += c; continue; }
    if(c==='"' && cell===""){ q = true; quoted = true; continue; }
    if(c===d){ put(); continue; }
    if(c==="\n"){ put(); rows.push(row); row=[]; continue; }
    cell += c;
  }
  if(cell!=="" || row.length){ put(); rows.push(row); }
  return rows;
}
// CSV 숫자: 앞자리 0(우편번호·전화번호)이나 쉼표가 든 값은 글자로 둔다(엑셀에서 0이 사라지지 않게)
const num = s=>{
  if(/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(s)) return +s;
  const m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\.?$/);   // 2026-11-03 같은 날짜는 엑셀 날짜로
  if(m && +m[2]>=1 && +m[2]<=12 && +m[3]>=1 && +m[3]<=31) return {d: (Date.UTC(+m[1], +m[2]-1, +m[3]) - Date.UTC(1899,11,30)) / 86400000, k:"d"};
  return s;
};

// ---------- 쓰기: .xlsx ----------
const xesc = s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g,"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const colL = n=>{ let s = ""; n++; while(n){ const m = (n-1)%26; s = String.fromCharCode(65+m) + s; n = Math.floor((n-1)/26); } return s; };
const wide = s=>{ let n=0; for(const ch of s) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1; return n; };
function sheetXml(rows, head){
  const w = Math.max(0, ...rows.map(r=>r.length)), widths = Array(w).fill(8);
  rows.slice(0,2000).forEach(r=>r.forEach((v,c)=>{ widths[c] = Math.max(widths[c], Math.min(50, wide(show(v).split("\n")[0]) + 2)); }));
  const cell = (v, r, c, hd)=>{
    if(blank(v)) return "";
    const ref = colL(c) + (r+1);
    if(isDate(v)) return `<c r="${ref}" s="${v.k==="t"?4:v.k==="dt"?3:2}"><v>${v.d}</v></c>`;
    if(typeof v==="number" && isFinite(v)) return `<c r="${ref}"${hd?' s="1"':""}><v>${v}</v></c>`;
    if(typeof v==="boolean") return `<c r="${ref}" t="b"><v>${v?1:0}</v></c>`;
    const s = String(v); if(!s) return "";
    return `<c r="${ref}" t="inlineStr"${hd?' s="1"':""}><is><t${/^\s|\s$|\n/.test(s)?' xml:space="preserve"':""}>${xesc(s)}</t></is></c>`;
  };
  const sd = rows.map((r,i)=>{ const cs = r.map((v,c)=>cell(v,i,c,head && i===0)).join(""); return cs ? `<row r="${i+1}">${cs}</row>` : ""; }).join("");
  const pane = head && rows.length>1 ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const cols = w ? `<cols>${widths.map((x,i)=>`<col min="${i+1}" max="${i+1}" width="${x}" customWidth="1"/>`).join("")}</cols>` : "";
  const af = head && w && rows.length>1 ? `<autoFilter ref="A1:${colL(w-1)}${rows.length}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${pane}<sheetFormatPr defaultRowHeight="16.5"/>${cols}<sheetData>${sd}</sheetData>${af}</worksheet>`;
}
async function writeXlsx(sheets){   // sheets: [{name, rows, head}]
  const JSZip = await zipLib(), z = new JSZip();
  z.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  z.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${xesc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`);
  z.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  z.file("xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd hh:mm"/><numFmt numFmtId="166" formatCode="hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  sheets.forEach((s,i)=>z.file(`xl/worksheets/sheet${i+1}.xml`, sheetXml(s.rows, s.head)));
  return z.generateAsync({type:"blob", mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", compression:"DEFLATE"});
}
const xml = s=>new DOMParser().parseFromString(s, "application/xml");
const kids = (el, name)=>Array.from(el.getElementsByTagNameNS("*", name));
const colN = s=>{ let n=0; for(const ch of s) n = n*26 + ch.charCodeAt(0)-64; return n-1; };
const DATE_ID = new Set([14,15,16,17,18,19,20,21,22,27,30,36,45,46,47,50,57]);
const trimRow = r=>{ let n = r.length; while(n && blank(r[n-1])) n--; return r.slice(0,n); };
const emptyRow = r=>r.every(blank);

// ---------- JSON 읽기 ----------
function fromJson(text){
  let d;
  try{ d = JSON.parse(text.replace(/^﻿/, "")); }
  catch(_){
    // 줄마다 JSON 하나(JSON Lines)
    const L = text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    try{ d = L.map(s=>JSON.parse(s)); }catch(__){ throw new Error("JSON 형식이 맞지 않습니다. 쉼표·따옴표가 빠진 곳이 없는지 확인하세요."); }
  }
  if(d && !Array.isArray(d) && typeof d==="object"){
    const arr = Object.values(d).find(v=>Array.isArray(v) && v.length && typeof v[0]==="object");
    d = arr || [d];
  }
  if(!Array.isArray(d)) d = [d];
  if(d.every(r=>Array.isArray(r))) return d.map(r=>r.map(cellOf));
  const cols = [], idx = new Map(), rows = [];
  const flat = (o, pre, out)=>{
    for(const [k, v] of Object.entries(o)){
      const key = pre ? pre + "." + k : k;
      if(v && typeof v==="object" && !Array.isArray(v) && Object.keys(v).length) flat(v, key, out);
      else out[key] = v;
    }
    return out;
  };
  for(const r of d){
    const o = r && typeof r==="object" && !Array.isArray(r) ? flat(r, "", {}) : {"값": r};
    for(const k of Object.keys(o)) if(!idx.has(k)){ idx.set(k, cols.length); cols.push(k); }
    rows.push(o);
  }
  return [cols, ...rows.map(o=>cols.map(c=>cellOf(o[c])))];
}
const cellOf = v=>v==null ? "" : typeof v==="object" ? JSON.stringify(v) : v;

// ---------- 파일 읽기 ----------
async function readXlsx(buf){
  const JSZip = await zipLib();
  const z = await JSZip.loadAsync(buf).catch(()=>{ throw new Error("파일을 열지 못했습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다."); });
  const get = p=>z.file(p) ? z.file(p).async("string") : Promise.resolve(null);
  const wbx = await get("xl/workbook.xml"); if(!wbx) throw new Error("엑셀 파일이 아닙니다.");
  const wb = xml(wbx), rels = xml(await get("xl/_rels/workbook.xml.rels") || "<r/>");
  const d1904 = kids(wb,"workbookPr").some(e=>/^(1|true)$/.test(e.getAttribute("date1904")||""));
  const relMap = {}; kids(rels,"Relationship").forEach(r=>relMap[r.getAttribute("Id")] = r.getAttribute("Target"));
  const ss = []; const sx = await get("xl/sharedStrings.xml");
  if(sx) kids(xml(sx),"si").forEach(si=>ss.push(kids(si,"t").filter(t=>t.parentNode.localName!=="rPh").map(t=>t.textContent).join("")));
  const fmt = []; const st = await get("xl/styles.xml");
  if(st){ const S = xml(st), custom = {};
    kids(S,"numFmt").forEach(f=>custom[f.getAttribute("numFmtId")] = f.getAttribute("formatCode")||"");
    const xfs = kids(S,"cellXfs")[0]; if(xfs) kids(xfs,"xf").forEach(x=>{ const id = +x.getAttribute("numFmtId"), code = (custom[id]||"").replace(/"[^"]*"|\[[^\]]*\]|\\./g,"");
      fmt.push(DATE_ID.has(id) ? ((id>=18&&id<=21)||id===45||id===46||id===47 ? "t" : id===22 ? "dt" : "d")
        : /[yd]/i.test(code) ? (/h/i.test(code) ? "dt" : "d") : /h|ss/i.test(code) ? "t" : ""); }); }
  const sheets = [];
  for(const s of kids(wb,"sheet")){
    if(/hidden/i.test(s.getAttribute("state")||"")) continue;
    const rid = s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
    let p = relMap[rid] || ""; p = p.startsWith("/") ? p.slice(1) : "xl/" + p.replace(/^\.\//,"");
    const sx2 = await get(p); if(!sx2) continue;
    const D = xml(sx2), rows = []; let nf = 0;
    kids(D,"row").forEach((r, ri)=>{
      const rn = (+r.getAttribute("r") || ri+1) - 1; if(rn>=MAXROWS) return;
      const row = rows[rn] = rows[rn] || [];
      kids(r,"c").forEach((c, ci)=>{
        const ref = c.getAttribute("r"), col = ref ? colN(ref.replace(/\d+/g,"")) : ci, t = c.getAttribute("t"), sIdx = +(c.getAttribute("s")||0);
        let v = kids(c,"v")[0]; const is = kids(c,"is")[0]; let x = "";
        if(v && v.textContent==="") v = null;
        if(!v && !is && kids(c,"f")[0]) nf++;   // 수식은 있는데 계산된 값이 저장 안 된 칸(엑셀 말고 다른 프로그램이 만든 파일)
        if(t==="s") x = v ? ss[+v.textContent] ?? "" : "";
        else if(t==="inlineStr") x = is ? kids(is,"t").map(y=>y.textContent).join("") : "";
        else if(t==="b") x = v ? v.textContent==="1" : "";
        else if(t==="str" || t==="e") x = v ? v.textContent : "";
        else if(v){ const n = +v.textContent, k = fmt[sIdx];
          x = isNaN(n) ? v.textContent : (k==="d"||k==="t"||k==="dt") ? {d: d1904 ? n + 1462 : n, k} : n; }
        row[col] = x;
      });
    });
    // merges: 합친 칸 범위(예: "A2:A5"). 두 명단 비교가 세로로 합친 칸을 채울 때 쓴다(다른 도구는 rows 만 씀)
    sheets.push({name: s.getAttribute("name") || `시트${sheets.length+1}`, nf, rows: Array.from(rows, r=>trimRow(Array.from(r||[], x=>x??""))), merges: kids(D,"mergeCell").map(m=>m.getAttribute("ref")).filter(Boolean)});
  }
  return sheets;
}
async function readAny(f){
  const buf = await f.arrayBuffer(), u = new Uint8Array(buf.slice(0,4)), ext = ((f.name.match(/\.([a-z0-9]+)$/i)||[])[1]||"").toLowerCase(), base = f.name.replace(/\.[^.]+$/,"") || "표";
  if(u[0]===0xD0 && u[1]===0xCF) throw new Error("옛 엑셀(.xls)이거나 암호가 걸린 파일입니다. 엑셀에서 .xlsx로 저장해 넣어 주세요.");
  if(u[0]===0x50 && u[1]===0x4B) return {kind:"xlsx", sheets: await readXlsx(buf)};
  const text = decode(buf);
  if(ext==="json" || ext==="jsonl" || !["csv","tsv"].includes(ext) && /^\s*[[{]/.test(text.slice(0, 200).replace(/^﻿/, ""))) return {kind:"json", sheets:[{name: base, rows: fromJson(text)}]};
  if(["csv","tsv","txt"].includes(ext) || !ext) return {kind:"csv", sheets:[{name: base, rows: parseDelim(text, ext==="tsv").map(trimRow)}]};
  if(ext==="xls") throw new Error("옛 엑셀(.xls)은 읽지 못합니다. 엑셀에서 .xlsx로 저장해 넣어 주세요.");
  if(/^xls[xm]$/.test(ext)) throw new Error("엑셀 파일을 열지 못했습니다. 손상됐거나 이름만 .xlsx인 파일입니다.");
  throw new Error(".xlsx·.csv·.tsv·.json 파일만 넣을 수 있습니다.");
}

// 다른 도구(엑셀 → PDF 등)도 이 읽기·쓰기를 같이 쓴다: /assets/excel-csv.js 를 불러 window.SHIFT_XL
window.SHIFT_XL = window.SHIFT_XL || {readAny, writeXlsx, show, isDate, blank};
if(!$("ecDrop")) return;

// ---------- 쓰기: CSV · JSON ----------
let CP = null;
function cpTable(){
  if(CP) return CP; CP = new Map(); const d = new TextDecoder("euc-kr"), b = new Uint8Array(2);
  for(let l=0x81;l<=0xFE;l++) for(let t=0x41;t<=0xFE;t++){ if((t>0x5A && t<0x61) || (t>0x7A && t<0x81)) continue; b[0] = l; b[1] = t;
    const s = d.decode(b); if(s.length===1 && s!=="�" && !CP.has(s)) CP.set(s, (l<<8)|t); }
  return CP; }
function toCP949(s){
  const m = cpTable(), out = new Uint8Array(s.length*2); let n = 0, miss = 0;
  for(const ch of s){ const c = ch.codePointAt(0);
    if(c < 0x80){ out[n++] = c; continue; }
    const v = m.get(ch); if(v===undefined){ out[n++] = 0x3F; miss++; } else { out[n++] = v>>8; out[n++] = v & 255; } }
  return {bytes:out.subarray(0, n), miss}; }
function csvBlob(rows){
  const sep = val("ecSep")==="tab" ? "\t" : ",";
  const q = v=>{ const s = show(v); return (s.includes(sep) || /["\n\r]|^\s|\s$/.test(s)) ? `"${s.replace(/"/g,'""')}"` : s; };
  const txt = rows.map(r=>r.map(q).join(sep)).join("\r\n") + "\r\n", enc = val("ecEnc");
  if(enc==="cp949"){ const {bytes, miss} = toCP949(txt); return {blob: new Blob([bytes], {type:"text/csv"}), miss}; }
  const b = new TextEncoder().encode(txt);
  return {blob: new Blob(enc==="bom" ? [new Uint8Array([0xEF,0xBB,0xBF]), b] : [b], {type:"text/csv"}), miss:0};
}
const jv = v=>isDate(v) ? show(v) : v;
function jsonBlob(rows){
  let data;
  if(val("ecJson")==="obj" && rows.length){
    const H = rows[0].map((h,i)=>show(h).trim() || `열${i+1}`), seen = {};
    const keys = H.map(h=>{ if(seen[h]){ seen[h]++; return `${h} (${seen[h]})`; } seen[h] = 1; return h; });
    data = rows.slice(1).filter(r=>!emptyRow(r)).map(r=>{ const o = {}; keys.forEach((k,i)=>{ o[k] = blank(r[i]) ? null : jv(r[i]); }); return o; });
  } else data = rows.map(r=>r.map(x=>blank(x) ? null : jv(x)));
  return {blob: new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}), miss:0, n: data.length};
}
const safeSheet = n=>Array.from(String(n).replace(/[\\/?*[\]:]/g,"_").replace(/^'+|'+$/g,"").trim() || "시트").slice(0,31).join("");

// ---------- 바꾸기 ----------
const files = [];   // {file, name, size, kind, sheets, outs:[{name, blob, url, rows, note}], err}
const target = ()=>val("ecTo");
const nfNote = n=>n ? `계산 결과가 저장 안 된 수식 칸 ${n.toLocaleString()}개는 빈칸(엑셀에서 한 번 열어 저장한 뒤 넣으면 채워짐)` : "";
async function build(f){
  f.outs.forEach(o=>URL.revokeObjectURL(o.url)); f.outs = [];
  if(f.err) return;
  const t = target(), base = f.name.replace(/\.[^.]+$/,"") || "표";
  const ss = f.sheets.filter(s=>s.rows.some(r=>r && !emptyRow(r)));
  if(!ss.length){ f.outs.push({name:"", note:"빈 파일입니다", rows:[]}); return; }
  const one = val("ecSheets")==="first" ? ss.slice(0,1) : ss;
  if(t==="xlsx"){
    const used = new Set(), list = ss.map(s=>{ let n = safeSheet(s.name), k = 2; while(used.has(n.toLowerCase())) n = safeSheet(s.name).slice(0,27) + ` (${k++})`; used.add(n.toLowerCase()); return {name:n, rows:s.rows, head: !!$("ecHead").checked}; });
    const blob = await writeXlsx(list);
    f.outs.push({name: base + ".xlsx", blob, rows: ss[0].rows, note: [list.length>1 ? `시트 ${list.length}장` : "", nfNote(ss.reduce((n,s)=>n + (s.nf||0), 0))].filter(Boolean).join(" · ")});
    return;
  }
  for(const s of one){
    const r = t==="csv" ? csvBlob(s.rows) : jsonBlob(s.rows);
    const nm = base + (one.length>1 || (f.kind==="xlsx" && ss.length>1) ? "-" + s.name.replace(/[\\/:*?"<>|]/g,"_") : "") + (t==="csv" ? (val("ecSep")==="tab" ? ".tsv" : ".csv") : ".json");
    f.outs.push({name: nm, blob: r.blob, rows: s.rows, note: [r.miss ? `EUC-KR에 없는 글자 ${r.miss}개는 '?'로 바뀜` : t==="json" && val("ecJson")==="obj" ? `항목 ${r.n.toLocaleString()}개` : "", nfNote(s.nf)].filter(Boolean).join(" · ")});
  }
}
let gen = 0, busy = false;
async function runAll(){
  const my = ++gen; busy = true; draw();
  for(const f of files){
    if(my!==gen) return;
    try{ if(!f.sheets && !f.err){ const r = await readAny(f.file); f.kind = r.kind; f.sheets = r.sheets; } }
    catch(e){ f.err = e.message || "파일을 읽지 못했습니다."; }
    try{ await build(f); }catch(e){ f.err = "바꾸지 못했습니다. 파일이 너무 크거나 손상되었을 수 있습니다."; }
    f.outs.forEach(o=>{ if(o.blob && !o.url) o.url = URL.createObjectURL(o.blob); });
    draw();
  }
  if(my!==gen) return;
  busy = false; draw();
}
let rt; const rerun = ()=>{ clearTimeout(rt); rt = setTimeout(runAll, 100); };

// ---------- 화면 ----------
const LBL = {csv:"CSV", xlsx:"엑셀", json:"JSON"};
function preview(rows){
  const R = rows.filter(r=>r && !emptyRow(r)).slice(0, 4); if(!R.length) return "";
  const W = Math.min(6, Math.max(...R.map(r=>r.length)));
  return `<div class="ecprev"><table>${R.map((r,i)=>`<tr>${Array.from({length:W},(_,c)=>`<${i===0?"th":"td"}>${esc(show(r[c]).slice(0,24))}</${i===0?"th":"td"}>`).join("")}</tr>`).join("")}</table></div>`;
}
function draw(){
  const L = [];
  files.forEach((f,i)=>{
    if(f.err){ L.push(`<div class="hitem bad"><div class="hthumb ecic">!</div><div><b>${esc(f.name)}</b><span>${esc(f.err)}</span></div></div>`); return; }
    if(!f.outs.length){ L.push(`<div class="hitem wait"><div class="hthumb"></div><div><b>${esc(f.name)}</b><span>바꾸는 중…</span></div></div>`); return; }
    f.outs.forEach(o=>{
      if(!o.blob){ L.push(`<div class="hitem bad"><div class="hthumb ecic">!</div><div><b>${esc(f.name)}</b><span>${esc(o.note)}</span></div></div>`); return; }
      const ext = o.name.split(".").pop().toUpperCase(), nr = o.rows.filter(r=>r && !emptyRow(r)).length;
      L.push(`<div class="hitem ecitem"><div class="hthumb ecic">${esc(ext==="XLSX" ? "XLS" : ext)}</div><div><b>${esc(o.name)}</b><span>${LBL[f.kind]||""} → ${LBL[target()]} · ${nr.toLocaleString()}줄 · ${kb(o.blob.size)}${o.note ? " · " + esc(o.note) : ""}</span>${preview(o.rows)}</div><a class="ghost" href="${o.url}" download="${esc(o.name)}" data-ev="tool-done:/tools/excel-to-csv/">내려받기</a></div>`);
    });
  });
  $("ecList").innerHTML = L.join("");
  const n = files.reduce((s,f)=>s + f.outs.filter(o=>o.blob).length, 0);
  $("ecZip").hidden = n<2; $("ecZip").disabled = busy; $("ecZip").textContent = `${n}개 모두 ZIP으로 내려받기`;
  $("ecClear").hidden = !files.length;
  $("ecStatus").textContent = !files.length ? "파일을 넣으면 바로 바꿉니다." : busy ? "바꾸는 중…" : !n ? "바꾸지 못했습니다. 목록에 적힌 이유를 확인하세요." : `${n}개를 ${LBL[target()]} 파일로 바꿨습니다.`;
  const t = target(), anyX = files.some(f=>f.sheets && f.sheets.length>1);
  $("ecCsvOpt").hidden = t!=="csv"; $("ecJsonOpt").hidden = t!=="json"; $("ecXOpt").hidden = t!=="xlsx";
  $("ecSheetOpt").hidden = t==="xlsx" || !anyX;
  $("ecTip").textContent = {csv:"CSV는 쉼표로 칸을 나눈 글자 파일입니다. 엑셀에서 바로 열 거면 '엑셀용 UTF-8', 은행·관공서 업로드는 대개 'EUC-KR'을 고르세요.",
    xlsx:"CSV·JSON을 엑셀 파일로 만듭니다. 숫자는 계산되는 숫자로, 0으로 시작하는 번호(우편번호·전화번호)는 글자 그대로 넣습니다.",
    json:"JSON은 프로그램·AI가 읽기 좋은 형식입니다. '항목 목록'은 첫 줄을 이름으로 써서 [{\"이름\": 값}] 꼴로 만듭니다."}[t];
}
function guessTarget(){
  const k = files.filter(f=>!f.err).map(f=>(f.name.match(/\.([a-z0-9]+)$/i)||[])[1]?.toLowerCase());
  if(!k.length) return;
  const to = k.every(x=>x==="xlsx"||x==="xlsm") ? "csv" : "xlsx";
  if(!$("ecDrop").dataset.touched){ document.querySelector(`input[name=ecTo][value=${to}]`).checked = true; }
}
function add(list){
  let bad = 0;
  for(const f of list){
    if(!f) continue;
    if(!/\.(xlsx|xlsm|csv|tsv|txt|json|jsonl)$/i.test(f.name||"")){ bad++; continue; }
    if(files.length >= MAXF){ toast(`한 번에 ${MAXF}개까지 넣을 수 있습니다`); break; }
    files.push({file:f, name:f.name, size:f.size, outs:[]});
  }
  if(bad) toast(".xlsx·.csv·.json 파일만 넣을 수 있습니다");
  guessTarget(); rerun();
}
$("ecFile").addEventListener("change", e=>{ add(e.target.files); e.target.value = ""; });
const drop = $("ecDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>add(e.dataTransfer.files));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("ecFile").click(); } });
document.querySelectorAll("input[name=ecTo]").forEach(r=>r.addEventListener("change", ()=>{ $("ecDrop").dataset.touched = "1"; rerun(); }));
["ecEnc","ecSep","ecJson","ecSheets"].forEach(n=>document.querySelectorAll(`input[name=${n}]`).forEach(r=>r.addEventListener("change", rerun)));
$("ecHead").addEventListener("change", rerun);
$("ecClear").addEventListener("click", ()=>{ gen++; busy = false; files.forEach(f=>f.outs.forEach(o=>o.url && URL.revokeObjectURL(o.url))); files.length = 0; delete $("ecDrop").dataset.touched; draw(); });
$("ecZip").addEventListener("click", async ()=>{
  const outs = files.flatMap(f=>f.outs.filter(o=>o.blob)); if(!outs.length) return;
  $("ecZip").disabled = true;
  try{
    const JSZip = await zipLib(), z = new JSZip(), used = {};
    outs.forEach(o=>{ let n = o.name, k = 2; while(used[n]) n = o.name.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, o.blob); });
    const b = await z.generateAsync({type:"blob", compression:"DEFLATE"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${LBL[target()]}변환.zip`; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
  }catch(_){ toast("ZIP 파일을 만들지 못했습니다. 하나씩 내려받아 주세요."); }
  finally{ draw(); }
});
// 견본: 고객 명단 CSV(0으로 시작하는 번호·날짜·한글)
$("ecSample").addEventListener("click", ()=>{
  const t = "이름,전화번호,우편번호,가입일,구매액\n김하늘,010-1234-5678,04524,2026-11-03,128000\n이도윤,010-9876-5432,06236,2026-11-15,54000\n박서연,010-2468-1357,13529,2026-12-01,236500\n";
  add([new File([new TextEncoder().encode(t)], "고객명단-견본.csv", {type:"text/csv"})]);
});
if(location.hash.startsWith("#bot")) window.__ec = {files:()=>files.map(f=>({name:f.name, kind:f.kind, err:f.err, outs:f.outs.map(o=>({name:o.name, size:o.blob&&o.blob.size, note:o.note}))})), busy:()=>busy, blob:(i,j)=>files[i].outs[j||0].blob};
draw();
})();
