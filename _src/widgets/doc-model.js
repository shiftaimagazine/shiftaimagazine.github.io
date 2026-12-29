// SHIFT AI 무료 도구 공용 — 문서 모양(블록) 만들기와 워드(.docx) 쓰기. AI 답변 워드 변환 · 문서 변환(PDF ↔ 워드·한글)이 같이 쓴다.
// 블록: {t:'h', lv, rs} {t:'p', rs, q, ind} {t:'li', lv, ord, list, start, check, rs, q} {t:'code', lines} {t:'tbl', align, rows:[[rs]]} {t:'hr'} {t:'pb'}(쪽 나눔) {t:'img', data:Uint8Array, ext:'jpg'|'png', w, h}(그림·쪽 그림)
// 글자 덩어리(rs): [{x, b, i, s, c(코드), u(링크), br}]. 마크다운은 /lib/marked/(MIT)의 lexer 로 나눈다(부르는 쪽이 먼저 불러 둠).
(function(){
"use strict";
if(window.SHIFT_DM) return;
// ---- 글 다듬기(마크다운을 읽기 전·후) ----
const TEX = {"\\times":"×","\\cdot":"·","\\div":"÷","\\pm":"±","\\le":"≤","\\leq":"≤","\\ge":"≥","\\geq":"≥","\\neq":"≠","\\ne":"≠","\\approx":"≈","\\infty":"∞",
  "\\rightarrow":"→","\\to":"→","\\leftarrow":"←","\\Rightarrow":"⇒","\\sum":"Σ","\\pi":"π","\\alpha":"α","\\beta":"β","\\theta":"θ","\\lambda":"λ","\\mu":"μ","\\sigma":"σ","\\Delta":"Δ","\\%":"%","\\,":" ","\\;":" ","\\quad":" "};
function tex(s){
  s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)").replace(/\\sqrt\{([^{}]*)\}/g, "√($1)").replace(/\\text\{([^{}]*)\}/g, "$1").replace(/\\mathrm\{([^{}]*)\}/g, "$1");
  s = s.replace(/\\[A-Za-z]+|\\[%,;]/g, m=>TEX[m] ?? m);
  return s.replace(/\^\{([^{}]*)\}/g, "^$1").replace(/_\{([^{}]*)\}/g, "_$1").replace(/\s{2,}/g," ").trim();
}
function pre(src, o){
  let s = src.replace(/\r\n?/g,"\n").replace(/ /g," ");
  if(o.cite){
    s = s.replace(/【[^】\n]{0,80}】/g,"")                       // 챗GPT 출처 표시 【4:0†source】
         .replace(/[-][^\n]*?[-]/g,"").replace(/[-]/g,"") // 보이지 않는 출처 표시 문자
         .replace(/\b(?:cite|filecite|navlist)?turn\d+(?:search|news|view|file|fetch)\d+\b/g,"")
         .replace(/\[\^?\d{1,3}\](?!\()/g,"")                       // [1] [^2] 각주 번호
         .replace(/\(\[([^\]]{1,60})\]\((https?:[^)\s]+)\)\)/g, (m,t,u)=>o.link?` (${u})`:"") // ([example.com](주소)) 꼴 출처
         .replace(/^\[\^?\d{1,3}\]:.*$/gm,"");
  }
  s = s.replace(/\\\[([\s\S]+?)\\\]/g,(m,x)=>"\n\n"+tex(x)+"\n\n").replace(/\$\$([\s\S]+?)\$\$/g,(m,x)=>"\n\n"+tex(x)+"\n\n")
       .replace(/\\\((.+?)\\\)/g,(m,x)=>tex(x)).replace(/(^|[^\\$\w])\$([^$\n]{1,80}?)\$(?![\w$])/g,(m,a,x)=>/[\\^_{}]/.test(x)?a+tex(x):m);
  return s;
}
const EMO = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍(?:\p{Extended_Pictographic})|[\u{1F3FB}-\u{1F3FF}])*️?\s?/gu;
let EMO_ON = false;
const unesc = s=>String(s??"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'");
const safeUrl = u=>/^(https?:|mailto:)/i.test(u||"") ? u : "";
const noEmo = s=>EMO_ON ? s.replace(EMO, "") : s;

// ---------- 마크다운 → 중간 모양 ----------
// 글자 덩어리(run): {x: 글자, b, i, s, c(코드), u(링크 주소), br}
function runs(ts, st={}, out=[]){
  for(const t of ts||[]){
    switch(t.type){
      case "text": if(t.tokens) runs(t.tokens, st, out); else out.push({...st, x: noEmo(unesc(t.text))}); break;
      case "escape": out.push({...st, x: t.text}); break;
      case "strong": runs(t.tokens, {...st, b:1}, out); break;
      case "em": runs(t.tokens, {...st, i:1}, out); break;
      case "del": runs(t.tokens, {...st, s:1}, out); break;
      case "codespan": out.push({...st, c:1, x: unesc(t.text)}); break;
      case "br": out.push({br:1}); break;
      case "link": { const u = safeUrl(t.href); const before = out.length; runs(t.tokens, u ? {...st, u} : st, out); if(out.length===before) out.push({...st, u, x: u}); break; }
      case "image": if(t.text) out.push({...st, i:1, x: `[그림: ${t.text}]`}); break;
      case "html": { const h = t.text; if(/^<br\s*\/?>$/i.test(h.trim())) out.push({br:1}); else { const x = h.replace(/<[^>]+>/g, ""); if(x) out.push({...st, x}); } break; }
      case "checkbox": break;
      default: if(t.text) out.push({...st, x: unesc(t.text)});
    }
  }
  return out;
}
const plain = rs=>rs.map(r=>r.br ? "\n" : r.x||"").join("");
// 블록: {t:'h', lv, rs} {t:'p', rs, q(인용 깊이)} {t:'li', lv, ord, list(번호 묶음), check, rs, q} {t:'code', lines, q} {t:'tbl', align, rows} {t:'hr'}
function blocks(ts, ctx={q:0}, out=[]){
  for(const t of ts||[]){
    switch(t.type){
      case "heading": out.push({t:"h", lv: Math.min(4, t.depth), rs: runs(t.tokens)}); break;
      case "paragraph": out.push({t:"p", rs: runs(t.tokens), q: ctx.q}); break;
      case "text": out.push({t:"p", rs: runs(t.tokens || [{type:"text", text:t.text}]), q: ctx.q}); break;
      case "blockquote": blocks(t.tokens, {...ctx, q: ctx.q+1}, out); break;
      case "code": out.push({t:"code", lines: t.text.split("\n"), q: ctx.q}); break;
      case "hr": out.push({t:"hr"}); break;
      case "table": out.push({t:"tbl", align: t.align, rows: [t.header.map(c=>runs(c.tokens)), ...t.rows.map(r=>r.map(c=>runs(c.tokens)))]}); break;
      case "list": list(t, ctx, out, (ctx.lv ?? -1) + 1); break;
      case "html": { const x = t.text.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim(); if(x) out.push({t:"p", rs:[{x}], q: ctx.q}); break; }
      case "space": case "def": break;
      default: if(t.text) out.push({t:"p", rs:[{x: unesc(t.text)}], q: ctx.q});
    }
  }
  return out;
}
let listId = 0;
function list(t, ctx, out, lv){
  const id = ++listId, start = t.ordered ? (+t.start || 1) : 0;
  for(const it of t.items){
    let first = true;
    for(const k of it.tokens){
      if(k.type==="list"){ list(k, {...ctx, lv}, out, Math.min(8, lv+1)); continue; }
      if(first && (k.type==="text" || k.type==="paragraph")){
        out.push({t:"li", lv, ord: t.ordered, list: id, start, check: it.task ? (it.checked ? "☑ " : "☐ ") : "", rs: runs(k.tokens || [{type:"text", text:k.text}]), q: ctx.q});
        first = false; continue;
      }
      // 같은 항목 안 둘째 문단·코드 등은 들여 쓴 문단으로
      const sub = blocks([k], {...ctx, lv}); sub.forEach(b=>{ if(b.t==="p" || b.t==="code") b.ind = lv+1; }); out.push(...sub);
      first = false;
    }
    if(first) out.push({t:"li", lv, ord: t.ordered, list: id, start, check:"", rs:[], q: ctx.q});
  }
}
function model(md, o={}){   // o: {cite: 출처 표시 지우기, emoji: 이모지 지우기}
  listId = 0; EMO_ON = !!o.emoji;
  const src = pre(md, {cite: !!o.cite, link: !o.cite});
  return blocks(window.marked.lexer(src, {gfm:true, breaks:false}));
}

// ---------- 워드(.docx) 쓰기 ----------
const xe = s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g,"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const FONTS = {gothic:["맑은 고딕","Malgun Gothic"], myeongjo:["바탕","Batang"], nanum:["나눔고딕","NanumGothic"]};
function docx(B, o){
  const rels = [], links = new Map(), media = [];
  // 쪽 그림(JPEG): 쪽 너비(여백 뺀 6.27in)에 맞춰 넣는다
  const imgPara = b=>{ const i = media.length + 1, id = "rIdImg" + i, ex = b.ext==="png" ? "png" : "jpg"; media.push({name:`media/img${i}.${ex}`, data:b.data}); rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/img${i}.${ex}"/>`);
    const maxW = 5731510, maxH = 8863330, k = Math.min(maxW/b.w, maxH/b.h), cx = Math.round(b.w*k), cy = Math.round(b.h*k);
    return `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i}" name="쪽 ${i}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${i}" name="img${i}.${ex}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`; };
  const rid = u=>{ if(!links.has(u)){ const id = "rId" + (10 + links.size); links.set(u, id); rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xe(u)}" TargetMode="External"/>`); } return links.get(u); };
  const run = r=>{
    if(r.br) return `<w:r><w:br/></w:r>`;
    if(!r.x) return "";
    const pr = (r.c ? `<w:rStyle w:val="CodeChar"/>` : r.u ? `<w:rStyle w:val="Hyperlink"/>` : "") + (r.b ? "<w:b/><w:bCs/>" : "") + (r.i ? "<w:i/><w:iCs/>" : "") + (r.s ? "<w:strike/>" : "");
    const parts = r.x.split("\n").map(p=>`<w:t xml:space="preserve">${xe(p)}</w:t>`).join("<w:br/>");
    const w = `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}${parts}</w:r>`;
    return r.u ? `<w:hyperlink r:id="${rid(r.u)}" w:history="1">${w}</w:hyperlink>` : w;
  };
  const para = (rs, ppr)=>`<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${rs.map(run).join("")}</w:p>`;
  const qInd = (q, extra=0)=>q ? `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="C8C8C8"/></w:pBdr><w:ind w:left="${q*360 + extra}"/>` : extra ? `<w:ind w:left="${extra}"/>` : "";
  const nums = new Map(); let numN = 0;
  const numFor = b=>{ if(!b.ord) return 1; if(!nums.has(b.list)) nums.set(b.list, {id: 2 + numN++, start: b.start}); return nums.get(b.list).id; };
  const body = [];
  for(const b of B){
    if(b.t==="h") body.push(para(b.rs, `<w:pStyle w:val="Heading${b.lv}"/>`));
    else if(b.t==="p") body.push(para(b.rs, (b.q ? `<w:pStyle w:val="Quote"/>` : "") + qInd(b.q, b.ind ? b.ind*360 + 360 : 0)));
    else if(b.t==="li" && b.mk) body.push(para([{x: b.mk + "\t"}, ...b.rs], `<w:ind w:left="${360 + b.lv*360 + 360}" w:hanging="360"/>`));   // 원래 문서의 글머리 글자 그대로
    else if(b.t==="li") body.push(para([...(b.check ? [{x:b.check}] : []), ...b.rs], `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${b.lv}"/><w:numId w:val="${numFor(b)}"/></w:numPr>` + (b.q ? `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="C8C8C8"/></w:pBdr>` : "")));
    else if(b.t==="code") b.lines.forEach((l,i)=>body.push(para([{x: l || " "}], `<w:pStyle w:val="Code"/>` + (i<b.lines.length-1 ? "<w:keepNext/>" : "") + (b.ind ? `<w:ind w:left="${b.ind*360+360}"/>` : ""))));
    else if(b.t==="pb") body.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
    else if(b.t==="img") body.push(imgPara(b));
    else if(b.t==="hr") body.push(`<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr></w:pPr></w:p>`);
    else if(b.t==="tbl"){
      const n = Math.max(...b.rows.map(r=>r.length)), W = 9026, cw = Math.floor(W/n);
      const jc = a=>a==="center" ? "center" : a==="right" ? "right" : "left";
      const rowsX = b.rows.map((r,ri)=>`<w:tr>${ri===0 ? `<w:trPr><w:tblHeader/></w:trPr>` : ""}${Array.from({length:n},(_,c)=>`<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/>${ri===0 ? `<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>` : ""}</w:tcPr>${para((r[c]||[]).map(x=>ri===0 ? {...x, b:1} : x), `<w:spacing w:before="40" w:after="40"/><w:jc w:val="${jc(b.align[c])}"/>`)}</w:tc>`).join("")}</w:tr>`).join("");
      body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="ShiftTable"/><w:tblW w:w="${W}" w:type="dxa"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${Array.from({length:n},()=>`<w:gridCol w:w="${cw}"/>`).join("")}</w:tblGrid>${rowsX}</w:tbl>`);
      body.push(`<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`);
    }
  }
  const NS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"`;
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const [fk, fe] = FONTS[o.font] || FONTS.gothic, sz = o.size*2;
  const rf = `<w:rFonts w:ascii="${fe}" w:hAnsi="${fe}" w:eastAsia="${fk}" w:cs="${fe}"/>`;
  const hs = [0, 36, 30, 26, 24].map(x=>Math.max(x, sz+2));
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles ${NS}>
<w:docDefaults><w:rPrDefault><w:rPr>${rf}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${[1,2,3,4].map(i=>`<w:style w:type="paragraph" w:styleId="Heading${i}"><w:name w:val="heading ${i}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${i===1?360:240}" w:after="120"/><w:outlineLvl w:val="${i-1}"/></w:pPr><w:rPr><w:b/><w:bCs/>${i===1 ? `<w:color w:val="111111"/>` : ""}<w:sz w:val="${hs[i]}"/><w:szCs w:val="${hs[i]}"/></w:rPr></w:style>`).join("\n")}
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="29"/><w:qFormat/><w:rPr><w:color w:val="555555"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F4F4F4"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="120" w:right="120"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="${fk}" w:cs="Consolas"/><w:sz w:val="${Math.max(16, sz-2)}"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="F1F1F1"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="ShiftTable"><w:name w:val="SHIFT Table"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
  const BUL = ["•","◦","▪"], ROM = ["decimal","lowerLetter","lowerRoman"];
  const lvl = (i, ord)=>`<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${ord ? ROM[i%3] : "bullet"}"/><w:lvlText w:val="${ord ? `%${i+1}.` : BUL[i%3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${400 + i*400}" w:hanging="300"/></w:pPr>${ord ? "" : `<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr>`}</w:lvl>`;
  const numXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({length:9},(_,i)=>lvl(i,false)).join("")}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({length:9},(_,i)=>lvl(i,true)).join("")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${[...nums.values()].map(n=>`<w:num w:numId="${n.id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${n.start}"/></w:lvlOverride>${Array.from({length:8},(_,i)=>`<w:lvlOverride w:ilvl="${i+1}"><w:startOverride w:val="1"/></w:lvlOverride>`).join("")}</w:num>`).join("")}</w:numbering>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${rels.join("")}</Relationships>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const out = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    "docProps/core.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe(o.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
    "word/document.xml": doc, "word/styles.xml": styles, "word/numbering.xml": numXml, "word/_rels/document.xml.rels": docRels,
  };
  media.forEach(m=>out["word/" + m.name] = m.data);
  return out;
}


const MARKED = "/lib/marked/marked.umd.js", ZIP = "/lib/jszip/jszip.min.js";
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
async function docxBlob(B, o){
  const JSZip = await script(ZIP, ()=>!!window.JSZip).then(()=>window.JSZip), z = new JSZip();
  Object.entries(docx(B, o)).forEach(([k,v])=>z.file(k, v));
  return z.generateAsync({type:"blob", mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document", compression:"DEFLATE"});
}
async function fromMd(md, o){ await script(MARKED, ()=>!!window.marked); return model(md, o); }
// 한글·워드·PPT 글자 뽑기(SHIFT_DT)의 블록 → 위 블록
function fromDT(blocks){
  const out = [];
  const R = s=>[{x: String(s||"")}];
  for(const b of blocks||[]){
    // 모양까지 읽은 블록(doc-text.js opt.rich)은 그대로 넘긴다
    if(b.rich && b.t==="tbl"){ out.push({t:"tbl", align:[], rows:[], rich:{...b.rich, cells: b.rich.cells.map(c=>({...c, bl: fromDT(c.bl)}))}}); continue; }
    if(b.rich){ const mk = String(b.mk||"").trim(); out.push(b.t==="li" ? {...b, mk: !mk || mk==="-" ? (b.bu || ["•","◦","▪"][(b.lv||0)%3]) : mk} : b); continue; }
    if(b.t==="pb"){ out.push({t:"pb"}); continue; }
    if(b.t==="h") out.push({t:"h", lv: Math.min(4, b.lv||1), rs: R(b.s)});
    else if(b.t==="p") out.push({t:"p", rs: R(b.s)});
    else if(b.t==="li"){ const mk = String(b.mk||"").trim(); out.push({t:"li", lv: Math.min(6, b.lv||0), mk: !mk || mk==="-" ? ["•","◦","▪"][(b.lv||0)%3] : mk, rs: R(b.s)}); }   // 원래 번호·글머리 글자를 그대로
    else if(b.t==="tbl"){
      const rows = (b.rows||[]).map(r=>(r||[]).map(c=>c && !c.m ? R(c.s) : []));   // 합친 칸의 나머지 자리는 표 읽기가 이미 채워 넣었으므로 빈칸으로
      const n = Math.max(0, ...rows.map(r=>r.length)); rows.forEach(r=>{ while(r.length<n) r.push([]); });
      if(n) out.push({t:"tbl", align: Array(n).fill(null), rows});
    }
    else if(b.t==="slide"){ if(out.length) out.push({t:"pb"}); out.push({t:"h", lv:2, rs: R(`슬라이드 ${b.n}`)}); if(b.s) out.push({t:"p", rs: R(b.s)}); }
    else if(b.t==="memo" && b.s) out.push({t:"p", q:1, rs: R("발표자 메모: " + b.s)});
    else if(b.t==="img" && b.data) out.push({t:"img", data:b.data, ext:b.ext, w:b.w, h:b.h, al:b.al, pk:b.pk});
  }
  return out;
}
window.SHIFT_DM = {model, fromMd, fromDT, docx, docxBlob, plain, script};
})();
