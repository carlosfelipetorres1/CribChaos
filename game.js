(function(){
'use strict';
const $ = id => document.getElementById(id);
const rand = (a,b) => a + Math.random()*(b-a);
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const pick = a => a[(Math.random()*a.length)|0];

// ---------- canvas (low-res, scaled up with crisp pixels) ----------
// Layout depends on orientation: landscape (tablet/desktop) is 384x288; portrait (phones) is 216 wide and as tall
// as the screen allows, with a taller wall for a 2-row HUD and a 2-row tray of bigger buttons.
let PORTRAIT = false, W = 384, H = 288, WALL = 36, TRAY_Y = 248, AREA_TOP = 40, AREA_BOT = 246;
let SZ = 34, IS = 2, NEED_Y = 268, MOM_Y = 150;   // slot size, icon scale, row of need slots, where Mom stands
let laidOut = false;
const CRIB_W = 32, CRIB_H = 44;
const MAX_BABIES = 12;
const cv = $('game'), mainCtx = cv.getContext('2d');
mainCtx.imageSmoothingEnabled = false;
let ctx = mainCtx;   // drawing target: swapped to the crib buffer while a crib is drawn
// Each crib (and its bubble) is drawn at 1x into this buffer, then blown up with nearest-neighbour
// so the babies can be 2x / 1.5x while the pixels stay crisp. OX/OY = crib's top-left inside the buffer.
const OX = 24, OY = 22, BW = 80, BH = 74;
const buf = document.createElement('canvas'); buf.width = BW; buf.height = BH;
const bctx = buf.getContext('2d'); bctx.imageSmoothingEnabled = false;
const wrap = $('wrap');

function applyLayout(portrait, nW, nH){
  PORTRAIT = portrait; W = nW; H = nH; laidOut = true;
  if(portrait){
    WALL = 50; TRAY_Y = H - 110; AREA_TOP = 54; AREA_BOT = TRAY_Y - 2; SZ = 46; IS = 3; NEED_Y = H - 82;
    const py = H - 30;
    POWERS[0].x = W/2 - 60; POWERS[1].x = W/2; POWERS[2].x = W/2 + 60; POWERS.forEach(P=>P.y = py);
  }else{
    WALL = 36; TRAY_Y = 248; AREA_TOP = 40; AREA_BOT = 246; SZ = 34; IS = 2; NEED_Y = 268;
    POWERS[0].x = 20; POWERS[1].x = 57; POWERS[2].x = 344; POWERS.forEach(P=>P.y = NEED_Y);
  }
  MOM_Y = Math.round((AREA_TOP + AREA_BOT) / 2);
  cv.width = W; cv.height = H; mainCtx.imageSmoothingEnabled = false;
  bg.width = W; bg.height = H; drawRoom();
  document.body.classList.toggle('portrait', portrait);
  document.documentElement.style.setProperty('--pw', Math.min(250, W - 12));
  drag = null; hover = null;
  if(babies.length) layout(true);
}
function resize(){
  // Use the visible area (phone browsers hide part of the layout viewport under their toolbars),
  // and keep a margin at the bottom so nothing sits under the browser's bottom bar or home indicator.
  const vv = window.visualViewport;
  const iw = vv ? vv.width : innerWidth;
  const portrait = (vv ? vv.height : innerHeight) > iw * 1.15;
  const ih = (vv ? vv.height : innerHeight) - (portrait ? 24 : 0);
  const nW = portrait ? 216 : 384;
  const nH = portrait ? clamp(Math.round(216 * (ih - 16) / (iw - 16)), 360, 480) : 288;
  if(!laidOut || portrait !== PORTRAIT || nW !== W || nH !== H) applyLayout(portrait, nW, nH);
  const dpr = window.devicePixelRatio || 1;
  let s = Math.min((iw - 16) / W, (ih - 16) / H);
  s = Math.max(0.5, Math.floor(s * dpr * 2) / (dpr * 2));   // snap so device pixels stay even
  wrap.style.width = W*s + 'px'; wrap.style.height = H*s + 'px';
  document.documentElement.style.setProperty('--s', s);
}
addEventListener('resize', resize);
if(window.visualViewport) visualViewport.addEventListener('resize', resize);

// ---------- saved state ----------
const KEY = 'crib-chaos-v1';
let saved = {};
try{ saved = JSON.parse(localStorage.getItem(KEY)) || {}; }catch(e){}
let best = saved.best || 0, muted = !!saved.muted;
function save(){ try{ localStorage.setItem(KEY, JSON.stringify({best, muted})); }catch(e){} }

// ---------- sound (synthesised, no files) ----------
let actx = null, master = null, noiseBuf = null;
function unlockAudio(){
  try{
    if(!actx){
      const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return;
      actx = new AC(); master = actx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(actx.destination);
      noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
      const d = noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
    }
    if(actx.state === 'suspended') actx.resume();
  }catch(e){}
}
['pointerdown','touchend','click'].forEach(ev=>addEventListener(ev, unlockAudio, {capture:true, passive:true}));
function env(g,t,a,d,peak){ g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(peak,t+a); g.gain.exponentialRampToValueAtTime(0.0001,t+a+d); }
function tone({f=440,f2=null,type='square',dur=.2,vol=.2,at=0,attack=.01,filter=null}){
  if(!actx) return; const t = actx.currentTime + at;
  const o = actx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f,t);
  if(f2) o.frequency.exponentialRampToValueAtTime(f2, t+attack+dur);
  const g = actx.createGain(); env(g,t,attack,dur,vol);
  if(filter){ const fl = actx.createBiquadFilter(); fl.type='lowpass'; fl.frequency.value=filter; o.connect(fl); fl.connect(g); } else o.connect(g);
  g.connect(master); o.start(t); o.stop(t+attack+dur+.05);
}
function noise({dur=.1,vol=.2,type='bandpass',freq=1000,f2=null,q=1,at=0}){
  if(!actx) return; const t = actx.currentTime + at;
  const s = actx.createBufferSource(); s.buffer = noiseBuf;
  const fl = actx.createBiquadFilter(); fl.type=type; fl.frequency.setValueAtTime(freq,t); if(f2) fl.frequency.exponentialRampToValueAtTime(f2,t+dur); fl.Q.value=q;
  const g = actx.createGain(); env(g,t,.005,dur,vol); s.connect(fl); fl.connect(g); g.connect(master); s.start(t); s.stop(t+dur+.05);
}
// a buzzy tone shaped by vowel filters: little baby voices
function voice({f, f2, dur, at=0, vowel, vol=.15, vib=0}){
  if(!actx) return; const t = actx.currentTime + at;
  const o = actx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t+dur);
  if(vib){ const l = actx.createOscillator(), lg = actx.createGain(); l.frequency.value = vib; lg.gain.value = f*.05; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t+dur+.1); }
  const g = actx.createGain(); env(g, t, .04, dur, vol); g.connect(master);
  for(const [ff, q] of vowel){ const b = actx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; o.connect(b); b.connect(g); }
  o.start(t); o.stop(t+dur+.1);
}
const SFX = {
  pick(){ tone({f:880,f2:1320,dur:.05,vol:.08}); },
  drop(){ tone({f:500,f2:300,dur:.06,vol:.08}); },
  // crying gets louder, higher and longer as patience runs out (lvl 0 = just started, 1 = about to give up)
  cry(p=1, lvl=0, crowd=1){
    const v = (.07 + .13*lvl) / Math.sqrt(crowd), q = 1 + .3*lvl;
    voice({f:430*p*q, f2:560*p*q, dur:.22 + .1*lvl, vowel:[[850,5],[1350,7]], vol:v, vib:8 + 6*lvl});
    voice({f:560*p*q, f2:380*p*q, dur:.45 + .35*lvl, at:.2 + .1*lvl, vowel:[[800,5],[1250,7]], vol:v, vib:7 + 6*lvl});
    if(lvl > .65){ voice({f:700*p*q, f2:520*p*q, dur:.5, at:.9, vowel:[[900,4],[1500,6]], vol:v*.9, vib:12}); noise({dur:.12,vol:v*.4,freq:900,q:1,at:.85}); }
  },
  whimper(p=1){ voice({f:460*p, f2:340*p, dur:.25, vowel:[[600,6],[1000,8]], vol:.07, vib:6}); },
  warn(){ [0,.18].forEach(a=>tone({f:1175,dur:.08,vol:.07,at:a,type:'square',filter:2500})); },
  giggle(p=1){ [0,.12,.24].forEach((a,i)=>voice({f:(620+i*40)*p, f2:(700+i*40)*p, dur:.08, at:a, vowel:[[600,6],[1900,8]], vol:.1})); },
  // a proper baby belly laugh: "ha-ha-ha-ha-haa"
  laugh(p=1, vol=.13){ [0,.13,.26,.39,.54].forEach((a,i)=>voice({f:(560+(i%2)*60-i*15)*p, f2:(660-i*25)*p, dur:i===4?.22:.09, at:a, vowel:[[800,5],[1400,7]], vol})); },
  coo(p=1, vol=.06){ voice({f:480*p, f2:700*p, dur:.3, vowel:[[380,6],[900,8]], vol}); voice({f:700*p, f2:560*p, dur:.2, at:.3, vowel:[[380,6],[900,8]], vol}); },
  hmph(p=1){ voice({f:320*p, f2:220*p, dur:.2, vowel:[[500,6],[1500,8]], vol:.1}); },
  milk(){ for(let i=0;i<4;i++) noise({dur:.07,vol:.12,freq:600,f2:1400,q:4,at:i*.11}); tone({f:150,f2:90,dur:.16,vol:.13,type:'sawtooth',filter:600,at:.62}); noise({dur:.1,vol:.06,type:'lowpass',freq:500,at:.62}); },
  diaper(){ noise({dur:.25,vol:.15,freq:2500,f2:900,q:1.5}); tone({f:500,f2:1200,dur:.08,vol:.12,at:.25}); noise({dur:.06,vol:.08,freq:4000,q:2,at:.35}); },
  warm(){ noise({dur:.45,vol:.12,type:'lowpass',freq:300,f2:1400}); [523,659,784].forEach((f,i)=>tone({f,dur:.2,vol:.06,at:.25+i*.07,type:'triangle'})); },
  cool(){ noise({dur:.5,vol:.12,type:'highpass',freq:4000,f2:1200}); [1319,1047,784].forEach((f,i)=>tone({f,dur:.18,vol:.05,at:.25+i*.07,type:'triangle'})); },
  yawn(p=1){ voice({f:520*p, f2:240*p, dur:.7, vowel:[[750,5],[1150,7]], vol:.08}); [659,523,392].forEach((f,i)=>tone({f,dur:.35,vol:.07,at:.5+i*.22,type:'triangle'})); },
  snore(){ noise({dur:.5,vol:.035,type:'lowpass',freq:350,q:.7}); },
  wake(p=1){ voice({f:380*p, f2:520*p, dur:.35, vowel:[[650,6],[1100,8]], vol:.06}); },
  wrong(p=1){ tone({f:140,dur:.18,vol:.12}); tone({f:120,dur:.2,vol:.1,at:.1}); SFX.hmph(p); },
  hover(){ tone({f:1400,dur:.025,vol:.05,type:'triangle'}); },
  click(){ tone({f:900,dur:.03,vol:.08,filter:3000}); tone({f:1300,dur:.03,vol:.06,at:.04,filter:3000}); },
  charge(f=0){ tone({f:600+700*f, dur:.06, vol:.04, type:'triangle', at:.15}); },
  knock(){ [0,.18].forEach(a=>{ tone({f:110,f2:70,dur:.08,vol:.18,type:'sine',at:a}); noise({dur:.04,vol:.08,type:'lowpass',freq:800,at:a}); }); },
  aww(){ voice({f:260, f2:200, dur:.6, vowel:[[700,5],[1100,7]], vol:.1}); },
  suck(){ [0,.18,.36].forEach(a=>noise({dur:.05,vol:.08,freq:1200,q:3,at:.2+a})); },
  baby(){ [523,659,784,1047].forEach((f,i)=>tone({f,dur:.15,vol:.09,at:i*.08,type:'triangle'})); SFX.giggle(1.2); },
  start(){ [392,523,659,784].forEach((f,i)=>tone({f,dur:.12,vol:.09,at:i*.09})); },
  ready(){ [784,988,1175,1568].forEach((f,i)=>tone({f,dur:.12,vol:.08,at:i*.06,type:'triangle'})); },
  nope(){ tone({f:200,dur:.06,vol:.07}); },
  paci(){ tone({f:300,f2:900,dur:.08,vol:.12}); noise({dur:.04,vol:.1,freq:3000,at:.08}); },
  lullaby(){ [659,784,659,523,587,523,440,392].forEach((f,i)=>tone({f,dur:.5,vol:.09,at:i*.32,type:'triangle'})); },
  steps(){ for(let i=0;i<6;i++) noise({dur:.04,vol:.1,type:'lowpass',freq:500,at:i*.16}); },
  shh(){ noise({dur:1.1,vol:.22,type:'highpass',freq:3500,q:.5}); [523,659,784].forEach((f,i)=>tone({f,dur:.6,vol:.05,at:.5+i*.12,type:'triangle'})); },
  over(p=1){ SFX.cry(p, 1, 1); [523,440,349,262].forEach((f,i)=>tone({f,dur:.3,vol:.1,at:1.2+i*.22,type:'triangle'})); },
};
function play(n, ...a){ try{ SFX[n] && SFX[n](...a); }catch(e){} }

// ---------- pixel sprites ----------
const PAL = {
  k:'#2b2233', w:'#ffffff', g:'#c8c8d8', n:'#e8b07a', m:'#f6f2e6', b:'#5aa0ff', B:'#2f62c8', y:'#ffd23f', Y:'#e0a420',
  o:'#ff8a2b', r:'#ff4d4d', R:'#b8243a', p:'#ff9ec7', c:'#9fe6ff', C:'#4fb6e8', l:'#b9a3ff', L:'#6b4fd8',
  h:'#5a3020', s:'#ffd6b0', S:'#e9a985', d:'#e05a9a', D:'#b03a78',
};
function sprite(rows){
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const x = c.getContext('2d');
  rows.forEach((row,j)=>[...row].forEach((ch,i)=>{ if(ch !== '.'){ x.fillStyle = PAL[ch]; x.fillRect(i,j,1,1); } }));
  return c;
}
const SPR = {
  milk: sprite([
    '.....kk.....',
    '....knnk....',
    '....knnk....',
    '...kkkkkk...',
    '...kbbbbk...',
    '...kwmmgk...',
    '...kwgggk...',
    '...kwmmmk...',
    '...kwgggk...',
    '...kwmmmk...',
    '...kwmmmk...',
    '....kkkk....']),
  diaper: sprite([
    '............',
    '.kkkkkkkkkk.',
    '.kpwwwwwwpk.',
    '.kpwwwwwwpk.',
    '.kwwwwwwwwk.',
    '..kwwwwwwk..',
    '..kgwwwwgk..',
    '...kwwwwk...',
    '...kgwwgk...',
    '....kwwk....',
    '....kkkk....',
    '............']),
  temp: sprite([
    '.....kk.....',
    '....kwwk....',
    '....kwgk.k..',
    '....kwrk....',
    '....kwrk.k..',
    '....kwrk....',
    '....kwrk.k..',
    '...kkrrkk...',
    '..krrwrrrk..',
    '..krwrrrrk..',
    '...krrrrk...',
    '....kkkk....']),
  sleep: sprite([
    '...kkkk.....',
    '..kyyyk.....',
    '.kyyyk...y..',
    '.kyyk...yyy.',
    'kyyk.....y..',
    'kyyk........',
    'kyyk......k.',
    'kyyyk....kk.',
    '.kyyyykkkyk.',
    '.kYyyyyyyk..',
    '..kkYYYkk...',
    '....kkk.....']),
  cold: sprite([
    '.....C......',
    '...C.C.C....',
    '....CCC.....',
    '.C..CwC..C..',
    '..C.CwC.C...',
    'CCCCCwCCCCC.',
    '..C.CwC.C...',
    '.C..CwC..C..',
    '....CCC.....',
    '...C.C.C....',
    '.....C......',
    '............']),
  hot: sprite([
    '.....o......',
    '.o...o...o..',
    '..o.yyy.o...',
    '...yyyyy....',
    '..yyyyyyy...',
    'ooyyywyyyoo.',
    '..yyyyyyy...',
    '...yyyyy....',
    '..o.yyy.o...',
    '.o...o...o..',
    '.....o......',
    '............']),
  heart: sprite([
    '.rr.rr.',
    'rrrrrrr',
    'rrrrrrr',
    '.rrrrr.',
    '..rrr..',
    '...r...']),
  z: sprite([
    'LLLL',
    '...L',
    '..L.',
    '.L..',
    'LLLL']),
  star: sprite([
    '..y..',
    '..y..',
    'yyyyy',
    '..y..',
    '..y..']),
  x: sprite([
    'r...r',
    '.r.r.',
    '..r..',
    '.r.r.',
    'r...r']),
  tear: sprite(['C','b']),
  // powers
  paci: sprite([
    '....kkkk....',
    '...kppppk...',
    '...kppppk...',
    '....kppk....',
    '..kkkkkkkk..',
    '.kbbbbbbbbk.',
    '.kbBbbbbBbk.',
    '..kkkkkkkk..',
    '....kyyk....',
    '...ky..yk...',
    '...ky..yk...',
    '....kyyk....']),
  lull: sprite([
    '...kkkkkkkk.',
    '...kLLLLLLk.',
    '...kkkkkkkk.',
    '...k.....k..',
    '...k.....k..',
    '...k.....k..',
    '...k.....k..',
    '.kkk...kkk..',
    'kLLk..kLLk..',
    'kLLk..kLLk..',
    '.kk....kk...',
    '............']),
  mom: sprite([
    '..hhhhhhhh..',
    '.hhhhhhhhhh.',
    '.hhsssssshh.',
    '.hskssssksh.',
    '.hssssssssh.',
    '.hsssrrsssh.',
    '..hsssssshh.',
    '...ssssss...',
    '..dddddddd..',
    '.dddwwwwddd.',
    '.ddwwwwwwdd.',
    '.ddwwwwwwdd.']),
  note: sprite([
    '..LL.',
    '..L.L',
    '..L..',
    'LLL..',
    'LLL..',
    '.L...']),
};
// Mom, seen from above like the babies: two walking frames and a "shh" pose (finger on lips)
const MOM_ROWS = [
  '....hhhhhh....',
  '...hhhhhhhh...',
  '..hhhhhhhhhh..',
  '..hhsssssshh..',
  '..hskssssksh..',
  '..hssssssssh..',
  '..hsssRRsssh..',
  '...hssssssh...',
  '.....ssss.....',
  '...dddddddd...',
  '..dddwwwwddd..',
  '.sddwwwwwwdds.',
  '.sddwwwwwwdds.',
  '.sddwwwwwwdds.',
  '..ddwwwwwwdd..',
  '..dddwwwwddd..',
  '.dddddddddddd.',
  '.dddddddddddd.',
  '..DDDDDDDDDD..',
  '...ss....ss...',
  '...ss....ss...',
  '..kkk....kkk..'];
const momWalkB = MOM_ROWS.slice(0,19).concat(['....ss..ss....','....ss..ss....','...kkk..kkk...']);
const momShh = MOM_ROWS.map((r,j)=>{
  if(j === 5 || j === 6) return r.slice(0,6) + 'S' + r.slice(7);
  if(j === 7) return r.slice(0,6) + 'S' + r.slice(7);
  if(j >= 8 && j <= 10) return r.slice(0,6) + 'S' + r.slice(7);
  if(j >= 11 && j <= 13) return '.' + r.slice(1);
  return r;
});
const MOM = [sprite(MOM_ROWS), sprite(momWalkB), sprite(momShh)];
// "SHHH!" speech bubble
const SHH = (function(){
  const txt = sprite([
    '.kkk.k..k.k..k.k..k.k',
    'k....k..k.k..k.k..k.k',
    '.kk..kkkk.kkkk.kkkk.k',
    '...k.k..k.k..k.k..k..',
    'kkk..k..k.k..k.k..k.k']);
  const c = document.createElement('canvas'); c.width = 29; c.height = 16; const x = c.getContext('2d');
  x.fillStyle = '#2b2233'; x.fillRect(1,0,27,13); x.fillRect(0,1,29,11); x.fillRect(11,13,5,1); x.fillRect(12,14,3,1); x.fillRect(13,15,1,1);
  x.fillStyle = '#ffffff'; x.fillRect(1,1,27,11); x.fillRect(12,12,3,2); x.fillRect(13,13,1,1);
  x.drawImage(txt, 4, 4);
  return c;
})();
const NEEDS = ['milk','diaper','temp','sleep'];
const RANGE = {milk:[14,24], diaper:[18,30], temp:[20,34], sleep:[24,40]};
const HINT = {
  milk:'HUNGRY? BOTTLE!', diaper:'STINKY? DIAPER!',
  temp:'HOT/COLD? THERMOMETER!', sleep:'SLEEPY? MOON!',
};
const SLOT_BG = {milk:'#cfe9ff', diaper:'#ffe0ef', temp:'#ffe7b8', sleep:'#dcd2ff'};
const slotX = i => W/2 + (i - 1.5) * (PORTRAIT ? 52 : 64);

// legend icons in the start menu
document.querySelectorAll('canvas[data-icon]').forEach(c=>{ const x = c.getContext('2d'); x.drawImage(SPR[c.dataset.icon], 0, 0); });

// ---------- small drawing helpers ----------
function rect(x,y,w,h,col){ ctx.fillStyle = col; ctx.fillRect(x|0, y|0, w, h); }
function disc(c, cx, cy, r, col){
  c.fillStyle = col;
  for(let dy=-r; dy<=r; dy++){ const w = Math.round(Math.sqrt(r*r - dy*dy)); c.fillRect(cx-w, cy+dy, 2*w+1, 1); }
}
function shade(hex, amt){
  const n = parseInt(hex.slice(1),16), rgb = [n>>16,(n>>8)&255,n&255];
  return '#' + rgb.map(v=>Math.round(amt<0 ? v*(1+amt) : v+(255-v)*amt)).map(v=>v.toString(16).padStart(2,'0')).join('');
}

// ---------- the room (drawn once) ----------
const bg = document.createElement('canvas');
function drawRoom(){
  const c = bg.getContext('2d');
  // wooden floor planks
  for(let row=0; row*8 < H; row++){
    const y = row*8;
    c.fillStyle = row%2 ? '#c98d5c' : '#c28655'; c.fillRect(0,y,W,8);
    c.fillStyle = '#9c6440'; c.fillRect(0,y+7,W,1);
    const off = (row*29) % 48;
    for(let x=off; x<W; x+=48){ c.fillRect(x,y,1,7); }
    c.fillStyle = 'rgba(120,70,40,.25)';
    for(let i=0;i<10;i++) c.fillRect((Math.random()*W)|0, y+1+((Math.random()*5)|0), 3+((Math.random()*6)|0), 1);
  }
  // rug in the middle
  const rx = PORTRAIT ? 8 : 28, ry = WALL + 20, rw = W - 2*rx, rh = TRAY_Y - ry - 10;
  c.fillStyle = '#6fb39f'; c.fillRect(rx+2,ry,rw-4,rh); c.fillRect(rx,ry+2,rw,rh-4);
  c.fillStyle = '#a7d8c9'; c.fillRect(rx+4,ry+4,rw-8,rh-8);
  c.fillStyle = '#8cccb9';
  for(let y=ry+10; y<ry+rh-8; y+=10) for(let x=rx+10+((y/10)%2)*5; x<rx+rw-8; x+=10) c.fillRect(x,y,2,2);
  c.fillStyle = '#fff6e8';
  for(let x=rx+6; x<rx+rw-6; x+=6){ c.fillRect(x,ry+6,2,1); c.fillRect(x,ry+rh-7,2,1); }
  // wall
  c.fillStyle = '#f7d9e3'; c.fillRect(0,0,W,WALL);
  c.fillStyle = '#f2c6d6'; for(let x=0; x<W; x+=10) c.fillRect(x,0,4,WALL-4);
  c.fillStyle = '#fff6e8'; c.fillRect(0,WALL-4,W,3);
  c.fillStyle = '#e0b7c6'; c.fillRect(0,WALL-1,W,1);
  c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0,WALL,W,3);
  // window
  const wx = PORTRAIT ? W/2 - 24 : 254, wy = 4, ww = 48, wh = PORTRAIT ? WALL - 12 : 24;
  c.fillStyle = '#fff6e8'; c.fillRect(wx-2,wy-2,ww+4,wh+4);
  c.fillStyle = '#9fd8ff'; c.fillRect(wx,wy,ww,wh);
  c.fillStyle = '#ffffff'; c.fillRect(wx+6,wy+6,10,3); c.fillRect(wx+4,wy+8,14,3); c.fillRect(wx+28,wy+14,12,3); c.fillRect(wx+30,wy+12,7,2);
  c.fillStyle = '#fff6e8'; c.fillRect(wx+ww/2-1,wy,2,wh); c.fillRect(wx,wy+wh/2-1,ww,2);
  c.fillStyle = '#ff9ec7'; c.fillRect(wx-6,wy-3,5,wh+7); c.fillRect(wx+ww+1,wy-3,5,wh+7);
  // toys in the corners
  const fy = TRAY_Y - 8;
  disc(c, 14, fy, 6, '#ff4d4d'); c.fillStyle = '#ffffff'; c.fillRect(8,fy-1,13,2); c.fillRect(12,fy-5,2,2);
  [['#5aa0ff',W-24,fy-8],['#ffd23f',W-16,fy-2],['#9be07a',W-26,fy]].forEach(([col,x,y])=>{
    c.fillStyle = '#2b2233'; c.fillRect(x-1,y-1,9,9); c.fillStyle = col; c.fillRect(x,y,7,7); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x+1,y+1,3,1);
  });
  // teddy bear
  const ty = WALL + 14;
  disc(c, 16, ty, 6, '#a8693d'); disc(c, 11, ty-5, 2, '#a8693d'); disc(c, 21, ty-5, 2, '#a8693d');
  c.fillStyle = '#e8c39a'; c.fillRect(14,ty+1,5,3); c.fillStyle = '#2b2233'; c.fillRect(13,ty-2,1,1); c.fillRect(19,ty-2,1,1); c.fillRect(16,ty+1,1,1);
  // shelf for the tray
  c.fillStyle = '#4a3022'; c.fillRect(0,TRAY_Y,W,H-TRAY_Y);
  c.fillStyle = '#6b4630'; c.fillRect(0,TRAY_Y+3,W,H-TRAY_Y-3);
  c.fillStyle = '#8a5a3c'; c.fillRect(0,TRAY_Y,W,3);
  c.fillStyle = '#5a3a28'; for(let x=20; x<W; x+=52) c.fillRect(x,TRAY_Y+6,1,H-TRAY_Y-8);
  if(PORTRAIT){ c.fillStyle = '#4a3022'; c.fillRect(0, NEED_Y + SZ/2 + 3, W, 2); c.fillStyle = '#8a5a3c'; c.fillRect(0, NEED_Y + SZ/2 + 5, W, 1); }
}

// ---------- babies ----------
const BLANKETS = ['#ff9ec7','#7fc8ff','#ffd23f','#9be07a','#c7a3ff','#ffb36b'];
const HAIRS = ['#8a5a2b','#3a2a20','#e6b45a','#c0552a','#2b2233'];
const SKINS = ['#ffd6b0','#f0b98d','#c98a5e','#8d5a3b'];
const NAMES = ['ODA','ALMA','FREJA','IDA','KARLA','NOAH','OSCAR','EMIL','AUGUST','LUNA','ELLA','ARTHUR','AGNES','MALTHE','VIGGO','ASTRID','BO','LIV'];
function freshName(){ const used = new Set(babies.map(b=>b.name)); const free = NAMES.filter(n=>!used.has(n)); return pick(free.length ? free : NAMES); }

let babies = [];
function newBaby(first){
  const b = {
    name: freshName(), x:0, y:0, tx:0, ty:0, s:1, sc:1, blanket: pick(BLANKETS), hair: pick(HAIRS), skin: pick(SKINS),
    pitch: rand(.85, 1.2), needs:{}, tempKind:'cold', patience:1, sleepT:0, fuss:0, cryCd:rand(.3,1),
    tearT:0, zT:0, blinkT:rand(2,5), happyT:0, seed:Math.random()*10, idleT:rand(4,10), warned:false, snoreN:0,
  };
  b.needs.milk   = {on:false, t: first ? 2.5 : rand(4,9)};
  b.needs.diaper = {on:false, t: rand(9,16)};
  b.needs.temp   = {on:false, t: rand(12,20)};
  b.needs.sleep  = {on:false, t: rand(16,26)};
  return b;
}
const activeNeeds = b => NEEDS.filter(k=>b.needs[k].on);

function layout(snap){
  const n = babies.length;
  // pick the biggest crib size whose grid holds everyone. Landscape: 1–4 at 2x, 5–12 at 1.5x.
  // Portrait: 1–4 at 2x (2 across), 5–9 at 1.5x (3 across), 10–12 at 1.25x (4 across).
  const areaH = AREA_BOT - AREA_TOP;
  let sc = 1, rows = 1;
  for(const c of [2, 1.5, 1.25, 1]){
    const cols = Math.floor(W / (32*c + 14)), maxRows = Math.floor(areaH / (68*c));
    if(cols * maxRows >= n || c === 1){ sc = c; rows = Math.max(1, Math.ceil(n / cols)); break; }
  }
  const perRow = Math.ceil(n / rows);
  const py = areaH / rows;
  babies.forEach((b,i)=>{
    const r = Math.floor(i / perRow), c = i % perRow;
    const inRow = Math.min(perRow, n - r*perRow);
    const px = Math.min(W / inRow, 32*sc + 32);
    // b.x/b.y is the crib's centre; a crib plus bubble and bar spans 19 px above to 50 px below its top edge
    b.tx = Math.round(W/2 - inRow*px/2 + c*px + px/2);
    b.ty = Math.round(AREA_TOP + (r + .5)*py + 6.5*sc);
    b.sc = sc;
    if(snap){ b.x = b.tx; b.y = b.ty; b.s = sc; }
  });
}

// ---------- particles ----------
let parts = [];
function burst(x, y, kind, n, spread=30, s=1){
  for(let i=0;i<n;i++) parts.push({x, y, vx:rand(-spread,spread)*s, vy:rand(-50,-20)*s, g:60*s, life:rand(.6,1), kind, s});
}

// ---------- game state ----------
let state = 'menu';          // menu | play | paused | over
let elapsed = 0, score = 0, nextBabyT = 0, babyInterval = 30, overT = 0, cryGap = 0, voiceGap = 0;
let drag = null, hover = null, seenNeed = {};
let bannerT = 0;
let criedBaby = null;

// ---------- powers: every need you fix charges all three; a full one can be used once ----------
const POWERS = [
  {id:'paci', need:6,  x:20,  color:'#7fc8ff', ready:'PACIFIER READY! DRAG IT'},
  {id:'lull', need:12, x:57,  color:'#c7a3ff', ready:'LULLABY READY! TAP IT'},
  {id:'mom',  need:25, x:344, color:'#ff9ec7', ready:'MOM IS HERE! TAP HER'},
];
let charge = {paci:0, lull:0, mom:0}, mom = null, rings = [];
const isReady = P => charge[P.id] >= P.need;
function chargeUp(){
  for(const P of POWERS){
    if(isReady(P)) continue;
    charge[P.id]++;
    if(P.id === 'mom' && !isReady(P)) play('charge', charge.mom / P.need);
    if(isReady(P)){ banner(P.ready, 3); play('ready'); burst(P.x, P.y, 'star', 6, 30); }
  }
}
function usePower(id){
  const P = POWERS.find(p=>p.id === id); charge[id] = 0;
  if(id === 'lull'){
    for(const b of babies){
      b.sleepT = Math.max(b.sleepT, 8); b.needs.sleep.on = false; b.needs.sleep.t = nextTime('sleep');
      for(let i=0;i<3;i++) parts.push({x:b.x+rand(-12,12)*b.s, y:b.y-10*b.s, vx:rand(-10,10), vy:rand(-30,-15), g:0, life:rand(1,1.6), kind:'note', s:b.s});
    }
    play('lullaby'); banner('SWEET DREAMS…');
  }
  if(id === 'mom'){ mom = {t:0, shushed:false}; play('steps'); }
}
function calm(b){
  for(const k of NEEDS){ b.needs[k].on = false; b.needs[k].t = nextTime(k); }
  b.patience = 1; b.sleepT = 0; b.happyT = 2; b.fuss = 0;
  burst(b.x, b.y - 10*b.s, 'heart', 5, 30, b.s);
}
// Mom walks in (1 s), shushes (1.2 s), walks out (1 s). Babies' needs freeze while she's in the room.
const MOM_IN = 1, MOM_SHH = 2.2, MOM_END = 3.2;
function momPos(){
  const t = mom.t;
  const mid = W/2;
  if(t < MOM_IN) return {x: -24 + (mid + 24) * (t/MOM_IN), f: ((t*8)|0)%2};
  if(t < MOM_SHH) return {x: mid, f: 2};
  return {x: mid + (W + 24 - mid) * ((t - MOM_SHH)/(MOM_END - MOM_SHH)), f: ((t*8)|0)%2};
}
function updateMom(dt){
  if(!mom) return;
  mom.t += dt;
  if(!mom.shushed && mom.t >= MOM_IN){
    mom.shushed = true; play('shh'); setTimeout(()=>{ if(state === 'play') play('aww'); }, 900); setTimeout(()=>{ if(state === 'play') babies.slice(0,4).forEach((b,i)=>setTimeout(()=>play('laugh', b.pitch, .07), i*180)); }, 1500);
    babies.forEach(calm);
    rings.push({r:4, life:1}, {r:-14, life:1.2});
    banner('SHHHHH… EVERYONE IS HAPPY');
  }
  if(mom.t >= MOM_SHH && !mom.left){ mom.left = true; play('steps'); }
  if(mom.t >= MOM_END) mom = null;
}

function banner(text, t=2.6){ const el = $('banner'); el.textContent = text; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); bannerT = t; }

function startGame(){
  babies = []; babies = [newBaby(true)]; layout(true);
  parts = []; rings = []; mom = null; criedBaby = null; charge = {paci:0, lull:0, mom:0}; elapsed = 0; score = 0; babyInterval = 30; nextBabyT = babyInterval; seenNeed = {}; drag = null; hover = null;
  state = 'play';
  ['menu','over','paused'].forEach(id=>$(id).hidden = true);
  $('hud').hidden = false;
  play('start');
  banner('KEEP THE BABY HAPPY!');
}
function addBaby(){
  const b = newBaby(false);
  babies.push(b); layout(false);
  b.x = b.tx; b.y = b.ty - 40;
  burst(b.tx, b.ty, 'star', 10, 50, b.sc);
  play('baby');
  banner('NEW BABY! ' + babies.length + ' IN ROOM');
}
function gameOver(b){
  state = 'over'; overT = 1.8; drag = null; hover = null; mom = null; criedBaby = b || null;
  if(score > best){ best = score; save(); }
  play('over', b ? b.pitch : 1);
}
function showOver(){
  $('oScore').textContent = score; $('oTime').textContent = fmt(elapsed);
  $('oBabies').textContent = babies.length; $('oBest').textContent = best;
  const b = criedBaby;
  if(b){
    $('oTitle').textContent = b.name + ' CRIED TOO LONG!';
    const want = {milk:'MILK', diaper:'A NEW DIAPER', temp: b.tempKind === 'cold' ? 'TO BE WARMER' : 'TO COOL DOWN', sleep:'A NAP'};
    const act = activeNeeds(b);
    $('oWhy').textContent = act.length ? b.name + ' NEEDED ' + act.map(k=>want[k]).join(' + ') : 'TOO MANY WRONG THINGS FOR ' + b.name + '!';
    // portrait: the crib and bubble as they were
    bctx.clearRect(0, 0, BW, BH); ctx = bctx; drawCrib(b, 0); drawBubble(b, 0, true); ctx = mainCtx;
    const pc = $('oBaby').getContext('2d'); pc.clearRect(0, 0, BW, BH); pc.drawImage(buf, 0, 0);
  }
  $('over').hidden = false; $('hud').hidden = true;
}
const fmt = s => (s/60|0) + ':' + String(s%60|0).padStart(2,'0');

function difficulty(){ return 1 + elapsed / 240; }
function nextTime(k){ return rand(...RANGE[k]); }

function give(b, kind){
  const cx = b.x, cy = b.y - 10*b.s;
  const n = b.needs[kind];
  if(n.on){
    n.on = false; n.t = nextTime(kind);
    score += 10; chargeUp();
    if(kind === 'sleep'){ b.sleepT = 7; }
    play(kind === 'temp' ? (b.tempKind === 'cold' ? 'warm' : 'cool') : kind === 'sleep' ? 'yawn' : kind, b.pitch);
    if(!activeNeeds(b).length){
      b.patience = Math.min(1, b.patience + .15); b.happyT = 1.2; burst(cx, cy, 'heart', 5, 30, b.s);
      if(kind !== 'sleep') setTimeout(()=>play('laugh', b.pitch), 450);
    }else{ burst(cx, cy, 'star', 4, 30, b.s); setTimeout(()=>play('giggle', b.pitch), 350); }
  }else{
    b.patience -= .12; b.fuss = .5; b.sleepT = 0;
    burst(cx, cy - 4*b.s, 'x', 1, 0, b.s);
    play('wrong', b.pitch);
    if(b.patience <= 0) gameOver(b);
  }
}

// ---------- update ----------
function update(dt){
  if(bannerT > 0){ bannerT -= dt; if(bannerT <= 0) $('banner').classList.remove('on'); }
  for(const b of babies){
    const k = Math.min(1, dt*8); b.x += (b.tx - b.x)*k; b.y += (b.ty - b.y)*k; b.s += (b.sc - b.s)*k;
    b.fuss = Math.max(0, b.fuss - dt); b.happyT = Math.max(0, b.happyT - dt);
    b.blinkT -= dt; if(b.blinkT < -.12) b.blinkT = rand(2,5);
  }
  if(state === 'over'){ overT -= dt; if(overT <= 0 && $('over').hidden) showOver(); }
  if(state === 'menu'){ const b = babies[0]; if(b){ b.sleepT = 99; b.zT -= dt; if(b.zT <= 0){ b.zT = 1.1; parts.push({x:b.x+6*b.s, y:b.y-16*b.s, vx:12*b.s, vy:-14*b.s, g:0, life:1.4, kind:'z', s:b.s}); } } }
  if(state === 'play'){
    elapsed += dt;
    const diff = difficulty();
    if(babies.length < MAX_BABIES){
      const before = nextBabyT; nextBabyT -= dt;
      if(before > 2 && nextBabyT <= 2) play('knock');   // someone's at the door with a new baby
      if(nextBabyT <= 0){ addBaby(); babyInterval = Math.max(24, babyInterval - 1); nextBabyT = babyInterval; }
    }
    updateMom(dt);
    const crying = babies.filter(b=>activeNeeds(b).length && b.sleepT <= 0).length;
    cryGap -= dt; voiceGap -= dt;
    for(const b of babies){
      if(b.sleepT > 0){
        b.sleepT -= dt;
        b.zT -= dt; if(b.zT <= 0){ b.zT = 1; parts.push({x:b.x+6*b.s, y:b.y-16*b.s, vx:12*b.s, vy:-14*b.s, g:0, life:1.3, kind:'z', s:b.s}); if(++b.snoreN % 2 === 0 && voiceGap <= 0){ play('snore'); voiceGap = .6; } }
        if(b.sleepT <= 0 && voiceGap <= 0){ play('wake', b.pitch); voiceGap = .4; }
      }else if(!mom){
        for(const kind of NEEDS){
          const n = b.needs[kind];
          if(n.on) continue;
          n.t -= dt * diff;
          if(n.t <= 0){
            n.on = true;
            if(activeNeeds(b).length === 1 && voiceGap <= 0){ play('whimper', b.pitch); voiceGap = .3; }
            if(kind === 'temp') b.tempKind = Math.random() < .5 ? 'cold' : 'hot';
            if(!seenNeed[kind]){ seenNeed[kind] = true; banner(HINT[kind], 3.2); }
          }
        }
      }
      const act = activeNeeds(b).length;
      if(act && b.sleepT <= 0 && !mom){
        b.patience -= dt / 13 * (1 + .4*(act-1));
        b.tearT -= dt; if(b.tearT <= 0){ b.tearT = .35; const s = Math.random()<.5?-1:1; parts.push({x:b.x+s*5*b.s, y:b.y-11*b.s, vx:s*rand(15,30)*b.s, vy:rand(-30,-15)*b.s, g:120*b.s, life:.5, kind:'tear', s:b.s}); }
        b.cryCd -= dt;
        // louder and more often as patience runs out, and a bit louder for every extra need
        const lvl = Math.min(1, (1 - b.patience) * .85 + .1*(act-1));
        if(b.cryCd <= 0 && cryGap <= 0){ play('cry', b.pitch, lvl, Math.max(1, crying*.6)); b.cryCd = rand(1.4, 2.4) * (1 - .45*lvl); cryGap = .3; }
        if(b.patience < .3 && !b.warned){ b.warned = true; play('warn'); }
        if(b.patience <= 0){ b.patience = 0; gameOver(b); break; }
      }else{
        b.patience = Math.min(1, b.patience + dt/5);
        if(b.patience > .5) b.warned = false;
        // happy babies coo and laugh to themselves now and then
        if(b.sleepT <= 0 && !mom){
          b.idleT -= dt;
          if(b.idleT <= 0){
            b.idleT = rand(7, 14);
            if(voiceGap <= 0 && crying < 3){ play(Math.random() < .5 ? 'coo' : 'laugh', b.pitch, .05); voiceGap = 1.2; burst(b.x, b.y - 10*b.s, 'heart', 1, 10, b.s); }
          }
        }
      }
    }
    updateHud();
  }
  for(const r of rings){ r.r += 140*dt; r.life -= dt; }
  rings = rings.filter(r=>r.life > 0);
  for(const p of parts){ p.x += p.vx*dt; p.y += p.vy*dt; p.vy += p.g*dt; p.life -= dt; }
  parts = parts.filter(p=>p.life > 0);
}

let hudCache = {};
function setText(id, v){ if(hudCache[id] !== v){ hudCache[id] = v; $(id).textContent = v; } }
function updateHud(){
  setText('hTime', fmt(elapsed)); setText('hScore', String(score)); setText('hBabies', String(babies.length));
  $('nextFill').style.width = (babies.length >= MAX_BABIES ? 100 : (1 - nextBabyT/babyInterval)*100) + '%';
}

// ---------- drawing ----------
function drawCrib(b, t){
  const x = OX, y = OY;
  const act = activeNeeds(b), asleep = b.sleepT > 0, crying = act.length && !asleep && state !== 'menu';
  const wob = crying ? (((t*10)|0)%2 ? 1 : 0) : 0;
  // shadow + frame
  rect(x+3, y+4, CRIB_W, CRIB_H, 'rgba(60,30,20,.3)');
  rect(x, y, CRIB_W, CRIB_H, '#7f4a2c');
  rect(x+1, y+1, CRIB_W-2, CRIB_H-2, '#c98b55');
  rect(x+1, y+1, CRIB_W-2, 4, '#b47546');
  rect(x+1, y+CRIB_H-4, CRIB_W-2, 3, '#b47546');
  // mattress + bars
  rect(x+4, y+5, CRIB_W-8, CRIB_H-9, '#e8f1ff');
  rect(x+4, y+5, CRIB_W-8, 1, '#c5d3ea');
  ctx.fillStyle = '#8f5634';
  for(let j=y+7; j<y+CRIB_H-5; j+=3){ ctx.fillRect(x+3, j, 1, 1); ctx.fillRect(x+CRIB_W-4, j, 1, 1); }
  // corner posts
  [[x,y],[x+CRIB_W-4,y],[x,y+CRIB_H-4],[x+CRIB_W-4,y+CRIB_H-4]].forEach(([px,py])=>{ rect(px,py,4,4,'#7f4a2c'); rect(px+1,py+1,2,2,'#e0a56e'); });
  // pillow
  rect(x+9, y+6, 14, 10, '#c8c8d8'); rect(x+10, y+6, 12, 9, '#ffffff');
  // body under the blanket
  const bx = x+6, by = y+20;
  rect(bx, by, 20, 18, shade(b.blanket, -.25));
  rect(bx+1, by, 18, 17, b.blanket);
  ctx.fillStyle = shade(b.blanket, .35);
  for(let j=by+4; j<by+16; j+=4) for(let i=bx+3+((j/4)%2)*3; i<bx+18; i+=6) ctx.fillRect(i, j, 2, 2);
  rect(bx, by, 20, 3, '#ffffff'); rect(bx, by+3, 20, 1, '#d8d8e6');
  // skin tone shifts with temperature
  let skin = b.skin;
  if(b.needs.temp.on && !asleep){ skin = b.tempKind === 'cold' ? shade('#b9d0ff', 0) : shade('#ff9a85', 0); }
  const skinD = shade(skin, -.2);
  // arms (flail while crying)
  const armUp = crying && ((t*8 + b.seed)|0)%2;
  rect(bx+1, by-1-(armUp?2:0), 3, 3, skinD); rect(bx+16, by-1-(armUp?0:2)*(crying?1:0), 3, 3, skinD);
  // head
  const shiver = (b.needs.temp.on && b.tempKind === 'cold' && !asleep) ? (((t*30)|0)%2) : 0;
  const hx = x+16 + wob + shiver, hy = y+12;
  disc(ctx, hx, hy, 6, skinD); disc(ctx, hx, hy-1, 6, skin);
  // hair tuft
  ctx.fillStyle = b.hair; ctx.fillRect(hx-3, hy-7, 5, 2); ctx.fillRect(hx-1, hy-8, 2, 1); ctx.fillRect(hx+2, hy-8, 1, 2);
  // face
  ctx.fillStyle = '#2b2233';
  if(asleep){
    ctx.fillRect(hx-4, hy-1, 2, 1); ctx.fillRect(hx+2, hy-1, 2, 1);
    ctx.fillRect(hx, hy+2, 1, 1);
  }else if(crying){
    ctx.fillRect(hx-4, hy-3, 1, 1); ctx.fillRect(hx-3, hy-2, 2, 1); ctx.fillRect(hx-4, hy-1, 1, 1);
    ctx.fillRect(hx+3, hy-3, 1, 1); ctx.fillRect(hx+1, hy-2, 2, 1); ctx.fillRect(hx+3, hy-1, 1, 1);
    const open = ((t*6)|0)%2;
    rect(hx-2, hy+1, 5, open ? 4 : 3, '#2b2233'); rect(hx-1, hy+2, 3, open ? 2 : 1, '#b8243a'); rect(hx-1, hy+(open?4:3), 3, 1, '#ff9ec7');
    const ph = ((t*5)|0)%3;
    ctx.fillStyle = '#4fb6e8'; ctx.fillRect(hx-5, hy-1+ph, 1, 2); ctx.fillRect(hx+5, hy-1+ph, 1, 2);
  }else{
    if(b.blinkT > 0){ ctx.fillRect(hx-3, hy-2, 1, 2); ctx.fillRect(hx+2, hy-2, 1, 2); }
    else { ctx.fillRect(hx-3, hy-1, 2, 1); ctx.fillRect(hx+2, hy-1, 2, 1); }
    ctx.fillRect(hx-2, hy+1, 1, 1); ctx.fillRect(hx+2, hy+1, 1, 1); ctx.fillRect(hx-1, hy+2, 3, 1);
    rect(hx-5, hy, 2, 1, '#ff9ec7'); rect(hx+4, hy, 2, 1, '#ff9ec7');
    if(b.fuss > 0){ ctx.fillStyle = '#2b2233'; ctx.fillRect(hx-4, hy-3, 2, 1); ctx.fillRect(hx+3, hy-3, 2, 1); }
  }
  if(b.needs.temp.on && b.tempKind === 'hot' && !asleep){ rect(hx+6, hy-4 + (((t*3)|0)%3), 1, 2, '#9fe6ff'); }
  // hover highlight while dragging
  if(hover === b){
    ctx.strokeStyle = (((t*8)|0)%2) ? '#ffd23f' : '#ffffff'; ctx.lineWidth = 1;
    ctx.strokeRect(x-2.5, y-2.5, CRIB_W+5, CRIB_H+5);
  }
  // patience bar
  if(state !== 'menu' && b.patience < .999){
    rect(x+2, y+CRIB_H+2, CRIB_W-4, 4, '#2b2233');
    const col = b.patience > .6 ? '#5fd068' : b.patience > .3 ? '#ffd23f' : '#ff4d4d';
    rect(x+3, y+CRIB_H+3, Math.max(0, Math.round((CRIB_W-6)*b.patience)), 2, col);
  }
}

function drawBubble(b, t, portrait){
  const act = activeNeeds(b);
  if(!act.length || b.sleepT > 0 || state === 'menu') return;
  const w = 4 + act.length*13, h = 16;
  let x = Math.round(OX + 16 - w/2);
  const y = Math.round(OY - 18 + Math.sin(t*4 + b.seed)*1);
  // keep the bubble inside the room for cribs at the edges (the tail still points at the baby)
  const left = b.x + (x - OX - 16)*b.s, right = b.x + (x + w - OX - 16)*b.s;
  if(portrait){}
  else if(left < 2) x += Math.ceil((2 - left)/b.s);
  else if(right > W-2) x -= Math.ceil((right - W + 2)/b.s);
  const tx = OX + 16;
  const warn = b.patience < .35 && ((t*6)|0)%2;
  const edge = warn ? '#ff4d4d' : '#2b2233';
  rect(x+1, y, w-2, h, edge); rect(x, y+1, w, h-2, edge);
  rect(x+1, y+1, w-2, h-2, '#ffffff');
  // tail
  rect(tx-2, y+h, 5, 1, edge); rect(tx-1, y+h-1, 3, 1, '#ffffff');
  rect(tx-1, y+h+1, 3, 1, edge); rect(tx, y+h, 1, 1, '#ffffff'); rect(tx, y+h+2, 1, 1, edge);
  act.forEach((k,i)=>{
    const s = k === 'temp' ? SPR[b.tempKind] : SPR[k];
    ctx.drawImage(s, x+3+i*13, y+2);
  });
}

function drawPowers(t){
  for(const P of POWERS){
    const h = SZ/2, x = P.x-h, y = P.y-h, ready = isReady(P), f = Math.min(1, charge[P.id] / P.need), ic = 12*IS;
    const blink = ready && ((t*4)|0)%2;
    rect(x, y+2, SZ, SZ, '#2b2233');
    rect(x, y, SZ, SZ, blink ? '#ffd23f' : '#2b2233');
    rect(x+1, y+1, SZ-2, SZ-2, ready ? P.color : '#3b2a35');
    if(!ready){ const fh = Math.round((SZ-2)*f); rect(x+1, y+SZ-1-fh, SZ-2, fh, shade(P.color, -.45)); }
    else { rect(x+1, y+1, SZ-2, 2, '#ffffff'); }
    ctx.globalAlpha = (drag && drag.kind === P.id) ? .35 : ready ? 1 : .45;
    ctx.drawImage(SPR[P.id], P.x-ic/2, P.y-ic/2 + (ready ? Math.round(Math.sin(t*6)) : 0), ic, ic);
    ctx.globalAlpha = 1;
  }
}
function drawMom(t){
  if(!mom) return;
  const p = momPos(), img = MOM[p.f];
  const x = Math.round(p.x - 14), y = Math.round(MOM_Y - 22 + (p.f < 2 ? (p.f ? -1 : 0) : 0));
  rect(x+4, y+42, 22, 4, 'rgba(40,20,30,.3)');
  ctx.drawImage(img, x, y, 28, 44);
  if(p.f === 2){ const bob = Math.round(Math.sin(t*10)); ctx.drawImage(SHH, Math.round(p.x - 29), y - 34 + bob, 58, 32); }
}
function drawRings(){
  if(!mom && !rings.length) return;
  ctx.fillStyle = '#ffffff';
  for(const r of rings){
    if(r.r <= 0) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, r.life));
    const n = Math.max(16, (r.r/3)|0);
    for(let i=0;i<n;i++){ const a = i/n*Math.PI*2; ctx.fillRect(Math.round(W/2 + Math.cos(a)*r.r), Math.round(MOM_Y + Math.sin(a)*r.r*.7), 2, 2); }
  }
  ctx.globalAlpha = 1;
}
function drawSpotlight(t){
  const b = criedBaby; if(state !== 'over' || !b) return;
  rect(0, 0, W, H, 'rgba(25,12,35,.62)');
  drawLocal(b, drawCrib, t); drawLocal(b, drawBubble, t);
  const s = b.s, x = Math.round(b.x - 16*s) - 4, y = Math.round(b.y - 22*s) - 4, w = Math.round(32*s) + 8, h = Math.round(44*s) + 8;
  const col = ((t*6)|0)%2 ? '#ff4d4d' : '#ffffff';
  rect(x, y, w, 2, col); rect(x, y+h-2, w, 2, col); rect(x, y, 2, h, col); rect(x+w-2, y, 2, h, col);
}

function drawTray(t){
  NEEDS.forEach((k,i)=>{
    const h = SZ/2, cx = slotX(i), x = cx-h, y = NEED_Y-h, ic = 12*IS;
    rect(x, y+2, SZ, SZ, '#2b2233');
    rect(x, y, SZ, SZ, '#2b2233');
    rect(x+1, y+1, SZ-2, SZ-2, SLOT_BG[k]);
    rect(x+1, y+1, SZ-2, 2, '#ffffff');
    rect(x+1, y+SZ-3, SZ-2, 2, shade(SLOT_BG[k], -.15));
    ctx.globalAlpha = (drag && drag.kind === k) ? .35 : 1;
    ctx.drawImage(SPR[k], cx-ic/2, NEED_Y-ic/2, ic, ic);
    ctx.globalAlpha = 1;
  });
}

// draw one crib-sized thing at 1x into the buffer, then scale it onto the room around the crib's centre
function drawLocal(b, fn, t){
  bctx.clearRect(0, 0, BW, BH);
  ctx = bctx; fn(b, t); ctx = mainCtx;
  const s = b.s;
  ctx.drawImage(buf, Math.round(b.x - (OX+16)*s), Math.round(b.y - (OY+22)*s), Math.round(BW*s), Math.round(BH*s));
}

function render(t){
  ctx.drawImage(bg, 0, 0);
  const order = babies.slice().sort((a,b)=>a.y - b.y);
  for(const b of order) drawLocal(b, drawCrib, t);
  for(const p of parts){
    const s = SPR[p.kind]; if(!s) continue;
    const k = Math.max(1, Math.round((p.s || 1)*2)/2), w = Math.round(s.width*k), h = Math.round(s.height*k);
    ctx.globalAlpha = Math.min(1, p.life*2);
    ctx.drawImage(s, Math.round(p.x - w/2), Math.round(p.y - h/2), w, h);
  }
  ctx.globalAlpha = 1;
  drawRings(); drawMom(t);
  for(const b of order) drawLocal(b, drawBubble, t);
  drawTray(t); drawPowers(t);
  drawSpotlight(t);
  if(drag){
    const ic = 12*IS;
    rect(Math.round(drag.x-ic*.4), Math.round(drag.y+ic/2), Math.round(ic*.8), 3, 'rgba(0,0,0,.25)');
    ctx.drawImage(SPR[drag.kind], Math.round(drag.x-ic/2), Math.round(drag.y-ic/2), ic, ic);
  }
}

// ---------- input: drag a need from the tray onto a crib ----------
function toGame(e){
  const r = cv.getBoundingClientRect();
  return {x:(e.clientX - r.left) * W / r.width, y:(e.clientY - r.top) * H / r.height};
}
function cribAt(x, y){
  let hit = null, bestD = 1e9;
  for(const b of babies){
    const s = b.s;
    if(Math.abs(x - b.x) <= 22*s && y >= b.y - 42*s && y <= b.y + 28*s){
      const d = Math.hypot(x - b.x, y - b.y); if(d < bestD){ bestD = d; hit = b; }
    }
  }
  return hit;
}
cv.addEventListener('pointerdown', e=>{
  if(state !== 'play') return;
  const p = toGame(e);
  for(const P of POWERS){
    if(Math.abs(p.x - P.x) > SZ/2+2 || Math.abs(p.y - P.y) > SZ/2+2) continue;
    if(!isReady(P) || (P.id === 'mom' && mom)){ play('nope'); }
    else if(P.id === 'paci'){
      drag = {kind:'paci', id:e.pointerId, lift: e.pointerType === 'touch' ? (PORTRAIT ? 24 : 16) : 0, x:p.x, y:p.y};
      drag.y -= drag.lift; try{ cv.setPointerCapture(e.pointerId); }catch(_){}
      play('pick');
    }else usePower(P.id);
  }
  NEEDS.forEach((k,i)=>{
    if(Math.abs(p.x - slotX(i)) <= SZ/2+2 && Math.abs(p.y - NEED_Y) <= SZ/2+2){
      drag = {kind:k, id:e.pointerId, lift: e.pointerType === 'touch' ? (PORTRAIT ? 24 : 16) : 0, x:p.x, y:p.y};
      drag.y -= drag.lift;
      try{ cv.setPointerCapture(e.pointerId); }catch(_){}
      play('pick');
    }
  });
  e.preventDefault();
});
cv.addEventListener('pointermove', e=>{
  if(!drag || e.pointerId !== drag.id) return;
  const p = toGame(e); drag.x = p.x; drag.y = p.y - drag.lift;
  const h = cribAt(drag.x, drag.y);
  if(h && h !== hover) play('hover');
  hover = h;
});
function endDrag(e, cancel){
  if(!drag || e.pointerId !== drag.id) return;
  const b = cancel ? null : cribAt(drag.x, drag.y);
  if(b && state === 'play'){
    if(drag.kind === 'paci'){ calm(b); charge.paci = 0; play('paci'); play('suck'); setTimeout(()=>play('laugh', b.pitch), 800); }
    else give(b, drag.kind);
  }else play('drop');
  drag = null; hover = null;
}
cv.addEventListener('pointerup', e=>endDrag(e, false));
cv.addEventListener('pointercancel', e=>endDrag(e, true));

// ---------- buttons / menus ----------
function pause(){ if(state !== 'play') return; play('click'); state = 'paused'; drag = null; hover = null; $('paused').hidden = false; }
function resume(){ if(state !== 'paused') return; play('click'); state = 'play'; $('paused').hidden = true; last = performance.now(); }
$('bStart').onclick = startGame;
$('bAgain').onclick = startGame;
$('bPause').onclick = pause;
$('bResume').onclick = resume;
function setMute(m){ muted = m; $('bMute').textContent = m ? '×' : '♪'; if(master) master.gain.value = m ? 0 : .8; save(); }
$('bMute').onclick = ()=>{ if(!muted) play('click'); setMute(!muted); if(!muted) play('click'); };
setMute(muted);
document.addEventListener('visibilitychange', ()=>{ if(document.hidden) pause(); });
addEventListener('keydown', e=>{
  if(e.key === 'p' || e.key === 'Escape'){ state === 'play' ? pause() : resume(); }
  if((e.key === 'Enter' || e.key === ' ') && (state === 'menu' || (state === 'over' && !$('over').hidden))){ e.preventDefault(); startGame(); }
});
$('mBest').textContent = best ? 'BEST: ' + best : '';

// demo baby sleeping behind the start menu
resize();
babies = [newBaby(true)]; layout(true);

// ---------- loop ----------
let last = performance.now();
function frame(now){
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if(state !== 'paused') update(dt);
  render(now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test hook for automated checks
window.__crib = { get layout(){ return {PORTRAIT, W, H, SZ, IS, NEED_Y, sc: babies[0] && babies[0].sc}; }, sfx: SFX, get crying(){ return babies.filter(b=>activeNeeds(b).length && b.sleepT <= 0).length; }, get state(){ return state; }, get babies(){ return babies; }, give, addBaby, get score(){ return score; }, charge:()=>charge, setCharge(c){ Object.assign(charge, c); }, usePower, get mom(){ return mom; } };
})();
