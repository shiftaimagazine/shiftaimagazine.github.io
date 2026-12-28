// SHIFT AI 무료 도구 — GIF → MP4 변환(움짤을 가벼운 동영상으로).
// GIF 는 이 파일 안의 GIF 풀개(LZW)로 장면마다 푼다(투명 · 겹치기 방식 · 지역 색표 · 격행 포함, 장면 시간은 GIF 에 적힌 그대로).
// 풀어 낸 장면은 브라우저 내장 WebCodecs(VideoEncoder, H.264)로 압축해 이 파일 안의 MP4 쓰개로 묶는다(video-trim.js 와 같은 방식, 라이브러리 없음).
// WebCodecs 가 없거나 H.264 압축을 못 하면 MediaRecorder(MP4 · H.264)로 장면 시간만큼 실시간 녹화한다. 파일은 이 브라우저 밖으로 나가지 않는다.
(function(){
"use strict";
const $ = id=>document.getElementById(id);
if(!$("gmDrop")) return;
const MAXF = 20, MAXB = 100*1024*1024, MAXFRAMES = 3000, ZIP = "/lib/jszip/jszip.min.js", GIFENC = "/lib/gifenc/gifenc.js";
const esc = s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const mb = n=>n>=1048576 ? (n/1048576).toFixed(1)+"MB" : Math.max(1,Math.round(n/1024))+"KB";
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const val = n=>document.querySelector(`input[name=${n}]:checked`).value;
let toastT; const toast = m=>{ const t=$("toast"); if(!t) return; t.textContent=m; t.classList.add("on"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),2600); };
const script = (src, test)=> test() ? Promise.resolve() : new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("프로그램을 받지 못했습니다. 새로 고침해 주세요.")); document.head.appendChild(s); });

// =====================================================================
// GIF 풀기
// =====================================================================
function parseGif(u8){
  const s3 = String.fromCharCode(u8[0], u8[1], u8[2]);
  if(u8.length < 14 || s3!=="GIF") throw new Error("GIF 파일이 아닙니다(이름만 .gif일 수 있어요).");
  const u16 = o=>u8[o] | (u8[o+1]<<8);
  const W = u16(6), H = u16(8), f = u8[10]; let p = 13, gct = null;
  if(f & 0x80){ const n = 3 << ((f & 7) + 1); gct = u8.subarray(p, p+n); p += n; }
  const skipSub = ()=>{ while(p < u8.length){ const n = u8[p++]; if(!n) break; p += n; } };
  const frames = []; let gce = null;
  while(p < u8.length){
    const b = u8[p++];
    if(b===0x3B) break;   // 끝
    if(b===0x21){         // 확장 블록
      const label = u8[p++];
      if(label===0xF9 && u8[p] >= 4){ const pk = u8[p+1]; gce = {disp:(pk>>2)&7, trans:(pk & 1) ? u8[p+4] : -1, delay:u16(p+2)}; p += u8[p] + 1; skipSub(); }
      else skipSub();
    } else if(b===0x2C){  // 그림
      if(p + 9 > u8.length) break;
      const x = u16(p), y = u16(p+2), w = u16(p+4), h = u16(p+6), pk = u8[p+8]; p += 9;
      let lct = null; if(pk & 0x80){ const n = 3 << ((pk & 7) + 1); lct = u8.subarray(p, p+n); p += n; }
      const minCode = u8[p++], parts = []; let len = 0;
      while(p < u8.length){ const n = u8[p++]; if(!n) break; parts.push(u8.subarray(p, p+n)); len += n; p += n; }
      const data = new Uint8Array(len); let o = 0; parts.forEach(q=>{ data.set(q, o); o += q.length; });
      frames.push({x, y, w, h, lct, inter: !!(pk & 0x40), minCode, data, disp: gce ? gce.disp : 0, trans: gce ? gce.trans : -1,
        delay: gce ? gce.delay : 0});
      gce = null;
      if(frames.length >= MAXFRAMES) break;
    } else break;           // 알 수 없는 블록 → 여기까지만
  }
  if(!W || !H || !frames.length) throw new Error("GIF에서 장면을 찾지 못했습니다. 손상된 파일일 수 있습니다.");
  // 브라우저처럼: 0.01초 이하로 적힌 장면은 0.1초로 보여 준다
  frames.forEach(fr=>{ fr.ms = fr.delay <= 1 ? 100 : fr.delay * 10; });
  return {W, H, gct, frames, ms: frames.reduce((a, fr)=>a + fr.ms, 0)};
}
// LZW 풀기 → 색 번호 배열(가로 × 세로)
function lzw(minCode, data, npix){
  const out = new Uint8Array(npix), clear = 1 << minCode, eoi = clear + 1;
  const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  for(let i=0;i<clear;i++) suffix[i] = i;
  let size = minCode + 1, mask = (1 << size) - 1, next = eoi + 1, old = -1, first = 0, cur = 0, bits = 0, dp = 0, op = 0;
  while(op < npix){
    while(bits < size){ if(dp >= data.length) return out; cur |= data[dp++] << bits; bits += 8; }
    let code = cur & mask; cur >>>= size; bits -= size;
    if(code===clear){ size = minCode + 1; mask = (1 << size) - 1; next = eoi + 1; old = -1; continue; }
    if(code===eoi) break;
    if(old===-1){ if(code >= clear) break; out[op++] = suffix[code]; old = first = code; continue; }
    const inCode = code; let sp = 0;
    if(code >= next){ if(code > next) break; stack[sp++] = first; code = old; }
    while(code >= clear){ stack[sp++] = suffix[code]; code = prefix[code]; }
    first = suffix[code]; stack[sp++] = first;
    while(sp && op < npix) out[op++] = stack[--sp];
    if(next < 4096){ prefix[next] = old; suffix[next] = first; next++; if(!(next & mask) && next < 4096){ size++; mask = (1 << size) - 1; } }
    old = inCode;
  }
  return out;
}
// 장면을 차례대로 겹쳐 그리기(겹치기 방식 0·1 그대로 둠 · 2 배경으로 지움 · 3 앞 화면으로 되돌림). draw(rgba, i) 를 장면마다 부른다
async function* compose(G){
  const {W, H} = G, screen = new Uint8ClampedArray(W * H * 4);
  let saved = null;
  for(let i=0;i<G.frames.length;i++){
    const fr = G.frames[i], pal = fr.lct || G.gct;
    if(fr.disp===3) saved = screen.slice();
    if(pal && fr.w && fr.h){
      const idx = lzw(fr.minCode, fr.data, fr.w * fr.h), np = pal.length / 3;
      // 격행(interlace): 8칸마다 0줄 → 4줄 → 2줄 → 1줄 차례로 저장돼 있다
      const rowOf = fr.inter ? (()=>{ const m = new Int32Array(fr.h); let r = 0; for(const [st, stp] of [[0,8],[4,8],[2,4],[1,2]]) for(let y=st;y<fr.h;y+=stp) m[r++] = y; return m; })() : null;
      for(let r=0;r<fr.h;r++){
        const yy = fr.y + (rowOf ? rowOf[r] : r); if(yy >= H) continue;
        for(let c=0;c<fr.w;c++){
          const xx = fr.x + c; if(xx >= W) continue;
          const k = idx[r * fr.w + c]; if(k===fr.trans || k >= np) continue;
          const o = (yy * W + xx) * 4; screen[o] = pal[k*3]; screen[o+1] = pal[k*3+1]; screen[o+2] = pal[k*3+2]; screen[o+3] = 255;
        }
      }
    }
    yield {rgba: screen, ms: fr.ms, i};
    if(fr.disp===2){ for(let y=fr.y;y<Math.min(H, fr.y+fr.h);y++) screen.fill(0, (y*W + fr.x)*4, (y*W + Math.min(W, fr.x+fr.w))*4); }
    else if(fr.disp===3 && saved){ screen.set(saved); }
    if(i % 20===19) await sleep(0);
  }
}

// =====================================================================
// MP4 쓰기(ftyp + moov + mdat, moov 앞쪽) — video-trim.js 의 쓰개에서 영상 한 줄만 쓰도록 줄임
// =====================================================================
class Wr { constructor(){ this.p = []; this.n = 0; }
  u8(v){ this.p.push(Uint8Array.of(v&255)); this.n += 1; return this; }
  u16(v){ this.p.push(Uint8Array.of(v>>8&255, v&255)); this.n += 2; return this; }
  u32(v){ this.p.push(Uint8Array.of(v>>>24&255, v>>>16&255, v>>>8&255, v&255)); this.n += 4; return this; }
  str(s){ for(const c of s) this.u8(c.charCodeAt(0)); return this; }
  bytes(b){ this.p.push(b); this.n += b.length; return this; }
  zero(k){ this.p.push(new Uint8Array(k)); this.n += k; return this; }
  out(){ const o = new Uint8Array(this.n); let i = 0; for(const x of this.p){ o.set(x,i); i += x.length; } return o; } }
const box = (t, ...parts)=>{ const w = new Wr(); let len = 8; parts.forEach(p=>len += p.length); w.u32(len).str(t); parts.forEach(p=>w.bytes(p)); return w.out(); };
const full = (t, v, f, ...parts)=>box(t, new Wr().u8(v).u8(f>>16).u16(f&65535).out(), ...parts);
const IDENT = new Wr().u32(0x10000).u32(0).u32(0).u32(0).u32(0x10000).u32(0).u32(0).u32(0).u32(0x40000000).out();
const tbl = (rows, fn)=>{ const x = new Wr().u32(rows.length); rows.forEach(r=>fn(x, r)); return x.out(); };
function runs(arr){ const r = []; for(const v of arr){ if(r.length && r[r.length-1][1]===v) r[r.length-1][0]++; else r.push([1,v]); } return r; }
function mux(t){   // t: {w, h, avcC, ts, deltas, keys, data:[Uint8Array]}
  const mvTs = 1000, dur = t.deltas.reduce((a,d)=>a+d, 0), durMv = Math.round(dur / t.ts * mvTs);
  const sizes = t.data.map(d=>d.length), total = sizes.reduce((a,s)=>a+s, 0);
  const ftyp = box("ftyp", new Wr().str("isom").u32(512).str("isomiso2avc1mp41").out());
  const entry = box("avc1", new Wr().zero(6).u16(1).zero(16).u16(t.w).u16(t.h).u32(0x480000).u32(0x480000).u32(0).u16(1).zero(32).u16(0x18).u16(0xffff).out(), box("avcC", t.avcC));
  const build = base=>{
    const offs = []; let o = base; sizes.forEach(s=>{ offs.push(o); o += s; });
    const tkhd = full("tkhd", 0, 3, new Wr().u32(0).u32(0).u32(1).u32(0).u32(durMv).zero(8).u16(0).u16(0).u16(0).u16(0).bytes(IDENT).u32(t.w<<16).u32(t.h<<16).out());
    const mdhd = full("mdhd", 0, 0, new Wr().u32(0).u32(0).u32(t.ts).u32(dur).u16(0x55c4).u16(0).out());
    const hdlr = full("hdlr", 0, 0, new Wr().u32(0).str("vide").zero(12).str("VideoHandler").u8(0).out());
    const stts = full("stts", 0, 0, tbl(runs(t.deltas), (x,[c,d])=>x.u32(c).u32(d)));
    const ks = []; t.keys.forEach((k,i)=>{ if(k) ks.push(i+1); });
    const stss = ks.length < t.keys.length ? full("stss", 0, 0, tbl(ks, (x,v)=>x.u32(v))) : new Uint8Array(0);
    const stsc = full("stsc", 0, 0, new Wr().u32(1).u32(1).u32(1).u32(1).out());
    const stsz = full("stsz", 0, 0, new Wr().u32(0).u32(sizes.length).bytes(tbl(sizes, (x,s)=>x.u32(s)).subarray(4)).out());
    const stco = full("stco", 0, 0, tbl(offs, (x,v)=>x.u32(v)));
    const stbl = box("stbl", full("stsd", 0, 0, new Wr().u32(1).out(), entry), stts, stss, stsc, stsz, stco);
    const minf = box("minf", full("vmhd", 0, 1, new Wr().zero(8).out()), box("dinf", full("dref", 0, 0, new Wr().u32(1).out(), full("url ", 0, 1))), stbl);
    const mvhd = full("mvhd", 0, 0, new Wr().u32(0).u32(0).u32(mvTs).u32(durMv).u32(0x10000).u16(0x100).zero(10).bytes(IDENT).zero(24).u32(2).out());
    return box("moov", mvhd, box("trak", tkhd, box("mdia", mdhd, hdlr, minf)));
  };
  let moov = build(0); moov = build(ftyp.length + moov.length + 8);
  return new Blob([ftyp, moov, new Wr().u32(total + 8).str("mdat").out(), ...t.data], {type:"video/mp4"});
}

// =====================================================================
// 압축
// =====================================================================
const LV = [[3.0,1620,40500,0x1e],[3.1,3600,108000,0x1f],[3.2,5120,216000,0x20],[4.0,8192,245760,0x28],[4.2,8704,522240,0x2a],[5.0,22080,589824,0x32],[5.1,36864,983040,0x33]];
async function pickEncoder(w, h, fps, bitrate){
  if(typeof VideoEncoder==="undefined") return null;
  const mbs = Math.ceil(w/16)*Math.ceil(h/16), lv = LV.find(l=>l[1]>=mbs && l[2]>=mbs*fps) || LV[LV.length-1];
  // 기본(4200)부터: B 프레임이 없어 장면 순서 = 저장 순서
  for(const p of ["4200","4d00","6400"]){ const cfg = {codec:`avc1.${p}${lv[3].toString(16)}`, width:w, height:h, bitrate, framerate:fps, latencyMode:"quality", avc:{format:"avc"}};
    try{ const s = await VideoEncoder.isConfigSupported(cfg); if(s.supported) return cfg; }catch(_){} }
  return null;
}
// 출력 크기: H.264 는 짝수 크기만 받는다. 아주 작은 움짤(긴 쪽 200 미만)은 정수배로 키워 또렷하게, 큰 것은 긴 쪽 1920 까지
function outSize(W, H){
  let k = 1; const L = Math.max(W, H);
  if(L < 200) k = Math.min(4, Math.ceil(200 / L)); else if(L > 1920) k = 1920 / L;
  return {w: Math.max(16, Math.round(W*k/2)*2), h: Math.max(16, Math.round(H*k/2)*2), k};
}
function painter(G, o){
  const {w, h, k} = outSize(G.W, G.H);
  const src = document.createElement("canvas"); src.width = G.W; src.height = G.H;
  const sx = src.getContext("2d"), img = sx.createImageData(G.W, G.H);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const cx = cv.getContext("2d", {alpha:false});
  cx.imageSmoothingEnabled = !(k >= 2 && Number.isInteger(k)); cx.imageSmoothingQuality = "high";
  return {w, h, cv, paint(rgba){ img.data.set(rgba); sx.putImageData(img, 0, 0); cx.fillStyle = o.bg; cx.fillRect(0, 0, w, h); cx.drawImage(src, 0, 0, w, h); }};
}
const repeats = (G, mode)=>mode==="3" ? 3 : mode==="10s" ? Math.max(1, Math.min(200, Math.ceil(10000 / Math.max(1, G.ms)))) : 1;
async function encodeWC(G, o, cfg, P, onp){
  const ts = 90000, out = {data:[], keys:[], t:[], desc:null}; let err = null;
  const enc = new VideoEncoder({output:(c, meta)=>{ const d = new Uint8Array(c.byteLength); c.copyTo(d); out.data.push(d); out.keys.push(c.type==="key"); out.t.push(c.timestamp);
      const dc = meta && meta.decoderConfig && meta.decoderConfig.description;
      if(dc && !out.desc) out.desc = new Uint8Array(dc instanceof ArrayBuffer ? dc : dc.buffer.slice(dc.byteOffset, dc.byteOffset + dc.byteLength)); }, error:e=>err = e});
  enc.configure(cfg);
  const rep = repeats(G, o.loop), total = G.frames.length * rep;
  let t = 0, n = 0, lastKey = -1e9;
  for(let r=0;r<rep;r++){
    for await (const f of compose(G)){
      if(err || o.ctl.stop) break;
      P.paint(f.rgba);
      const key = t - lastKey >= 2000 || n===0; if(key) lastKey = t;
      const vf = new VideoFrame(P.cv, {timestamp: Math.round(t*1000), duration: Math.round(f.ms*1000)});
      try{ enc.encode(vf, {keyFrame:key}); }catch(e){ err = e; } vf.close();
      t += f.ms; n++;
      while(enc.encodeQueueSize > 6 && !err) await sleep(2);
      if(n % 4===0) onp(n / total);
    }
    if(err || o.ctl.stop) break;
  }
  if(!err && !o.ctl.stop) await enc.flush().catch(e=>err = e);
  try{ enc.close(); }catch(_){}
  if(o.ctl.stop) throw new Error("stop");
  if(err || !out.desc || !out.data.length || out.t.some((v,i)=>i && v <= out.t[i-1])) throw new Error("encode");
  // 장면 시간은 압축기가 돌려준 시각으로 다시 맞춘다(빠진 장면이 있어도 길이가 그대로)
  const end = Math.round(t*1000), dl = out.t.map((v,i)=>Math.max(1, Math.round(((i < out.t.length-1 ? out.t[i+1] : end) - v) * ts / 1e6)));
  return {blob: mux({w: P.w, h: P.h, avcC: out.desc, ts, deltas: dl, keys: out.keys, data: out.data}), ms: t, frames: out.data.length};
}
// 대체: 캔버스를 장면 시간만큼 보여 주며 녹화(MP4 · H.264 를 받는 브라우저만)
async function encodeRec(G, o, P, onp){
  const types = ["video/mp4;codecs=avc1.42E01F", "video/mp4;codecs=avc1", "video/mp4"];
  const mime = window.MediaRecorder && types.find(t=>MediaRecorder.isTypeSupported(t));
  if(!mime || !P.cv.captureStream) throw new Error("support");
  const st = P.cv.captureStream(30), rec = new MediaRecorder(st, {mimeType: mime, videoBitsPerSecond: o.bitrate}), parts = [];
  rec.ondataavailable = e=>{ if(e.data && e.data.size) parts.push(e.data); };
  const done = new Promise(ok=>rec.onstop = ok);
  const rep = repeats(G, o.loop), total = G.ms * rep; let t = 0;
  for await (const f of compose(G)){ P.paint(f.rgba); break; }
  rec.start(250);
  for(let r=0;r<rep && !o.ctl.stop;r++){
    for await (const f of compose(G)){ if(o.ctl.stop) break; P.paint(f.rgba); await sleep(f.ms); t += f.ms; onp(t / total); }
  }
  rec.stop(); st.getTracks().forEach(x=>x.stop()); await done;
  if(o.ctl.stop) throw new Error("stop");
  const blob = new Blob(parts, {type: mime.split(";")[0]});
  if(!blob.size) throw new Error("encode");
  return {blob, ms: t, frames: G.frames.length * rep, rec: true};
}
async function convert(f, onp){
  const u8 = new Uint8Array(await f.file.arrayBuffer());
  const G = parseGif(u8);
  const o = {bg: val("gmBg")==="black" ? "#000000" : "#ffffff", loop: val("gmLoop"), ctl: f.ctl};
  const P = painter(G, o), fps = Math.max(1, Math.min(60, Math.round(1000 * G.frames.length / Math.max(1, G.ms))));
  // 장면 하나에 화소당 0.12비트(움짤은 색이 256개뿐이라 이 정도면 또렷하다) · 최소 0.3Mbps · 최대 6Mbps
  o.bitrate = Math.round(Math.min(6e6, Math.max(3e5, P.w * P.h * Math.max(5, fps) * 0.12)));
  const cfg = await pickEncoder(P.w, P.h, fps, o.bitrate);
  const r = cfg ? await encodeWC(G, o, cfg, P, onp) : await encodeRec(G, o, P, onp);
  r.w = P.w; r.h = P.h; r.gifW = G.W; r.gifH = G.H; r.gifFrames = G.frames.length; r.cut = G.frames.length >= MAXFRAMES;
  return r;
}

// =====================================================================
// 화면
// =====================================================================
const files = [];   // {file, name, size, out:{blob,url,name,ms,w,h,...}, err, pct, ctl}
let gen = 0, busy = false;
async function runAll(){
  const my = ++gen; busy = true; draw();
  for(const f of files){
    if(my!==gen) return;
    if(f.out || f.err) continue;
    f.ctl = {stop:false}; f.pct = 0; draw();
    let lastDraw = 0;
    try{
      const r = await convert(f, p=>{ f.pct = p; const now = performance.now(); if(now - lastDraw > 150){ lastDraw = now; drawPct(f); } });
      if(my!==gen) return;
      r.name = (f.name.replace(/\.[^.]+$/,"") || "gif") + ".mp4";
      r.url = URL.createObjectURL(r.blob); f.out = r;
    }catch(e){
      if(my!==gen || (e && e.message==="stop")) return;
      f.err = e && e.message==="support" ? "이 브라우저는 MP4 만들기를 지원하지 않습니다. 크롬·엣지·사파리 최신판에서 열어 주세요."
        : e && e.message==="encode" ? "MP4로 압축하지 못했습니다. 크롬·엣지 최신판에서 다시 해 보세요."
        : (e && e.message) || "바꾸지 못했습니다.";
    }
    draw();
  }
  if(my!==gen) return;
  busy = false; draw();
}
const stopAll = ()=>{ files.forEach(f=>{ if(f.ctl) f.ctl.stop = true; }); };
const reset = ()=>{ stopAll(); files.forEach(f=>{ if(f.out) URL.revokeObjectURL(f.out.url); f.out = null; if(f.err && !f.hard) f.err = null; }); };
let rt; const rerun = ()=>{ clearTimeout(rt); rt = setTimeout(()=>{ reset(); runAll(); }, 150); };
const sec = ms=>(ms/1000).toFixed(ms < 10000 ? 1 : 0) + "초";
function line(f){
  const o = f.out, cut = Math.round((1 - o.blob.size / f.size) * 100);
  const save = cut >= 1 ? ` · <em class="gmsave">${cut}% 작아짐</em>` : " · MP4가 GIF보다 큼";
  return `GIF ${mb(f.size)} → MP4 ${mb(o.blob.size)}${save} · ${sec(o.ms)} · ${o.w}×${o.h}${o.rec ? " · 실시간 녹화로 만듦" : ""}${o.cut ? ` · 장면이 많아 앞 ${MAXFRAMES}장만` : ""}`;
}
function drawPct(f){ const el = document.querySelector(`[data-gm="${files.indexOf(f)}"] span`); if(el) el.textContent = `MP4로 바꾸는 중… ${Math.round((f.pct||0)*100)}%`; }
function draw(){
  $("gmList").innerHTML = files.map((f, i)=>{
    if(f.err) return `<div class="hitem bad"><div class="hthumb gmic">!</div><div><b>${esc(f.name)}</b><span>${esc(f.err)}</span></div></div>`;
    if(!f.out) return `<div class="hitem wait" data-gm="${i}"><div class="hthumb gmic">GIF</div><div><b>${esc(f.name)}</b><span>${f.ctl && busy ? `MP4로 바꾸는 중… ${Math.round((f.pct||0)*100)}%` : "기다리는 중"}</span></div></div>`;
    const o = f.out;
    return `<div class="hitem gmitem"><video class="hthumb" src="${o.url}" muted loop autoplay playsinline aria-label="${esc(o.name)} 미리 보기"></video><div><b>${esc(o.name)}</b><span>${line(f)}</span></div><a class="ghost" href="${o.url}" download="${esc(o.name)}" data-ev="tool-done:/tools/gif-to-mp4/">내려받기</a></div>`;
  }).join("");
  const n = files.filter(f=>f.out).length;
  $("gmZip").hidden = n < 2; $("gmZip").disabled = busy; $("gmZip").textContent = `${n}개 모두 ZIP으로 내려받기`;
  $("gmClear").hidden = !files.length;
  const big = files.filter(f=>f.out).reduce((a,f)=>[a[0]+f.size, a[1]+f.out.blob.size], [0,0]);
  $("gmStatus").textContent = !files.length ? "GIF를 넣으면 바로 MP4로 바꿉니다." : busy ? "MP4로 바꾸는 중…" : n ? `${n}개를 MP4로 바꿨습니다 · 모두 ${mb(big[0])} → ${mb(big[1])}` : files.every(f=>f.err) ? "바꾸지 못했습니다. 목록에 적힌 이유를 확인하세요." : "";
}
function add(list){
  let bad = 0;
  for(const f of list){
    if(!f) continue;
    if(!/\.gif$/i.test(f.name||"") && f.type!=="image/gif"){ bad++; continue; }
    if(files.length >= MAXF){ toast(`한 번에 ${MAXF}개까지 넣을 수 있습니다`); break; }
    const it = {file:f, name:f.name || "움짤.gif", size:f.size};
    if(f.size > MAXB){ it.err = "파일이 너무 큽니다(100MB까지)."; it.hard = 1; }
    files.push(it);
  }
  if(bad) toast("GIF 파일만 넣을 수 있습니다. 동영상을 GIF로 바꾸려면 '동영상 GIF 만들기'를 쓰세요.");
  if(!busy) runAll(); else draw();
}
$("gmFile").addEventListener("change", e=>{ add(e.target.files); e.target.value = ""; });
const drop = $("gmDrop");
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.add("on"); }));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev, e=>{ e.preventDefault(); drop.classList.remove("on"); }));
drop.addEventListener("drop", e=>add(e.dataTransfer.files));
drop.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); $("gmFile").click(); } });
["gmBg","gmLoop"].forEach(n=>document.querySelectorAll(`input[name=${n}]`).forEach(r=>r.addEventListener("change", rerun)));
$("gmClear").addEventListener("click", ()=>{ gen++; busy = false; reset(); files.length = 0; draw(); });
$("gmZip").addEventListener("click", async ()=>{
  const outs = files.filter(f=>f.out).map(f=>f.out); if(!outs.length) return;
  $("gmZip").disabled = true;
  try{
    await script(ZIP, ()=>!!window.JSZip); const z = new window.JSZip(), used = {};
    outs.forEach(o=>{ let n = o.name, k = 2; while(used[n]) n = o.name.replace(/(\.\w+)$/, `-${k++}$1`); used[n] = 1; z.file(n, o.blob); });
    const b = await z.generateAsync({type:"blob"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "MP4변환.zip"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
  }catch(_){ toast("ZIP 파일을 만들지 못했습니다. 하나씩 내려받아 주세요."); }
  finally{ draw(); }
});
// 견본: 노을 하늘(그라데이션) 위로 공이 튀는 3초짜리 움짤을 이 자리에서 만들어 넣는다(gifenc, MIT). 사진처럼 색이 많은 흔한 움짤
$("gmSample").addEventListener("click", async ()=>{
  try{
    await script(GIFENC, ()=>!!window.gifenc);
    const {GIFEncoder, quantize, applyPalette} = window.gifenc, W = 400, H = 240, N = 30, g = GIFEncoder();
    const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", {willReadFrequently:true});
    for(let i=0;i<N;i++){
      const t = i/N, sky = x.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#2B2F77"); sky.addColorStop(0.55, "#E86F68"); sky.addColorStop(1, "#FFC872");
      x.fillStyle = sky; x.fillRect(0, 0, W, H);
      x.fillStyle = "rgba(255,240,200,.85)"; x.beginPath(); x.arc(310, 150, 34, 0, Math.PI*2); x.fill();
      x.fillStyle = "#1B1D24"; x.fillRect(0, 206, W, 34);
      const bx = 40 + t*320, by = 188 - Math.abs(Math.sin(t*Math.PI*3)) * 130, rg = x.createRadialGradient(bx-6, by-8, 2, bx, by, 18);
      rg.addColorStop(0, "#F4FFB0"); rg.addColorStop(1, "#7FB800"); x.fillStyle = rg; x.beginPath(); x.arc(bx, by, 18, 0, Math.PI*2); x.fill();
      const d = x.getImageData(0, 0, W, H).data, pal = quantize(d, 256), idx = applyPalette(d, pal);
      g.writeFrame(idx, W, H, {palette: pal, delay: 100, repeat: 0});
    }
    g.finish();
    add([new File([g.bytes()], "노을공-견본.gif", {type:"image/gif"})]);
  }catch(e){ toast(e.message || "견본을 만들지 못했습니다"); }
});
if(typeof VideoEncoder==="undefined") $("gmHint").textContent = "이 브라우저는 빠른 영상 압축(WebCodecs)을 지원하지 않아 움짤 길이만큼 실시간으로 녹화해 만듭니다. 크롬·엣지·사파리 최신판이면 훨씬 빠릅니다.";
if(location.hash.startsWith("#bot")) window.__gm = {files:()=>files.map(f=>({name:f.name, size:f.size, err:f.err, out: f.out && {name:f.out.name, size:f.out.blob.size, ms:f.out.ms, w:f.out.w, h:f.out.h, frames:f.out.frames, rec:!!f.out.rec}})), busy:()=>busy, blob:i=>files[i].out.blob, parse:u8=>parseGif(u8)};
draw();
})();
