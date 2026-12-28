// SHIFT AI 무료 도구 — AI 답변 워드·PDF 변환(마크다운 → DOCX·PDF).
// 챗GPT·클로드·제미나이 답(마크다운)을 /assets/doc-model.js(SHIFT_DM: marked lexer 로 나눠 블록으로, .docx 는 JSZip 으로 직접 씀)로 바꾸고,
// PDF 는 /assets/pdf-write.js(SHIFT_PDFW: pdf-lib + 프리텐다드 글꼴)로 만든다. 미리 보기 HTML 도 우리 코드가 글자를 이스케이프해 만든다. 글은 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("mwIn")) return;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const DM = ()=>script("/assets/doc-model.js", ()=>!!window.SHIFT_DM).then(()=>window.SHIFT_DM);
const PW = ()=>script("/assets/pdf-write.js", ()=>!!window.SHIFT_PDFW).then(()=>window.SHIFT_PDFW);
const plain = rs=>(rs||[]).map(r=>r.br ? "\n" : r.x||"").join("");
const down = (blob, name)=>{ const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 4000); };
const mo = ()=>({cite: $("mwCite").checked, emoji: $("mwEmoji").checked});

// ---------- 미리 보기(HTML, 글자는 모두 이스케이프) ----------
function rhtml(rs){
  return rs.map(r=>{
    if(r.br) return "<br>";
    let h = esc(r.x||"");
    if(r.c) h = `<code>${h}</code>`; if(r.b) h = `<b>${h}</b>`; if(r.i) h = `<i>${h}</i>`; if(r.s) h = `<s>${h}</s>`;
    if(r.u) h = `<a href="${esc(r.u)}" target="_blank" rel="noopener">${h}</a>`;
    return h;
  }).join("");
}
function preview(B){
  const H = [], cnt = new Map();
  for(const b of B){
    if(b.t==="h") H.push(`<h${b.lv+1} class="mwh">${rhtml(b.rs)}</h${b.lv+1}>`);
    else if(b.t==="p") H.push(`<p class="${b.q ? "mwq" : ""}" style="${b.ind ? `margin-left:${b.ind*1.4+1.4}em` : ""}">${rhtml(b.rs) || "&nbsp;"}</p>`);
    else if(b.t==="li"){ const k = b.list + ":" + b.lv; const n = (cnt.get(k) ?? (b.lv===0 ? b.start-1 : 0)) + 1; cnt.set(k, n);
      H.push(`<p class="mwli${b.q ? " mwq" : ""}" style="margin-left:${1.2 + b.lv*1.4}em"><span class="mwb">${b.ord ? (b.lv%3===0 ? n + "." : b.lv%3===1 ? String.fromCharCode(96 + ((n-1)%26) + 1) + "." : (["i","ii","iii","iv","v","vi","vii","viii","ix","x"][n-1] || n) + ".") : ["•","◦","▪"][b.lv%3]}</span>${esc(b.check)}${rhtml(b.rs)}</p>`); }
    else if(b.t==="code") H.push(`<pre class="mwcode">${esc(b.lines.join("\n"))}</pre>`);
    else if(b.t==="hr") H.push(`<hr>`);
    else if(b.t==="tbl") H.push(`<div class="mwtbl"><table>${b.rows.map((r,i)=>`<tr>${r.map((c,j)=>`<${i?"td":"th"} style="text-align:${b.align[j]||"left"}">${rhtml(c)}</${i?"td":"th"}>`).join("")}</tr>`).join("")}</table></div>`);
  }
  return H.join("");
}

// ---------- 화면 ----------
const opts = ()=>({font: $("mwFont").value, size: +$("mwSize").value, title: title()});
let B = [];
function title(){
  const h = B.find(b=>b.t==="h") || B.find(b=>b.t==="p" || b.t==="li");
  const t = h ? plain(h.rs).replace(/\s+/g, " ").trim() : "";
  return (t || "AI 답변").replace(/[\\/:*?"<>|]/g, "").slice(0, 40).trim() || "AI 답변";
}
let pt;
function update(){
  clearTimeout(pt);
  pt = setTimeout(async ()=>{
    const v = $("mwIn").value;
    $("mwSave").disabled = $("mwPdf").disabled = !v.trim();
    if(!v.trim()){ B = []; $("mwPrev").innerHTML = '<p class="mwempty">붙여 넣은 답이 워드에서 어떻게 보일지 여기에 나옵니다.</p>'; $("mwStat").textContent = ""; return; }
    try{ B = await (await DM()).fromMd(v, mo()); }catch(e){ $("mwStat").textContent = toolErr(e, "문서로 바꾸지 못했습니다. 새로고침한 뒤 다시 해 보세요."); return; }
    $("mwPrev").innerHTML = preview(B);
    $("mwPrev").style.fontFamily = {gothic:"'Malgun Gothic','맑은 고딕',sans-serif", myeongjo:"Batang,'바탕',serif", nanum:"'NanumGothic','나눔고딕',sans-serif"}[$("mwFont").value];
    const n = k=>B.filter(b=>b.t===k).length;
    $("mwStat").textContent = `제목 ${n("h")} · 문단 ${n("p")} · 목록 ${n("li")}줄 · 표 ${n("tbl")}개${n("code") ? ` · 코드 ${n("code")}개` : ""} → '${title()}.docx' · '${title()}.pdf'`;
  }, 150);
}
async function save(kind){
  if(!$("mwIn").value.trim()) return;
  const btn = $(kind==="pdf" ? "mwPdf" : "mwSave"), lab = btn.textContent; btn.disabled = true;
  try{
    const dm = await DM(); B = await dm.fromMd($("mwIn").value, mo());
    let blob;
    if(kind==="pdf"){
      btn.textContent = "PDF 만드는 중…";
      const r = await (await PW()).make(B, {size: +$("mwSize").value + 0.5, title: title()});
      blob = new Blob([r.bytes], {type:"application/pdf"});
      down(blob, title() + ".pdf");
      toast(r.missing ? `PDF를 내려받았습니다(글꼴에 없는 글자 ${r.missing}개는 빠졌습니다)` : `PDF를 내려받았습니다(${r.pages}쪽)`);
    } else {
      blob = await dm.docxBlob(B, opts());
      down(blob, title() + ".docx");
      toast("워드 파일을 내려받았습니다");
    }
    if(window.__mw) window.__mw.last = blob;
  }catch(e){ toast(toolErr(e, "파일을 만들지 못했습니다")); }
  finally{ btn.disabled = false; btn.textContent = lab; }
}
$("mwIn").addEventListener("input", update);
["mwCite","mwEmoji","mwFont","mwSize"].forEach(id=>$(id).addEventListener("change", update));
$("mwSave").addEventListener("click", ()=>save("docx"));
$("mwPdf").addEventListener("click", ()=>save("pdf"));
$("mwClear").addEventListener("click", ()=>{ $("mwIn").value = ""; update(); $("mwIn").focus(); });
$("mwFile").addEventListener("change", async e=>{ const f = e.target.files[0]; e.target.value = ""; if(!f) return; $("mwIn").value = await f.text(); update(); });
$("mwSample").addEventListener("click", ()=>{
  $("mwIn").value = `# 신제품 출시 회의 정리

## 결정된 것
- **출시일**: 2027년 1월 20일(화)
- 가격은 *29,000원*으로 확정
- 사전 예약은 1월 6일부터

## 할 일
1. 상세 페이지 문구 다듬기 (마케팅팀)
2. 포장 시안 3개 비교 (디자인팀)
   - 친환경 재질 견적 받기
3. 보도자료 초안 (홍보팀)

| 담당 | 할 일 | 마감 |
|---|---|---:|
| 마케팅팀 | 상세 페이지 문구 | 1/9 |
| 디자인팀 | 포장 시안 | 1/12 |
| 홍보팀 | 보도자료 초안 | 1/14 |

> 다음 회의는 1월 13일 오전 10시입니다.

자세한 일정은 [팀 캘린더](https://example.com)에서 확인하세요.`;
  update();
});
if(location.hash.startsWith("#bot")) window.__mw = {model:()=>B, parts:async ()=>(await DM()).docx(B, opts()), title};
update();
})();
