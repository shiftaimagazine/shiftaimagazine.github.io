// SHIFT AI 무료 도구 — 동영상 GIF 만들기(MP4·MOV·WebM → 움직이는 GIF).
// 브라우저가 영상을 재생할 수 있으면 고른 구간을 초당 N장씩 캔버스에 옮겨 그리고, /lib/gifenc/(gifenc 1.0.3, MIT)로 장면마다 256색 표를 만들어 GIF 로 묶는다.
// 영상은 이 브라우저 안에서만 처리하고 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("vgDrop")) return;
const LIB = "/lib/gifenc/gifenc.js", MAXLEN = 20;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const mb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const fmt = s=>{ s = Math.max(0,s); const m = Math.floor(s/60), x = s-m*60; return `${m}:${x<10?"0":""}${x.toFixed(1)}`; };
const parseT = v=>{ v = String(v).trim().replace(/[,，]/g,"."); if(!v) return NaN; const p = v.split(":").map(Number); if(p.some(isNaN)) return NaN; return p.length===1 ? p[0] : p.length===2 ? p[0]*60+p[1] : p[0]*3600+p[1]*60+p[2]; };
const load = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const pick = n=>document.querySelector(`input[name=${n}]:checked`).value;
const P = $("vgPlayer");
let file = null, url = null, dur = 0, out = null, making = false, stop = false;

function setFile(f){
  if(!f) return;
  if(!(/^video\//.test(f.type||"") || /\.(mp4|m4v|mov|webm|mkv|3gp|avi)$/i.test(f.name||""))) return toast("영상 파일을 넣어 주세요");
  if(/\.gif$/i.test(f.name||"")) return toast("이미 GIF입니다");
  if(url) URL.revokeObjectURL(url);
  file = f; url = URL.createObjectURL(f); dur = 0; clearOut();
  P.src = url; $("vgPrev").hidden = false; $("vgInfo").textContent = "영상을 여는 중…";
}
P.addEventListener("loadedmetadata", ()=>{
  dur = isFinite(P.duration) ? P.duration : 0;
  if(!P.videoWidth){ $("vgInfo").textContent = "이 브라우저가 이 영상의 그림을 열지 못합니다. 아이폰 HEVC 영상이면 사파리나 다른 기기에서 해 보세요."; $("vgSet").hidden = true; return; }
  $("vgInfo").textContent = `${file.name} · ${P.videoWidth}×${P.videoHeight} · ${fmt(dur)} · ${mb(file.size)}`;
  $("vgStart").value = fmt(0); $("vgLen").value = String(Math.min(5, Math.max(0.5, Math.floor(dur*10)/10)));
  $("vgSet").hidden = false; est();
});
P.addEventListener("error", ()=>{ if(file){ $("vgInfo").textContent = "이 영상을 열지 못했습니다. MP4(H.264)·WebM이 가장 잘 열립니다."; $("vgSet").hidden = true; } });

function range(){
  let a = parseT($("vgStart").value), l = parseFloat(String($("vgLen").value).replace(",", "."));
  if(isNaN(a)) a = 0; if(isNaN(l) || l<=0) l = 3;
  a = Math.min(Math.max(0, a), Math.max(0, dur-0.1)); l = Math.min(l, MAXLEN, dur - a);
  return {a, l: Math.max(0.1, l)};
}
function dims(){
  const w0 = P.videoWidth, h0 = P.videoHeight, W = +pick("vgW");
  const w = Math.min(W, w0), h = Math.max(2, Math.round(h0 * w / w0));
  return {w: Math.max(2, Math.round(w)), h};
}
function est(){
  if(!dur) return;
  const {a, l} = range(), fps = +pick("vgFps"), sp = +pick("vgSpeed"), {w, h} = dims(), frames = Math.max(1, Math.round(l*fps));
  // 경험값: 장면 하나에 화소당 약 0.35바이트(256색 LZW)
  const guess = frames * w * h * 0.35;
  $("vgEst").textContent = `${fmt(a)}부터 ${l.toFixed(1)}초${sp>1 ? `(${sp}배 빠르게 → ${(l/sp).toFixed(1)}초)` : ""} · ${frames}장면 · ${w}×${h} · 예상 ${mb(guess)} 안팎${guess>15*1048576 ? ". 메신저로 보내기엔 커서 크기를 줄이거나 구간을 짧게 하는 편이 좋습니다" : ""}`;
}
["vgStart","vgLen"].forEach(id=>$(id).addEventListener("input", est));
["vgW","vgFps","vgSpeed","vgLoop"].forEach(n=>document.querySelectorAll(`input[name=${n}]`).forEach(r=>r.addEventListener("change", est)));
$("vgSetA").addEventListener("click", ()=>{ $("vgStart").value = fmt(P.currentTime); est(); });
$("vgPlaySel").addEventListener("click", ()=>{ const {a, l} = range(); P.currentTime = a; P.play(); const t = ()=>{ if(P.currentTime >= a+l){ P.pause(); P.removeEventListener("timeupdate", t); } }; P.addEventListener("timeupdate", t); });

function clearOut(){ if(out){ URL.revokeObjectURL(out.url); out = null; } $("vgOut").hidden = true; $("vgOut").innerHTML = ""; }
const seek = (v, t)=>new Promise(ok=>{
  let done = false; const fin = ()=>{ if(done) return; done = true; v.removeEventListener("seeked", on); ok(); };
  const on = ()=>{ if(v.requestVideoFrameCallback){ v.requestVideoFrameCallback(()=>fin()); setTimeout(fin, 250); } else fin(); };
  v.addEventListener("seeked", on); v.currentTime = t; setTimeout(fin, 3000);
});
async function make(){
  if(making){ stop = true; return; }
  if(!file || !dur) return;
  making = true; stop = false; clearOut();
  const btn = $("vgMake"); btn.textContent = "멈추기"; $("vgBar").hidden = false;
  try{
    $("vgStatus").textContent = "GIF 프로그램을 준비하는 중…";
    await load(LIB, ()=>!!window.gifenc);
    const {GIFEncoder, quantize, applyPalette} = window.gifenc;
    const {a, l} = range(), fps = +pick("vgFps"), sp = +pick("vgSpeed"), {w, h} = dims(), loop = pick("vgLoop")==="0" ? 0 : -1;
    const frames = Math.max(1, Math.round(l*fps)), delay = Math.round(1000/fps/sp);
    const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    await new Promise((ok, no)=>{ v.onloadeddata = ok; v.onerror = ()=>no(new Error("open")); });
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d", {willReadFrequently:true});
    const gif = GIFEncoder();
    for(let i=0;i<frames;i++){
      if(stop) throw new Error("stop");
      await seek(v, Math.min(dur-0.01, a + i/fps));
      x.drawImage(v, 0, 0, w, h);
      const data = x.getImageData(0, 0, w, h).data;
      const pal = quantize(data, 256), idx = applyPalette(data, pal);
      gif.writeFrame(idx, w, h, {palette: pal, delay, repeat: loop});
      $("vgBar").firstElementChild.style.width = Math.round((i+1)/frames*100) + "%";
      $("vgStatus").textContent = `장면 ${i+1} / ${frames} 그리는 중…`;
      if(i%3===2) await new Promise(r=>setTimeout(r, 0));
    }
    gif.finish();
    const blob = new Blob([gif.bytes()], {type:"image/gif"}), name = (file.name.replace(/\.[^.]+$/, "") || "video") + ".gif";
    out = {blob, url: URL.createObjectURL(blob), name};
    $("vgOut").innerHTML = `<img src="${out.url}" alt="만든 GIF 미리 보기" width="${w}" height="${h}"><div class="trow"><a class="btn" href="${out.url}" download="${name.replace(/"/g,"")}" data-ev="tool-done:/tools/video-to-gif/">GIF 내려받기 (${mb(blob.size)})</a><span class="meta">${w}×${h} · ${frames}장면 · ${(frames*delay/1000).toFixed(1)}초${loop===0 ? " · 계속 반복" : " · 한 번만"}</span></div>${blob.size>15*1048576 ? '<p class="hint">15MB가 넘어 메신저·게시판에 안 올라갈 수 있습니다. 크기를 320으로 줄이거나 구간을 짧게 해서 다시 만들어 보세요.</p>' : ""}`;
    $("vgOut").hidden = false;
    $("vgStatus").textContent = `GIF를 만들었습니다 · ${mb(blob.size)}`;
    v.removeAttribute("src"); v.load();
  }catch(e){
    $("vgStatus").textContent = e && e.message==="stop" ? "멈췄습니다." : "GIF를 만들지 못했습니다. 영상을 다시 넣거나 크기를 줄여 보세요.";
  }finally{
    making = false; btn.textContent = "GIF 만들기"; $("vgBar").hidden = true;
  }
}
$("vgMake").addEventListener("click", make);
$("vgFile").addEventListener("change", e=>{ setFile(e.target.files[0]); e.target.value = ""; });
const drop = $("vgDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>setFile(e.dataTransfer.files[0]));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("vgFile").click(); } });
if(location.hash.startsWith("#bot")) window.__vg = {out:()=>out && {size:out.blob.size, name:out.name}, making:()=>making, dur:()=>dur, blob:()=>out && out.blob};
})();
