/* Offshore Bell — synthesised in WebAudio (source: DeepBrain/open-sound/offshore-bell). Rings once per page load.
   Browsers block sound before the visitor interacts, so: try on load; if blocked, ring on the first click/tap/key. */
(function(){
"use strict";
var AC=null, noiseCache=null;
function getCtx(){
  if(AC) return AC;
  try{ AC=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ AC=null; }
  return AC;
}
function noise(ac){                    // 2 s of white noise, level-normalised across sample rates
  if(noiseCache && noiseCache.sampleRate===ac.sampleRate) return noiseCache;
  var b=ac.createBuffer(1, Math.floor(ac.sampleRate*2), ac.sampleRate), d=b.getChannelData(0),
      k=Math.sqrt(ac.sampleRate/48000);
  for(var i=0;i<d.length;i++) d[i]=(Math.random()*2-1)*k;
  noiseCache=b; return b;
}
function curve(pts, step){             // [[t,v]…] → evenly sampled Float32Array for setValueCurveAtTime
  var T=pts[pts.length-1][0], n=Math.max(2,Math.round(T/step)+1), a=new Float32Array(n), j=0;
  for(var i=0;i<n;i++){
    var t=i*T/(n-1);
    while(j<pts.length-2 && t>pts[j+1][0]) j++;
    var p=pts[j], q=pts[j+1], u=(t-p[0])/((q[0]-p[0])||1);
    a[i]=p[1]+(q[1]-p[1])*Math.min(1,Math.max(0,u));
  }
  return {a:a, T:T};
}

/* bell: inharmonic partials of a small bronze bell — [Hz, level, decay time constant s] */
var BELL=[[656,0.004,0.9],[1281,0.006,0.8],[2088,0.016,1.05],[3035,0.024,0.30],[3041,0.007,0.30],
          [4097,0.024,0.22],[4089,0.006,0.22],[5244,0.011,0.12],[5258,0.004,0.12],[6460,0.005,0.07]];
/* hull creaks: a ratchet that slows as she comes off the ways — [time s, strength] */
var CREAKS=[[0.408,0.8],[0.456,0.9],[0.720,1.3],[0.816,1.0],[0.912,0.7],[1.008,0.6],[1.152,0.4],[1.296,0.25]];

function shipCreated(ac, dest, t0, o){
  o=o||{};
  var level=o.level||1, bellK=o.bell||1, ring=o.ring||1, hullK=o.hull||1, thumpK=o.thump||1,
      waterK=o.water||1, tail=o.tail||0, END=1.33+tail, nb=noise(ac), stopAt=t0+END+0.45;
  var out=ac.createGain(); out.gain.value=level; out.connect(dest);
  var lim=ac.createDynamicsCompressor();          // safety only: sits far above the normal peak
  lim.threshold.value=-4; lim.knee.value=2; lim.ratio.value=12; lim.attack.value=0.002; lim.release.value=0.1;
  lim.connect(out);
  var body=ac.createGain(); body.connect(lim);    // water + hull bus, faded at the end
  body.gain.setValueAtTime(1,t0+END); body.gain.linearRampToValueAtTime(0,t0+END+0.13);
  var bell=ac.createGain(); bell.connect(lim);    // the bell rings a little past the water
  bell.gain.value=bellK;
  bell.gain.setValueAtTime(bellK,t0+END); bell.gain.linearRampToValueAtTime(0,t0+END+0.16+0.2*(ring-1));

  function src(offset){ var s=ac.createBufferSource(); s.buffer=nb; s.loop=true;
    s.start(t0, offset||0); s.stop(stopAt); return s; }
  function filt(type,f,q){ var b=ac.createBiquadFilter(); b.type=type; b.frequency.value=f;
    if(q!=null) b.Q.value=q; return b; }

  /* ── bell: struck at 0 and again at 0.70 ── */
  function strike(ts, k){
    for(var i=0;i<BELL.length;i++){
      var p=BELL[i], os=ac.createOscillator(), g=ac.createGain();
      os.type='sine'; os.frequency.value=p[0];
      g.gain.setValueAtTime(0,ts); g.gain.linearRampToValueAtTime(p[1]*k, ts+0.0025);
      g.gain.setTargetAtTime(0, ts+0.0025, p[2]*ring);
      os.connect(g); g.connect(bell); os.start(ts); os.stop(stopAt);
    }
    var s=src(Math.random()), hp=filt('highpass',3500,0.7), g2=ac.createGain();   // clapper tick
    g2.gain.setValueAtTime(0,t0); g2.gain.setValueAtTime(0.05*k,ts);
    g2.gain.exponentialRampToValueAtTime(0.0005,ts+0.02); g2.gain.setValueAtTime(0,ts+0.021);
    s.connect(hp); hp.connect(g2); g2.connect(bell);
  }
  strike(t0, 1.0);
  strike(t0+0.70, 1.15);

  /* ── water: she hits the water at 0.3 s, the rush dies back by ~1.05 s ── */
  var W=[[0,0.02],[0.10,0.035],[0.20,0.06],[0.285,0.09],[0.31,0.22],[0.34,0.26],[0.40,0.22],[0.49,0.24],
         [0.55,0.13],[0.62,0.105],[0.80,0.115],[0.92,0.125],[1.00,0.075],[1.06,0.03],[1.20,0.011],[1.33,0.005]];
  if(tail){ W=W.map(function(p){ return [p[0]<0.92?p[0]:p[0]+tail*(p[0]-0.92)/(1.33-0.92), p[1]]; }); }
  var wc=curve(W,0.01);
  for(var i=0;i<wc.a.length;i++) wc.a[i]*=waterK;
  var wg=ac.createGain(); wg.gain.setValueAtTime(0,t0); wg.gain.setValueCurveAtTime(wc.a,t0,wc.T);
  var lump=ac.createGain(); lump.gain.value=1;                 // uneven, like broken water
  [[9.5,0.16],[15.7,0.11]].forEach(function(l){ var lf=ac.createOscillator(), lg=ac.createGain();
    lf.frequency.value=l[0]; lg.gain.value=l[1]; lf.connect(lg); lg.connect(lump.gain); lf.start(t0); lf.stop(stopAt); });
  var w1=src(0.37), hp1=filt('highpass',130,0.6), lp1=filt('lowpass',1050,0.6), pk=filt('peaking',430,0.8);
  pk.gain.value=3;
  w1.connect(hp1); hp1.connect(lp1); lp1.connect(pk); pk.connect(wg);
  var w2=src(1.21), bp2=filt('bandpass',3200,0.5), sg=ac.createGain(); sg.gain.value=0.10;   // spray
  w2.connect(bp2); bp2.connect(sg); sg.connect(wg);
  wg.connect(lump); lump.connect(body);

  /* ── low end: the hull settling, 0.47 s on ── */
  var th=ac.createOscillator(), tg=ac.createGain(); th.type='sine';
  th.frequency.setValueAtTime(92,t0+0.47); th.frequency.exponentialRampToValueAtTime(52,t0+0.95);
  tg.gain.setValueAtTime(0,t0); tg.gain.setValueAtTime(0,t0+0.46);
  tg.gain.linearRampToValueAtTime(0.012*thumpK,t0+0.49); tg.gain.setTargetAtTime(0,t0+0.52,0.16);
  th.connect(tg); tg.connect(body); th.start(t0+0.45); th.stop(stopAt);
  var w3=src(0.83), lp3=filt('lowpass',150,0.8), lg3=ac.createGain();
  lg3.gain.setValueAtTime(0.07,t0); lg3.gain.setValueAtTime(0.07,t0+0.44);
  lg3.gain.linearRampToValueAtTime(0.22*thumpK,t0+0.50);
  lg3.gain.linearRampToValueAtTime(0.13*thumpK,t0+0.95);
  lg3.gain.linearRampToValueAtTime(0.06,t0+1.10+tail);
  lg3.gain.linearRampToValueAtTime(0.02,t0+1.33+tail);
  w3.connect(lp3); lp3.connect(lg3); lg3.connect(body);

  /* ── hull creaks: short resonant squeaks with a dry tick on each ── */
  var cres=filt('bandpass',1100,7), cg=ac.createGain(), cs=src(0.55);
  var ctk=filt('highpass',1600,0.7), tk=ac.createGain(), cs2=src(1.62);
  cg.gain.setValueAtTime(0,t0); tk.gain.setValueAtTime(0,t0);
  var sq=ac.createOscillator(), sqg=ac.createGain(); sq.type='sawtooth'; sq.frequency.setValueAtTime(1130,t0);
  sqg.gain.setValueAtTime(0,t0);
  CREAKS.forEach(function(c){
    var t=t0+c[0], a=c[1]*hullK;
    cg.gain.setValueAtTime(0,t-0.004); cg.gain.linearRampToValueAtTime(1.0*a,t+0.004);
    cg.gain.exponentialRampToValueAtTime(0.002,t+0.050); cg.gain.setValueAtTime(0,t+0.051);
    tk.gain.setValueAtTime(0,t-0.002); tk.gain.linearRampToValueAtTime(0.11*a,t+0.002);
    tk.gain.exponentialRampToValueAtTime(0.0008,t+0.022); tk.gain.setValueAtTime(0,t+0.023);
    sq.frequency.setValueAtTime(1150,t-0.004); sq.frequency.linearRampToValueAtTime(1075,t+0.045);
    sqg.gain.setValueAtTime(0,t-0.004); sqg.gain.linearRampToValueAtTime(0.010*a,t+0.006);
    sqg.gain.exponentialRampToValueAtTime(0.0003,t+0.045); sqg.gain.setValueAtTime(0,t+0.046);
  });
  cs.connect(cres); cres.connect(cg); cg.connect(body);
  cs2.connect(ctk); ctk.connect(tk); tk.connect(body);
  var sqf=filt('lowpass',2600,0.7); sq.connect(sqf); sqf.connect(sqg); sqg.connect(body);
  sq.start(t0); sq.stop(stopAt);
  if(hullK>1.2){                                   // heavier-hull variant: a low timber groan under it
    var gr=ac.createOscillator(), gf=filt('lowpass',320,2), gg=ac.createGain(); gr.type='sawtooth';
    gr.frequency.setValueAtTime(74,t0+0.30); gr.frequency.linearRampToValueAtTime(55,t0+1.1);
    gg.gain.setValueAtTime(0,t0); gg.gain.setValueAtTime(0,t0+0.30);
    gg.gain.linearRampToValueAtTime(0.05*(hullK-1),t0+0.42); gg.gain.linearRampToValueAtTime(0,t0+1.15);
    gr.connect(gf); gf.connect(gg); gg.connect(body); gr.start(t0+0.3); gr.stop(stopAt);
  }
  return END+0.45;                                 // seconds until everything has stopped
}

var A14={hull:2.2, thump:4, tail:0.5, ring:1.5, level:3.5, bell:1.8};
var done=false;
function ring(){
  if(done) return; var ac=getCtx(); if(!ac) return;
  var p=ac.state==="suspended"?ac.resume():Promise.resolve();
  p.then(function(){ if(done||ac.state!=="running") return; done=true;
    shipCreated(ac, ac.destination, ac.currentTime+0.03, A14); off(); }).catch(function(){});
}
var EV=["pointerdown","keydown","touchend"];
function off(){ EV.forEach(function(e){ window.removeEventListener(e,ring,true); }); }
EV.forEach(function(e){ window.addEventListener(e,ring,true); });
if(document.readyState==="complete") ring(); else window.addEventListener("load",ring);
})();
