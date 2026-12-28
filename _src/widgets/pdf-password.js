// SHIFT AI 무료 도구 — PDF 암호 걸기·풀기. /lib/qpdf/(qpdf 12.2.0 Apache-2.0 을 WebAssembly 로 묶은 qpdf-wasm, ISC)를 이 브라우저에서 돌린다.
// 걸기: qpdf --encrypt(AES-256, 여는 암호·권한 암호·인쇄/복사/고치기 제한). 풀기: 아는 암호로 --decrypt.
// 인쇄·복사 제한이 있는 PDF 는 권한 암호(owner)를 넣었을 때만 푼다(여는 암호만으로는 제한을 풀지 않음). 암호를 맞히거나 건너뛰는 기능은 없다.
// 파일과 암호는 어디에도 보내거나 저장하지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("pwDrop")) return;
const QJS = "/lib/qpdf/qpdf.js", QWASM = "/lib/qpdf/qpdf.wasm";
let file = null, bytes = null, state = null, busy = false, factoryP = null;
// state: {enc:false} | {enc:true, open:true(여는 암호 필요)} | {enc:true, open:false, deny:[막힌 것]}
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const kb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const job = ()=>document.querySelector("input[name=pwJob]:checked").value;
const say = m=>{ $("pwStatus").textContent = m; };
const hint = (m, warn)=>{ $("pwHint").textContent = m; $("pwHint").classList.toggle("warn", !!warn); };

// qpdf 한 번 돌리기. qpdf.js 는 만들 때의 console.log/error 를 묶어 화면 출력에 쓰므로 그때만 잠깐 바꿔 끼워 글을 모은다.
const factory = ()=>factoryP || (factoryP = new Promise((ok,no)=>{
  if(typeof window.Module==="function") return ok(window.Module);
  const s = document.createElement("script"); s.src = QJS; s.onload = ()=>typeof window.Module==="function" ? ok(window.Module) : no(new Error("암호 프로그램을 받지 못했습니다."));
  s.onerror = ()=>{ factoryP = null; no(new Error("암호 프로그램을 받지 못했습니다. 새로 고침해 주세요.")); }; document.head.appendChild(s); }));
async function qpdf(args, input){
  const create = await factory(), log = [], ol = console.log, oe = console.error;
  let p;
  console.log = s=>log.push(String(s)); console.error = s=>log.push(String(s));
  try{ p = create({locateFile: ()=>QWASM}); } finally { console.log = ol; console.error = oe; }
  const m = await p;
  m.FS.writeFile("/in.pdf", input);
  let code;
  try{ code = m.callMain(args); }catch(e){ code = e && typeof e.status==="number" ? e.status : -1; }
  let out = null; try{ out = m.FS.readFile("/out.pdf"); }catch(_){}
  return {code, log: log.join("\n"), out};
}
const DENY = [[/print high resolution: not allowed|print low resolution: not allowed/, "인쇄"], [/extract for any purpose: not allowed/, "글자 복사"], [/modify anything: not allowed|modify other: not allowed/, "고치기"]];
const denied = log=>DENY.filter(([re])=>re.test(log)).map(([,n])=>n);

async function open(fs){
  const f = fs.find(x=>/\.pdf$/i.test(x.name) || x.type==="application/pdf");
  if(!f){ toast("PDF 파일만 넣을 수 있습니다"); return; }
  if(fs.length>1) toast("PDF는 한 번에 하나만 씁니다. 첫 파일을 넣었습니다");
  file = null; bytes = null; state = null; draw(); say("PDF 살펴보는 중…"); hint("");
  try{
    const b = new Uint8Array(await f.arrayBuffer());
    if(new TextDecoder("latin1").decode(b.subarray(0, 1024)).indexOf("%PDF") < 0) throw new Error("PDF가 아닌 파일입니다.");
    const r = await qpdf(["--show-encryption", "/in.pdf"], b);
    if(/not encrypted/i.test(r.log)) state = {enc:false};
    else if(/invalid password/i.test(r.log)) state = {enc:true, open:true};
    else if(/R = \d/.test(r.log)) state = {enc:true, open:false, deny: denied(r.log)};
    else throw new Error("PDF를 읽지 못했습니다. 손상된 파일일 수 있습니다.");
    file = f; bytes = b;
    const nm = f.name.replace(/\.pdf$/i, "");
    say(`${f.name} · ${kb(f.size)} · ` + (!state.enc ? "암호 없음" : state.open ? "여는 암호가 걸려 있음" : state.deny.length ? `${state.deny.join("·")} 막힘(여는 암호는 없음)` : "보호 설정만 있음(막힌 기능 없음)"));
    // 넣은 파일에 맞는 일로 바꿔 준다
    const want = state.enc ? "unlock" : "lock";
    if(job()!==want){ document.querySelector(`input[name=pwJob][value=${want}]`).checked = true; toast(state.enc ? "암호가 걸린 PDF라 '암호 풀기'로 바꿨습니다" : "암호가 없는 PDF라 '암호 걸기'로 바꿨습니다"); }
    if(!$("pwName").dataset.touched) $("pwName").value = nm;
  }catch(e){ say(e.message || "PDF를 읽지 못했습니다."); }
  draw();
}
function draw(){
  const j = job();
  $("pwLockBox").hidden = j!=="lock"; $("pwUnlockBox").hidden = j!=="unlock";
  $(j==="lock" ? "pwNew2" : "pwOld").closest(".trow").after($("pwShowRow"));   // '암호 보이기'는 암호 칸 바로 아래에
  const restr = $("pwNoPrint").checked || $("pwNoCopy").checked || $("pwNoEdit").checked;
  $("pwOwnRow").hidden = !restr;
  $("pwGo").textContent = j==="lock" ? "암호 건 PDF 받기" : "암호 푼 PDF 받기";
  let ok = !!bytes && !busy, why = "";
  if(bytes && j==="lock"){
    const a = $("pwNew").value, b = $("pwNew2").value, o = $("pwOwn").value;
    if(state && state.enc){ ok = false; why = "이미 암호가 걸린 PDF입니다. '암호 풀기'로 먼저 푼 뒤 새 암호를 거세요."; }
    else if(!a && !restr){ ok = false; why = "여는 암호를 적어 주세요."; }
    else if(a!==b){ ok = false; why = b ? "두 번 적은 여는 암호가 서로 다릅니다." : "여는 암호를 한 번 더 적어 주세요."; }
    else if(restr && !o){ ok = false; why = "인쇄·복사를 막으려면 권한 암호를 정해 주세요."; }
    else if(restr && o===a){ ok = false; why = "권한 암호는 여는 암호와 달라야 합니다. 같으면 여는 암호만 아는 사람도 제한을 풀 수 있습니다."; }
  }
  if(bytes && j==="unlock"){
    if(state && !state.enc){ ok = false; why = "이 PDF에는 암호가 없습니다. 바로 다른 PDF 도구에 넣어 쓰면 됩니다."; }
    else if(!$("pwOld").value){ ok = false; why = state && !state.open ? "막힌 기능을 풀려면 권한 암호를 적어 주세요." : "이 PDF의 암호를 적어 주세요."; }
  }
  $("pwGo").disabled = !ok;
  if(!busy && bytes) hint(why, !!why && /달라|다릅|이미|없습니다/.test(why));
}
async function go(){
  if(busy || !bytes) return; busy = true; draw(); hint("만드는 중…");
  const j = job(), base = ($("pwName").value.trim() || file.name.replace(/\.pdf$/i, "")).replace(/[\\/:*?"<>|]/g,"_").replace(/\.pdf$/i,"");
  try{
    let out, name;
    if(j==="lock"){
      const u = $("pwNew").value, o0 = $("pwOwn").value, restr = [];
      if($("pwNoPrint").checked) restr.push("--print=none");
      if($("pwNoCopy").checked) restr.push("--extract=n");
      if($("pwNoEdit").checked) restr.push("--modify=none");
      const o = restr.length ? o0 : u;   // 제한이 없으면 권한 암호 = 여는 암호
      const r = await qpdf(["--encrypt", `--user-password=${u}`, `--owner-password=${o}`, "--bits=256", ...restr, "--", "/in.pdf", "/out.pdf"], bytes);
      if(!r.out || (r.code!==0 && r.code!==3)) throw new Error("암호를 걸지 못했습니다. " + (r.log.split("\n").pop() || ""));
      out = r.out; name = base + "-암호.pdf";
      hint(`${u ? "여는 암호" : "권한 암호"}를 건 PDF를 내려받았습니다(${kb(out.length)}). 암호를 잊으면 풀 수 없으니 따로 적어 두세요.`);
    }else{
      const pw = $("pwOld").value, chk = await qpdf([`--password=${pw}`, "--show-encryption", "/in.pdf"], bytes);
      if(/invalid password|incorrect password/i.test(chk.log)) throw new Error("암호가 맞지 않습니다. 대문자·한영 전환을 확인해 주세요.");
      const owner = /owner password/i.test(chk.log), deny = denied(chk.log);
      if(deny.length && !owner) throw new Error(`이 PDF는 ${deny.join("·")} 기능이 막혀 있습니다. 적은 암호는 여는 암호라 열람만 되고, 제한은 그 제한을 건 사람이 정한 권한 암호를 넣어야 풀립니다.`);
      const r = await qpdf([`--password=${pw}`, "--decrypt", "/in.pdf", "/out.pdf"], bytes);
      if(!r.out || (r.code!==0 && r.code!==3)) throw new Error("암호를 풀지 못했습니다. " + (r.log.split("\n").pop() || ""));
      out = r.out; name = base + "-암호해제.pdf";
      hint(`암호 없는 사본을 내려받았습니다(${kb(out.length)}). 원래 파일은 그대로입니다.`);
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([out], {type:"application/pdf"})); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 8000);
  }catch(e){ hint(e.message || "만들지 못했습니다.", true); busy = false; draw(); hint(e.message || "만들지 못했습니다.", true); return; }
  busy = false; const msg = $("pwHint").textContent; draw(); hint(msg);
}

// ---------- 이벤트 ----------
const drop = $("pwDrop");
$("pwFile").addEventListener("change", e=>{ const fs = [...e.target.files]; e.target.value = ""; if(fs.length) open(fs); });
drop.addEventListener("keydown", e=>{ if(e.target===drop && (e.key==="Enter"||e.key===" ")){ e.preventDefault(); $("pwFile").click(); } });
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>{ const fs = [...(e.dataTransfer.files||[])]; if(fs.length) open(fs); });
document.querySelectorAll("input[name=pwJob]").forEach(r=>r.addEventListener("change", ()=>{ hint(""); draw(); }));
["pwNew","pwNew2","pwOwn","pwOld","pwNoPrint","pwNoCopy","pwNoEdit"].forEach(id=>$(id).addEventListener("input", draw));
["pwNoPrint","pwNoCopy","pwNoEdit"].forEach(id=>$(id).addEventListener("change", draw));
$("pwShow").addEventListener("change", ()=>{ ["pwNew","pwNew2","pwOwn","pwOld"].forEach(id=>{ $(id).type = $("pwShow").checked ? "text" : "password"; }); });
$("pwName").addEventListener("input", ()=>{ $("pwName").dataset.touched = "1"; });
$("pwOld").addEventListener("keydown", e=>{ if(e.key==="Enter" && !$("pwGo").disabled) go(); });
$("pwGo").addEventListener("click", go);
draw();
})();
