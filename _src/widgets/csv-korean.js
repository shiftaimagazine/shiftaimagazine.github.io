// SHIFT AI 무료 도구 — CSV 한글 깨짐 고치기(12/7~).
// 글자 방식 알아내기: BOM(UTF-8·UTF-16) → 엄격한 UTF-8 → 아니면 CP949. CP949 로 읽은 결과가 한자투성이(UTF-8 바이트를 CP949 로 잘못 읽은 모양)이고
//  UTF-8 로 느슨하게 읽으면 한글이 대부분이면 '엑셀이 잘못 열고 저장한 UTF-8' 로 보고 되살린다(엑셀이 ?로 바꾼 곳은 �로 남음).
// 저장: 엑셀용 UTF-8(BOM) · CP949 · UTF-8. CP949 쓰기는 브라우저의 euc-kr 읽기(WHATWG = windows-949)를 거꾸로 표로 만들어 쓴다.
// 파일은 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("ckDrop")) return;
const ZIP = "/lib/jszip/jszip.min.js", MAX = 20, MAXB = 50*1048576, PREV = 8;
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const val = n=>document.querySelector(`input[name=${n}]:checked`).value;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2600); };
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("load")); document.head.appendChild(s); });
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const NAMES = {"utf-8-bom":"UTF-8(BOM 있음)", "utf-8":"UTF-8(BOM 없음)", "euc-kr":"EUC-KR(CP949)", "repair":"UTF-8(엑셀이 깨진 채 저장한 파일)", "utf-16le":"UTF-16(유니코드 텍스트)", "utf-16be":"UTF-16(빅 엔디언)", "ascii":"영문·숫자만(어느 방식이든 같음)"};
let files = [], cur = 0;

// ---------- 읽기 ----------
const dec = (enc, u, fatal)=>new TextDecoder(enc, {fatal:!!fatal}).decode(u);
function stats(s){ let han = 0, hanja = 0, bad = 0, non = 0;
  for(const ch of s){ const c = ch.codePointAt(0); if(c < 128) continue; non++;
    if(c >= 0xAC00 && c <= 0xD7A3) han++; else if((c >= 0x4E00 && c <= 0x9FFF) || (c >= 0xF900 && c <= 0xFAFF)) hanja++; else if(c===0xFFFD) bad++; }
  return {han, hanja, bad, non}; }
function sniff(u){
  if(u[0]===0xEF && u[1]===0xBB && u[2]===0xBF) return {enc:"utf-8-bom", text:dec("utf-8", u.subarray(3))};
  if(u[0]===0xFF && u[1]===0xFE) return {enc:"utf-16le", text:dec("utf-16le", u.subarray(2))};
  if(u[0]===0xFE && u[1]===0xFF) return {enc:"utf-16be", text:dec("utf-16be", u.subarray(2))};
  let high = false; for(let i=0;i<u.length;i++) if(u[i] >= 0x80){ high = true; break; }
  if(!high) return {enc:"ascii", text:dec("utf-8", u)};
  try{ return {enc:"utf-8", text:dec("utf-8", u, true)}; }catch(_){}
  // CP949 로 읽을 때 2바이트 자리 가운데 표준 한글(KS X 1001 2,350자) 자리가 얼마나 되나 — 진짜 CP949 한글 글이면 거의 전부, UTF-8 을 잘못 읽은 것이면 드물다
  let std = 0, tot = 0; for(let i=0;i<u.length;){ const x = u[i]; if(x < 0x80){ i++; continue; } const y = u[i+1]||0; tot++; if(x>=0xB0 && x<=0xC8 && y>=0xA1 && y<=0xFE) std++; i += 2; }
  if(tot >= 4 && std/tot < 0.5){ const lo = dec("utf-8", u), ls = stats(lo); if(ls.han + ls.bad > ls.non*0.6) return {enc:"repair", text:lo, lost:ls.bad, broken:ls.bad > ls.han}; }
  return {enc:"euc-kr", text:dec("euc-kr", u)};
}
function readAs(f){
  const u = f.bytes, m = $("ckForce").value;
  if(m==="auto") return f.auto;
  if(m==="utf-8") return {enc:"utf-8", text:dec("utf-8", u[0]===0xEF && u[1]===0xBB && u[2]===0xBF ? u.subarray(3) : u)};
  if(m==="repair"){ const t = dec("utf-8", u), st = stats(t); return {enc:"repair", text:t, lost:st.bad, broken:st.bad > st.han}; }
  if(m==="utf-16le") return {enc:"utf-16le", text:dec("utf-16le", u[0]===0xFF && u[1]===0xFE ? u.subarray(2) : u)};
  return {enc:"euc-kr", text:dec("euc-kr", u)};
}

// ---------- CSV 나누기(따옴표 안 줄바꿈·구분 기호 지킴) ----------
function guessSep(t){ const line = t.slice(0, 4000).split(/\r?\n/).slice(0, 5).join("\n"), c = {",":0, "\t":0, ";":0, "|":0}; let q = false;
  for(const ch of line){ if(ch==='"') q = !q; else if(!q && ch in c) c[ch]++; }
  return Object.entries(c).sort((a,b)=>b[1]-a[1])[0][1] ? Object.entries(c).sort((a,b)=>b[1]-a[1])[0][0] : ","; }
function parse(t, sep, limit){
  const rows = []; let row = [], cell = "", q = false, i = 0;
  for(; i<t.length; i++){ const ch = t[i];
    if(q){ if(ch==='"'){ if(t[i+1]==='"'){ cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if(ch==='"' && cell==="") q = true;
    else if(ch===sep){ row.push(cell); cell = ""; }
    else if(ch==="\n" || ch==="\r"){ if(ch==="\r" && t[i+1]==="\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; if(limit && rows.length >= limit) return rows; }
    else cell += ch; }
  if(cell!=="" || row.length){ row.push(cell); rows.push(row); }
  return rows;
}
const quote = (s, sep)=>(s.includes(sep) || /["\r\n]/.test(s) || /^\s|\s$/.test(s)) ? '"' + s.replace(/"/g,'""') + '"' : s;
function resep(t, from, to){ if(to==="keep" || to===from) return t; const eol = /\r\n/.test(t.slice(0, 20000)) ? "\r\n" : "\n";
  return parse(t, from).map(r=>r.map(c=>quote(c, to)).join(to)).join(eol) + (/\r?\n$/.test(t) ? eol : ""); }

// ---------- CP949 쓰기 표 ----------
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

// ---------- 만들기 ----------
function convert(f){
  const r = readAs(f), sep = guessSep(r.text), to = $("ckSep").value, txt = resep(r.text, sep, to), mode = val("ckTo");
  if(mode==="cp949"){ const {bytes, miss} = toCP949(txt); return {blob:new Blob([bytes], {type:"text/csv"}), miss, suf:"EUC-KR"}; }
  const b = new TextEncoder().encode(txt);
  return {blob:new Blob(mode==="bom" ? [new Uint8Array([0xEF,0xBB,0xBF]), b] : [b], {type:"text/csv"}), miss:0, suf:mode==="bom" ? "엑셀용" : "UTF-8"};
}
const outName = (f, suf)=>{ const m = f.name.match(/^(.*?)(\.[^.]+)?$/), to = $("ckSep").value;
  const ext = to==="\t" ? ".tsv" : to==="," ? ".csv" : (m[2] && /\.(csv|tsv|txt)$/i.test(m[2]) ? m[2] : ".csv"); return `${m[1] || "파일"}-${suf}${ext}`; };

// ---------- 화면 ----------
function list(){
  $("ckList").innerHTML = files.map((f,i)=>{ const r = readAs(f), st = stats(r.text.slice(0, 200000)), bad = r.enc==="repair" ? r.lost : 0;
    return `<li class="${i===cur ? "on" : ""}"><button type="button" data-pick="${i}"><b>${esc(f.name)}</b><span>${kb(f.bytes.length)} · 원래 방식: <em>${NAMES[r.enc] || r.enc}</em>${st.han ? ` · 한글 ${st.han.toLocaleString()}자` : ""}${bad ? ` · 되살릴 수 없는 곳 ${bad}곳` : ""}</span></button></li>`; }).join("");
}
function preview(){
  const f = files[cur]; if(!f) return;
  const r = readAs(f), sep = guessSep(r.text), rows = parse(r.text.slice(0, 200000), sep, PREV), cols = Math.max(1, ...rows.map(x=>x.length));
  $("ckPrevName").textContent = `${f.name} 앞 ${rows.length}줄 미리 보기 · ${NAMES[r.enc] || r.enc}로 읽음`;
  $("ckPrev").innerHTML = rows.map((x,i)=>`<tr>${Array.from({length:Math.min(cols, 12)}, (_,j)=>`<${i===0?"th":"td"}>${esc(x[j]??"")}</${i===0?"th":"td"}>`).join("")}</tr>`).join("");
  $("ckPrevNote").textContent = cols > 12 ? `열이 ${cols}개라 앞 12개만 보여 줍니다.` : "";
  $("ckSepNow").textContent = `지금 구분 기호: ${({",":"쉼표", "\t":"탭", ";":"세미콜론", "|":"세로선"})[sep]}`;
  note();
}
function note(){
  const f = files[cur]; if(!f) return; const r = readAs(f), mode = val("ckTo"), L = [];
  if(r.enc==="utf-8-bom" && mode==="bom") L.push("이미 엑셀용 UTF-8(BOM 있음)입니다. 그래도 깨진다면 파일을 연 프로그램 쪽 문제일 수 있습니다.");
  if(r.enc==="utf-8" && mode==="bom") L.push("UTF-8 파일에 BOM을 붙입니다. 엑셀에서 한글이 깨지지 않습니다.");
  if(r.enc==="euc-kr" && mode==="bom") L.push("EUC-KR(CP949) 파일을 UTF-8로 바꿉니다. 맥·구글 시트에서도 한글이 보입니다.");
  if(r.enc==="repair") L.push(r.broken ? `엑셀이 한글이 깨진 채로 저장해서 글자 대부분이 지워진 파일입니다(되살릴 수 없는 곳 ${r.lost}곳). 이 파일은 고칠 수 없으니 처음 받은 원래 파일(다운로드한 그대로)로 다시 해 보세요.`
    : `엑셀이 잘못 열고 저장한 UTF-8 파일로 보입니다. 되살리지 못한 ${r.lost}곳은 '�'로 남습니다. 원래 파일이 있으면 그것으로 하세요.`);
  if(mode==="cp949"){ const {miss} = toCP949(r.text.slice(0, 2000000)); L.push(miss ? `EUC-KR(CP949)에 없는 글자 ${miss}개가 '?'로 바뀝니다(이모지 등).` : "모든 글자를 EUC-KR(CP949)로 바꿀 수 있습니다."); }
  $("ckOutNote").textContent = L.join(" ");
}
function refresh(){ $("ckWork").hidden = $("ckOut").hidden = !files.length; $("ckZip").hidden = files.length < 2; if(files.length){ cur = Math.min(cur, files.length-1); list(); preview(); } }
async function add(fs){
  fs = [...fs].filter(f=>/\.(csv|tsv|txt)$/i.test(f.name) || /csv|text\/plain/.test(f.type));
  if(!fs.length){ toast("CSV·TSV·TXT 파일만 넣을 수 있습니다"); return; }
  if(files.length + fs.length > MAX){ toast(`한 번에 ${MAX}개까지 넣을 수 있습니다`); fs = fs.slice(0, MAX - files.length); }
  for(const f of fs){ if(!f.size){ toast(`${f.name}: 내용이 없는 빈 파일입니다`); continue; }
    if(f.size > MAXB){ toast(`${f.name}: 50MB보다 큰 파일은 넣을 수 없습니다`); continue; }
    const bytes = new Uint8Array(await f.arrayBuffer()); files.push({name:f.name, bytes, auto:sniff(bytes)}); }
  if(!files.length) return;
  cur = files.length - 1; $("ckForce").value = "auto";
  $("ckStatus").textContent = `${files.length}개 파일의 글자 방식을 알아냈습니다. 미리 보기에서 한글이 제대로 보이는지 확인하세요.`;
  refresh();
}
const save = (b, n)=>{ const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 4000); };

// ---------- 견본(요즘 사이트가 내보내는 BOM 없는 UTF-8 CSV — 윈도우 엑셀에서 한글이 깨지는 가장 흔한 경우) ----------
function sample(){
  const t = "이름,부서,연락처,메모\r\n김하늘,영업팀,010-1234-5678,12월 정산 확인\r\n이바다,마케팅팀,010-2345-6789,\"견적서, 계약서 전달\"\r\n박구름,재무팀,010-3456-7890,연말 결산 담당\r\n";
  return new File([new TextEncoder().encode(t)], "고객명단-UTF8.csv", {type:"text/csv"});
}

// ---------- 이벤트 ----------
$("ckFile").addEventListener("change", e=>{ add(e.target.files); e.target.value = ""; });
const drop = $("ckDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>add(e.dataTransfer.files));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("ckFile").click(); } });
$("ckSample").addEventListener("click", ()=>add([sample()]));
$("ckList").addEventListener("click", e=>{ const b = e.target.closest("[data-pick]"); if(b){ cur = +b.dataset.pick; list(); preview(); } });
$("ckForce").addEventListener("change", ()=>{ list(); preview(); });
document.querySelectorAll("input[name=ckTo]").forEach(r=>r.addEventListener("change", note));
$("ckSep").addEventListener("change", note);
$("ckSave").addEventListener("click", ()=>{ const f = files[cur]; if(!f) return; const {blob, miss, suf} = convert(f); save(blob, outName(f, suf)); toast(`저장했습니다(${kb(blob.size)})${miss ? ` · ?로 바뀐 글자 ${miss}개` : ""}`); });
$("ckZip").addEventListener("click", async ()=>{ await script(ZIP, ()=>!!window.JSZip); const z = new JSZip(), used = new Set();
  for(const f of files){ const {blob, suf} = convert(f); let n = outName(f, suf), k = 2; while(used.has(n)) n = n.replace(/(\.\w+)$/, `-${k++}$1`); used.add(n); z.file(n, blob); }
  save(await z.generateAsync({type:"blob"}), "CSV-고친파일.zip"); });
$("ckClear").addEventListener("click", ()=>{ files = []; cur = 0; $("ckStatus").textContent = ""; refresh(); });
if(location.hash.startsWith("#bot")) window.__ck = {files:()=>files.map(f=>({name:f.name, enc:readAs(f).enc, lost:readAs(f).lost||0})), sniff:a=>sniff(new Uint8Array(a)).enc, convert:async i=>{ const r = convert(files[i]); return [...new Uint8Array(await r.blob.arrayBuffer())]; }, toCP949:s=>Array.from(toCP949(s).bytes)};
})();
