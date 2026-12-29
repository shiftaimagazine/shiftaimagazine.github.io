// SHIFT AI 무료 도구 — MP3 변환(MP4·MOV 영상, M4A·WAV·AAC·OGG·WebM 녹음 → MP3).
// MP4·MOV·M4A 의 AAC 소리는 파일 안 표본 표를 직접 읽어 브라우저 내장 WebCodecs(AudioDecoder)로 조금씩 풀고, 바로 MP3 로 압축한다(긴 강의 녹음도 메모리를 적게 씀).
// 그 밖의 파일이나 WebCodecs 가 없는 브라우저는 Web Audio(decodeAudioData)로 통째로 푼다. MP3 압축은 /lib/lamejs/(LAME 를 옮긴 lamejs 1.2.1, LGPL-3.0).
// 파일은 이 브라우저 안에서만 처리하고 어디에도 보내지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("m3Drop")) return;
const LAME = "/lib/lamejs/lame.min.js", ZIP = "/lib/jszip/jszip.min.js", MAX = 20;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2400); };
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const mb = n=>n>=1073741824 ? (n/1073741824).toFixed(2)+"GB" : n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const hms = s=>{ s = Math.max(0, Math.round(s)); const h = Math.floor(s/3600), m = Math.floor(s%3600/60), x = s%60; return (h ? h+":"+String(m).padStart(2,"0") : m) + ":" + String(x).padStart(2,"0"); };
const load = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });
const pause = ()=>new Promise(r=>setTimeout(r, 0));
const kbps = ()=>+document.querySelector("input[name=m3Rate]:checked").value;
const mono = ()=>$("m3Mono").checked;
const RATES = [8000,11025,12000,16000,22050,24000,32000,44100,48000];
const items = [];   // {file, name, size, state:'wait'|'run'|'ok'|'err', p, dur, blob, url, out, msg, how}
let running = false;

// ---------- MP4·MOV·M4A 읽기(소리 트랙만) ----------
class Reader {
  constructor(file){ this.f = file; this.size = file.size; this.cs = 0; this.ce = 0; this.cb = null; }
  async read(off, len){
    if(this.cb && off>=this.cs && off+len<=this.ce) return this.cb.subarray(off-this.cs, off-this.cs+len);
    if(len > 8e6) return new Uint8Array(await this.f.slice(off, off+len).arrayBuffer());
    const e = Math.min(this.size, off + Math.max(len, 8e6));
    this.cb = new Uint8Array(await this.f.slice(off, e).arrayBuffer()); this.cs = off; this.ce = e;
    return this.cb.subarray(0, len);
  }
}
const u32 = (b,i)=>((b[i]<<24)>>>0) + (b[i+1]<<16) + (b[i+2]<<8) + b[i+3];
const u64 = (b,i)=>u32(b,i)*4294967296 + u32(b,i+4);
const u16 = (b,i)=>(b[i]<<8) | b[i+1];
const typ = (b,i)=>String.fromCharCode(b[i],b[i+1],b[i+2],b[i+3]);
function* boxes(b, s=0, e=b.length){
  let i = s;
  while(i+8<=e){ let size = u32(b,i), t = typ(b,i+4), h = 8;
    if(size===1){ size = u64(b,i+8); h = 16; } else if(size===0) size = e-i;
    if(size<h || i+size>e) break;
    yield {t, s:i+h, e:i+size, start:i}; i += size; }
}
const child = (b, box, t)=>{ for(const x of boxes(b, box.s, box.e)) if(x.t===t) return x; return null; };
const path = (b, box, ...ts)=>{ let x = box; for(const t of ts){ x = x && child(b, x, t); } return x; };
async function topBoxes(R){
  const out = []; let i = 0;
  while(i+8<=R.size){ const h = await R.read(i, 16); let size = u32(h,0), t = typ(h,4), hl = 8;
    if(size===1){ size = u64(h,8); hl = 16; } else if(size===0) size = R.size-i;
    if(size<8) break; out.push({t, start:i, size, hl}); i += size; }
  return out;
}
// esds 안의 AudioSpecificConfig(AAC 설정 몇 바이트)를 찾는다. MOV 는 wave 상자 안에 있어 바이트로 찾는다.
function asc(entry){
  for(let i=4;i+8<entry.length;i++){
    if(typ(entry,i)!=="esds") continue;
    const end = Math.min(entry.length, i-4 + u32(entry,i-4)); let p = i+8;
    const desc = ()=>{ const tag = entry[p++]; let len = 0; for(let k=0;k<4;k++){ const c = entry[p++]; len = (len<<7) | (c&127); if(!(c&128)) break; } return {tag, len}; };
    let d = desc(); if(d.tag!==3) return null;
    const fl = entry[p+2]; p += 3; if(fl&128) p += 2; if(fl&64) p += 1 + entry[p]; if(fl&32) p += 2;
    d = desc(); if(d.tag!==4) return null;
    const oti = entry[p]; p += 13;
    if(p>=end) return {oti, cfg:null};
    d = desc(); if(d.tag!==5) return {oti, cfg:null};
    return {oti, cfg: entry.slice(p, p+d.len)};
  }
  return null;
}
async function demuxAudio(file){
  const R = new Reader(file), tops = await topBoxes(R);
  const mv = tops.find(x=>x.t==="moov"); if(!mv) return null;
  if(tops.some(x=>x.t==="moof")) return null;   // 조각난 MP4 는 Web Audio 로
  const b = await R.read(mv.start, mv.size), moov = {s:mv.hl, e:mv.size};
  for(const tk of boxes(b, moov.s, moov.e)){ if(tk.t!=="trak") continue;
    const mdia = child(b, tk, "mdia"), hdlr = mdia && child(b, mdia, "hdlr"), mdhd = mdia && child(b, mdia, "mdhd");
    if(!hdlr || typ(b, hdlr.s+8)!=="soun") continue;
    const ts = b[mdhd.s]===1 ? u32(b,mdhd.s+20) : u32(b,mdhd.s+12);
    const stbl = path(b, mdia, "minf", "stbl"), stsd = child(b, stbl, "stsd");
    const ent = [...boxes(b, stsd.s+8, stsd.e)][0]; if(!ent || ent.t!=="mp4a") return {noaac: true};
    const entry = b.slice(ent.start, ent.e), a = asc(entry);
    if(!a || a.oti!==0x40 || !a.cfg || !a.cfg.length) return {noaac: true};
    const g = t=>child(b, stbl, t);
    const stsz = g("stsz"), stco = g("stco"), co64 = g("co64"), stsc = g("stsc"), stts = g("stts");
    const n = u32(b, stsz.s+8), cs = u32(b, stsz.s+4), sizes = new Array(n);
    for(let i=0;i<n;i++) sizes[i] = cs || u32(b, stsz.s+12+i*4);
    const co = co64 || stco, nc = u32(b, co.s+4), chunk = new Array(nc);
    for(let i=0;i<nc;i++) chunk[i] = co64 ? u64(b, co.s+8+i*8) : u32(b, co.s+8+i*4);
    const sc = [], nsc = u32(b, stsc.s+4); for(let i=0;i<nsc;i++) sc.push([u32(b,stsc.s+8+i*12), u32(b,stsc.s+12+i*12)]);
    const off = new Array(n); let k = 0;
    for(let e=0;e<sc.length && k<n;e++){ const first = sc[e][0], last = e+1<sc.length ? sc[e+1][0]-1 : nc, per = sc[e][1];
      for(let c=first;c<=last && k<n;c++){ let o = chunk[c-1]; for(let j=0;j<per && k<n;j++){ off[k] = o; o += sizes[k]; k++; } } }
    const dts = new Array(n); let t = 0; k = 0; const nt = u32(b, stts.s+4);
    for(let i=0;i<nt;i++){ const cnt = u32(b, stts.s+8+i*8), d = u32(b, stts.s+12+i*8); for(let j=0;j<cnt && k<n;j++){ dts[k++] = t; t += d; } }
    while(k<n) dts[k++] = t;
    const aot = a.cfg[0]>>3;
    return {R, cfg: a.cfg, aot, ch: u16(entry, 24), rate: u32(entry, 32)>>>16, samples: sizes.map((sz,i)=>({off:off[i], size:sz, t:dts[i]/ts})), dur: t/ts};
  }
  return {nosound: true};
}

// ---------- MP3 쓰기 ----------
class Mp3 {
  constructor(ch, rate, k){ this.ch = ch; this.enc = new lamejs.Mp3Encoder(ch, rate, k); this.parts = []; this.bytes = 0; }
  push(planes){   // planes: Float32Array[] (원래 채널 수)
    const n = planes[0].length, L = new Int16Array(n), R = this.ch===2 ? new Int16Array(n) : null;
    const s = v=>v<-1 ? -32768 : v>1 ? 32767 : Math.round(v<0 ? v*32768 : v*32767);
    if(this.ch===1){ const m = planes.length>1; for(let i=0;i<n;i++) L[i] = s(m ? (planes[0][i]+planes[1][i])/2 : planes[0][i]); }
    else{ const p1 = planes[1] || planes[0]; for(let i=0;i<n;i++){ L[i] = s(planes[0][i]); R[i] = s(p1[i]); } }
    for(let i=0;i<n;i+=1152*16){ const o = this.ch===2 ? this.enc.encodeBuffer(L.subarray(i,i+1152*16), R.subarray(i,i+1152*16)) : this.enc.encodeBuffer(L.subarray(i,i+1152*16)); if(o.length){ this.parts.push(new Uint8Array(o)); this.bytes += o.length; } }
  }
  end(){ const o = this.enc.flush(); if(o.length) this.parts.push(new Uint8Array(o)); return new Blob(this.parts, {type:"audio/mpeg"}); }
}
const outCh = src=>mono() || src<2 ? 1 : 2;

// 길 1: WebCodecs 로 조금씩 풀기
async function viaCodecs(it, d){
  const codecs = [`mp4a.40.${d.aot===5||d.aot===29 ? d.aot : 2}`, "mp4a.40.2"];
  let conf = null;
  for(const codec of codecs){
    const c = {codec, sampleRate: d.rate || 44100, numberOfChannels: d.ch || 2, description: d.cfg};
    try{ if((await AudioDecoder.isConfigSupported(c)).supported){ conf = c; break; } }catch(_){ }
  }
  if(!conf) return false;
  let mp3 = null, err = null, lastT = 0;
  const dec = new AudioDecoder({
    output: a=>{
      try{
        if(!mp3){ if(!RATES.includes(a.sampleRate)) throw new Error("rate"); mp3 = new Mp3(outCh(a.numberOfChannels), a.sampleRate, kbps()); }
        const planes = [];
        for(let c=0;c<Math.min(2, a.numberOfChannels);c++){ const f = new Float32Array(a.numberOfFrames); a.copyTo(f, {planeIndex:c, format:"f32-planar"}); planes.push(f); }
        mp3.push(planes); lastT = a.timestamp/1e6;
      }catch(e){ err = e; }
      finally{ a.close(); }
    },
    error: e=>{ err = e; }
  });
  dec.configure(conf);
  const S = d.samples;
  for(let i=0;i<S.length;i++){
    if(err) break;
    const s = S[i], data = await d.R.read(s.off, s.size);
    dec.decode(new EncodedAudioChunk({type:"key", timestamp: Math.round(s.t*1e6), data}));
    if(dec.decodeQueueSize > 40 || i%200===0){
      while(dec.decodeQueueSize > 10 && !err) await new Promise(r=>setTimeout(r, 4));
      it.p = Math.min(0.99, (lastT || s.t) / (d.dur || 1)); paint(it);
      await pause();
    }
  }
  if(!err) await dec.flush().catch(e=>{ err = e; });
  try{ dec.close(); }catch(_){ }
  if(err || !mp3){ if(err && err.message==="rate") return false; if(!mp3) return false; throw err; }
  it.dur = d.dur; it.how = "빠른 방식";
  return mp3.end();
}
// 길 2: Web Audio 로 통째로 풀기
async function viaWebAudio(it){
  if(it.size > 700*1048576) throw new Error("이 파일은 너무 커서 이 브라우저에서 한 번에 풀 수 없습니다. 크롬·엣지에서 MP4·M4A 파일로 해 보세요.");
  const buf = await it.file.arrayBuffer();
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  let ab;
  try{ ab = await new Promise((ok, no)=>{ const p = new Ctx(2, 1, 44100).decodeAudioData(buf, ok, no); if(p && p.catch) p.catch(no); }); }
  catch(_){ throw new Error("소리를 읽지 못했습니다. 소리가 없는 영상이거나 이 브라우저가 못 여는 형식입니다."); }
  const planes = []; for(let c=0;c<Math.min(2, ab.numberOfChannels);c++) planes.push(ab.getChannelData(c));
  const mp3 = new Mp3(outCh(ab.numberOfChannels), ab.sampleRate, kbps()), n = ab.length, step = ab.sampleRate*5;
  for(let i=0;i<n;i+=step){ mp3.push(planes.map(p=>p.subarray(i, i+step))); it.p = Math.min(0.99, i/n); paint(it); await pause(); }
  it.dur = ab.duration; it.how = "";
  return mp3.end();
}
async function convert(it){
  it.state = "run"; it.p = 0; paint(it);
  try{
    await load(LAME, ()=>typeof window.lamejs==="object" || typeof window.lamejs==="function");
    let blob = false;
    const head = new Uint8Array(await it.file.slice(0, 12).arrayBuffer());
    if(window.AudioDecoder && typ(head, 4)==="ftyp"){
      const d = await demuxAudio(it.file);
      if(d && d.nosound) throw new Error("소리가 없는 영상입니다. 소리 트랙이 들어 있는지 확인하세요.");
      if(d && d.samples && d.samples.length) blob = await viaCodecs(it, d);
    }
    if(!blob) blob = await viaWebAudio(it);
    it.blob = blob; it.url = URL.createObjectURL(blob);
    it.out = (it.name.replace(/\.[^.]+$/, "") || "audio") + ".mp3"; it.state = "ok"; it.p = 1;
  }catch(e){ it.state = "err"; it.msg = e && e.message && /[가-힣]/.test(e.message) ? e.message : "MP3로 바꾸지 못했습니다. 손상된 파일이거나 이 브라우저가 못 여는 형식일 수 있습니다."; }
  paint(it);
}
async function pump(){
  if(running) return; running = true;
  for(let it; (it = items.find(x=>x.state==="wait")); ){
    $("m3Status").textContent = `${items.indexOf(it)+1} / ${items.length}개 바꾸는 중…`;
    await convert(it);
  }
  running = false;
  const ok = items.filter(x=>x.state==="ok");
  $("m3Status").textContent = items.length && !ok.length ? "바꾸지 못했습니다. 목록에 적힌 이유를 확인하세요." : items.length ? `${ok.length}개를 MP3로 바꿨습니다.${items.length>ok.length ? ` ${items.length-ok.length}개는 바꾸지 못했습니다.` : ""}` : "파일을 넣으면 바로 MP3로 바꿉니다.";
  draw();
}

// ---------- 화면 ----------
function row(it, i){
  const sub = it.state==="err" ? esc(it.msg)
    : it.state==="ok" ? `${hms(it.dur)} · ${mb(it.blob.size)} · 원본 ${mb(it.size)}${it.how ? " · " + it.how : ""}`
    : it.state==="run" ? `바꾸는 중… ${Math.round((it.p||0)*100)}%` : `기다리는 중 · ${mb(it.size)}`;
  return `<div class="hitem${it.state==="err" ? " bad" : it.state==="ok" ? "" : " wait"}" data-i="${i}"><div class="hthumb m3ic" aria-hidden="true">♪</div><div><b>${esc(it.state==="ok" ? it.out : it.name)}</b><span>${sub}</span>${it.state==="run" ? `<div class="obar"><i style="width:${Math.round((it.p||0)*100)}%"></i></div>` : ""}${it.state==="ok" ? `<audio controls preload="none" src="${it.url}"></audio>` : ""}</div>${it.state==="ok" ? `<a class="ghost" href="${it.url}" download="${esc(it.out)}" data-ev="tool-done:/tools/mp4-to-mp3/">내려받기</a>` : ""}</div>`;
}
let lastPaint = 0;
function paint(it){
  const now = performance.now(); if(it.state==="run" && now-lastPaint < 150) return; lastPaint = now;
  const i = items.indexOf(it), el = document.querySelector(`#m3List [data-i="${i}"]`);
  if(el) el.outerHTML = row(it, i); else draw();
  syncBtns();
}
function syncBtns(){
  const ok = items.filter(x=>x.state==="ok").length;
  $("m3Zip").disabled = ok<2 || running; $("m3Zip").hidden = items.length<2;
  $("m3Clear").hidden = !items.length;
}
function draw(){ $("m3List").innerHTML = items.map(row).join(""); syncBtns(); }
function add(list){
  let bad = 0;
  for(const f of list){
    if(!f) continue;
    if(!(/^(audio|video)\//.test(f.type||"") || /\.(mp4|m4v|mov|m4a|aac|wav|wave|ogg|oga|opus|webm|weba|mp3|3gp|flac|mkv)$/i.test(f.name||""))){ bad++; continue; }
    if(items.length >= MAX){ toast(`한 번에 ${MAX}개까지 바꿀 수 있습니다`); break; }
    items.push({file:f, name:f.name || `녹음${items.length+1}.m4a`, size:f.size, state:"wait"});
  }
  if(bad) toast("영상·소리 파일이 아닌 것은 뺐습니다");
  draw(); pump();
}
$("m3File").addEventListener("change", e=>{ add(e.target.files); e.target.value = ""; });
const drop = $("m3Drop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>add(e.dataTransfer.files));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("m3File").click(); } });
const est = ()=>{ $("m3Est").textContent = `1분에 약 ${(kbps()*60/8/1024).toFixed(1)}MB입니다. ${kbps()===128 ? "말소리·음악 모두 충분한 음질입니다" : kbps()===192 ? "음악을 조금 더 좋게 들을 때 고릅니다" : "가장 좋은 음질이고 파일도 가장 큽니다"}${mono() ? " · 모노는 같은 용량에서 말소리가 더 깨끗합니다" : ""}.`; };
document.querySelectorAll("input[name=m3Rate]").forEach(r=>r.addEventListener("change", est));
$("m3Mono").addEventListener("change", est);
$("m3Clear").addEventListener("click", ()=>{ if(running) return toast("바꾸는 중에는 지울 수 없습니다"); items.forEach(it=>it.url && URL.revokeObjectURL(it.url)); items.length = 0; $("m3Status").textContent = "파일을 넣으면 바로 MP3로 바꿉니다."; draw(); });
$("m3Zip").addEventListener("click", async ()=>{
  const ok = items.filter(it=>it.state==="ok"); if(!ok.length) return;
  $("m3Zip").disabled = true; $("m3Status").textContent = "ZIP 파일을 만드는 중입니다…";
  try{
    await load(ZIP, ()=>typeof window.JSZip==="function");
    const z = new JSZip(), used = {};
    ok.forEach(it=>{ let n = it.out, k = 2; while(used[n]) n = it.out.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, it.blob, {compression:"STORE"}); });
    const b = await z.generateAsync({type:"blob"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "MP3변환.zip"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
    $("m3Status").textContent = `${ok.length}개를 ZIP으로 내려받았습니다.`;
  }catch(_){ $("m3Status").textContent = "ZIP 파일을 만들지 못했습니다. 하나씩 내려받아 주세요."; }
  finally{ syncBtns(); }
});
if(location.hash.startsWith("#bot")) window.__m3 = {items:()=>items.map(x=>({name:x.name, state:x.state, out:x.out, dur:x.dur, size:x.blob&&x.blob.size, how:x.how, msg:x.msg})), running:()=>running, blob:i=>items[i].blob};
est(); draw();
})();
