/* Kül ve Kıvılcım — v10 ses çekirdeği (Köz Stüdyo)
 * - Tek paylaşılan AudioContext: eski katmanlar `new AudioContext()` dese de hepsi buna bağlanır.
 * - iOS kilidi: ilk dokunuşta bağlam açılır, sessiz arabellek çalınır, ses oturumu "playback" yapılır.
 * - Prosedürel müzik: ateş seviyesine, köyün büyüklüğüne ve bölgeye göre değişen arka plan müziği.
 * - Prosedürel efektler: AudioLibrary'deki her olay (odun kesme, ateş, inşa, savaş...) için sentez ses.
 * Bu dosya <head> içinde, diğer tüm betiklerden önce yüklenir.
 */
(function () {
  'use strict';
  var Native = window.AudioContext || window.webkitAudioContext;
  var SETTINGS_KEY = 'kvk_audio_v10';
  var settings = { music: true, sfx: true };
  try { var s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); if (s) { settings.music = s.music !== false; settings.sfx = s.sfx !== false; } } catch (e) {}

  var KvkSound = window.KvkSound = {
    settings: settings,
    ctx: null, master: null, sfxBus: null, musicBus: null, verb: null, unlocked: false,
    available: !!Native
  };
  if (!Native) return;

  var realDestGetter = null;
  try {
    var proto = window.BaseAudioContext ? window.BaseAudioContext.prototype : Native.prototype;
    var d = Object.getOwnPropertyDescriptor(proto, 'destination') || Object.getOwnPropertyDescriptor(Native.prototype, 'destination');
    realDestGetter = d && d.get;
  } catch (e) {}

  function build() {
    if (KvkSound.ctx) return KvkSound.ctx;
    var ctx;
    try { ctx = new Native({ latencyHint: 'interactive' }); } catch (e) { ctx = new Native(); }
    var realDest = realDestGetter ? realDestGetter.call(ctx) : ctx.destination;
    var master = ctx.createGain(); master.gain.value = 0.9;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    master.connect(comp); comp.connect(realDest);
    var sfxBus = ctx.createGain(); sfxBus.gain.value = settings.sfx ? 1 : 0; sfxBus.connect(master);
    var musicBus = ctx.createGain(); musicBus.gain.value = settings.music ? 0.55 : 0; musicBus.connect(master);
    // Basit "oda yankısı": geri beslemeli iki gecikme hattı
    var verbIn = ctx.createGain(); verbIn.gain.value = 1;
    var dl1 = ctx.createDelay(1.0), dl2 = ctx.createDelay(1.0), fb1 = ctx.createGain(), fb2 = ctx.createGain(), lp = ctx.createBiquadFilter(), wet = ctx.createGain();
    dl1.delayTime.value = 0.29; dl2.delayTime.value = 0.43; fb1.gain.value = 0.38; fb2.gain.value = 0.33; lp.type = 'lowpass'; lp.frequency.value = 2400; wet.gain.value = 0.32;
    verbIn.connect(dl1); verbIn.connect(dl2); dl1.connect(fb1); fb1.connect(lp); dl2.connect(fb2); fb2.connect(lp); lp.connect(dl1); lp.connect(dl2);
    dl1.connect(wet); dl2.connect(wet); wet.connect(musicBus);
    KvkSound.ctx = ctx; KvkSound.master = master; KvkSound.sfxBus = sfxBus; KvkSound.musicBus = musicBus; KvkSound.verb = verbIn;
    // Eski katmanlar ctx.destination'a bağlanır: onları efekt kanalına yönlendir (ayarlardan kısılabilsin).
    try { Object.defineProperty(ctx, 'destination', { configurable: true, get: function () { return sfxBus; } }); } catch (e) {}
    ctx.close = function () { return Promise.resolve(); };
    try {
      ctx.addEventListener('statechange', function () {
        if (ctx.state === 'running' && !KvkSound.unlocked) { KvkSound.unlocked = true; if (KvkSound.music) KvkSound.music.kick(); }
      });
    } catch (e) {}
    return ctx;
  }

  // Bütün `new AudioContext()` çağrıları aynı bağlamı döndürsün (iOS'ta 4-6 bağlam sınırı var ve
  // jestsiz açılan bağlamlar hep askıda kalıyordu: seslerin çıkmamasının asıl nedeni buydu).
  function SharedAudioContext() { return build(); }
  SharedAudioContext.prototype = Native.prototype;
  try { window.AudioContext = SharedAudioContext; } catch (e) {}
  try { window.webkitAudioContext = SharedAudioContext; } catch (e) {}

  // ---------- iOS kilit açma ----------
  var silentEl = null;
  function setSession() {
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
  }
  function playSilent() {
    try {
      if (!silentEl) {
        silentEl = document.createElement('audio');
        silentEl.setAttribute('x-webkit-airplay', 'deny');
        silentEl.setAttribute('playsinline', '');
        silentEl.setAttribute('webkit-playsinline', '');
        silentEl.preload = 'auto'; silentEl.loop = true;
        silentEl.src = 'kvk-silence.wav';
        silentEl.style.display = 'none';
        (document.body || document.documentElement).appendChild(silentEl);
      }
      if (silentEl.paused) { var p = silentEl.play(); if (p && p.catch) p.catch(function () {}); }
    } catch (e) {}
  }
  function unlock() {
    var ctx = build();
    setSession();
    try {
      if (ctx.state !== 'running') {
        var pr = ctx.resume();
        if (pr && pr.then) pr.then(function () { if (!KvkSound.unlocked && ctx.state === 'running') { KvkSound.unlocked = true; Music.kick(); } }, function () {});
      }
    } catch (e) {}
    try {
      var b = ctx.createBuffer(1, 1, 22050), src = ctx.createBufferSource();
      src.buffer = b; src.connect(KvkSound.master); src.start(0);
    } catch (e) {}
    // Sessiz <audio> hilesi: iPhone'un uygulama içi web görünümünde Web Audio yalnızca "ortam sesi"
    // sayılır ve sessiz tuşu açıkken kısılır. Döngüde çalan bir <audio> öğesi oturumu "oynatma"ya
    // çevirir; böylece müzik ve efektler sessiz modda da duyulur. audioSession olsa da her zaman yapılır.
    playSilent();
    if (ctx.state === 'running' && !KvkSound.unlocked) { KvkSound.unlocked = true; Music.kick(); }
  }
  KvkSound.diag = function () {
    var c = KvkSound.ctx;
    return { ctx: c ? c.state : 'yok', silent: silentEl ? (silentEl.paused ? 'durdu' : 'çalıyor') : 'yok',
      session: navigator.audioSession ? navigator.audioSession.type : '-', music: settings.music, sfx: settings.sfx };
  };
  ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, function () { if (!KvkSound.ctx || KvkSound.ctx.state !== 'running') unlock(); else if (!KvkSound.unlocked) { KvkSound.unlocked = true; Music.kick(); } }, { capture: true, passive: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (!KvkSound.ctx) return;
    if (document.hidden) { try { KvkSound.ctx.suspend(); } catch (e) {} try { if (silentEl) silentEl.pause(); } catch (e) {} }
    else { try { KvkSound.ctx.resume(); } catch (e) {} if (KvkSound.unlocked) playSilent(); }
  });

  // ---------- Yardımcı sentez parçaları ----------
  var noiseBuf = null;
  function noise() {
    var ctx = KvkSound.ctx;
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      var dd = noiseBuf.getChannelData(0);
      for (var i = 0; i < dd.length; i++) dd[i] = Math.random() * 2 - 1;
    }
    var n = ctx.createBufferSource(); n.buffer = noiseBuf; return n;
  }
  function env(g, t, a, peak, dec, sustain) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain || 0.0001), t + a + dec);
  }
  function ready() { return KvkSound.ctx && KvkSound.ctx.state === 'running'; }
  function osc(type, f, t, dur, vol, out, slideTo, detune) {
    var ctx = KvkSound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (detune) o.detune.value = detune;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env(g, t, Math.min(0.01, dur * 0.2), vol, dur);
    o.connect(g); g.connect(out || KvkSound.sfxBus); o.start(t); o.stop(t + dur + 0.05);
    return g;
  }
  function burst(t, dur, vol, ftype, f, q, out, fTo) {
    var ctx = KvkSound.ctx, n = noise(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = ftype || 'bandpass'; bp.frequency.setValueAtTime(f || 1000, t); bp.Q.value = q || 1;
    if (fTo) bp.frequency.exponentialRampToValueAtTime(fTo, t + dur);
    env(g, t, 0.003, vol, dur);
    n.connect(bp); bp.connect(g); g.connect(out || KvkSound.sfxBus);
    n.start(t, Math.random() * 1.5); n.stop(t + dur + 0.05);
  }

  // ---------- Efektler ----------
  var Sfx = {
    chop: function (t, v) { // balta ağaca
      v = v || 1;
      osc('sine', 150, t, 0.16, 0.55 * v, null, 60);
      burst(t, 0.09, 0.7 * v, 'bandpass', 1500, 1.4);
      burst(t + 0.005, 0.22, 0.18 * v, 'bandpass', 420, 3);
      osc('triangle', 780, t, 0.05, 0.08 * v, null, 520);
    },
    crackle: function (t, n, v) {
      for (var i = 0; i < n; i++) burst(t + Math.random() * 0.5, 0.02 + Math.random() * 0.03, (0.12 + Math.random() * 0.2) * (v || 1), 'bandpass', 1400 + Math.random() * 3200, 2.5);
    },
    whoosh: function (t, dur, v, f0, f1) { burst(t, dur, v, 'bandpass', f0 || 300, 1.2, null, f1 || 2400); },
    hammer: function (t, v) { v = v || 1; osc('square', 1900, t, 0.06, 0.1 * v, null, 1700); osc('sine', 3150, t, 0.25, 0.08 * v); burst(t, 0.05, 0.4 * v, 'highpass', 2500, 0.7); osc('sine', 110, t, 0.12, 0.35 * v, null, 70); },
    coin: function (t, v) { osc('sine', 1975, t, 0.18, 0.12 * (v || 1)); osc('sine', 2637, t + 0.06, 0.3, 0.1 * (v || 1)); },
    step: function (t, v) { burst(t, 0.07, 0.3 * (v || 1), 'lowpass', 900, 0.7); osc('sine', 90, t, 0.06, 0.15 * (v || 1)); },
    thud: function (t, v) { osc('sine', 120, t, 0.25, 0.7 * (v || 1), null, 45); burst(t, 0.1, 0.35 * (v || 1), 'lowpass', 600, 0.7); },
    clang: function (t, v) { v = v || 1; [523, 1187, 2093, 2950].forEach(function (f, i) { osc('sine', f * (0.98 + Math.random() * 0.04), t, 0.45 - i * 0.08, 0.09 * v); }); burst(t, 0.04, 0.4 * v, 'highpass', 3000, 0.5); },
    swish: function (t, v) { burst(t, 0.18, 0.35 * (v || 1), 'bandpass', 600, 1.5, null, 3800); },
    shot: function (t, v) { burst(t, 0.25, 0.9 * (v || 1), 'lowpass', 2600, 0.6, null, 300); osc('sine', 80, t, 0.2, 0.6 * (v || 1), null, 40); },
    laser: function (t, v) { osc('sawtooth', 1600, t, 0.2, 0.12 * (v || 1), null, 200); },
    chime: function (t, notes, v, type) { (notes || [523.25, 659.25, 783.99]).forEach(function (f, i) { osc(type || 'triangle', f, t + i * 0.09, 0.6, 0.12 * (v || 1)); }); },
    rumble: function (t, dur, v) { burst(t, dur, 0.6 * (v || 1), 'lowpass', 220, 0.8); osc('sawtooth', 48, t, dur, 0.12 * (v || 1)); },
    crunch: function (t, v) { for (var i = 0; i < 4; i++) burst(t + i * 0.045, 0.04, 0.3 * (v || 1), 'bandpass', 1800 + Math.random() * 1500, 1.8); },
    sparkle: function (t, v) { for (var i = 0; i < 6; i++) osc('sine', 1600 + Math.random() * 2600, t + i * 0.05, 0.25, 0.05 * (v || 1)); },
    ui: function (t) { osc('sine', 900, t, 0.05, 0.08, null, 620); burst(t, 0.015, 0.05, 'highpass', 4000, 0.7); },
    stinger: function (t, kind) {
      var dark = kind === 'danger';
      var base = dark ? [146.83, 155.56, 220] : [220, 277.18, 329.63];
      base.forEach(function (f, i) { osc(dark ? 'sawtooth' : 'triangle', f, t + i * 0.02, 1.6, dark ? 0.06 : 0.07); });
      if (dark) Sfx.thud(t, 0.8);
    }
  };

  function playKey(key) {
    if (!settings.sfx || !ready()) return;
    var t = KvkSound.ctx.currentTime + 0.01, i;
    if (!key) return;
    if (key === 'GATHER_WOOD') { Sfx.chop(t, 1); Sfx.chop(t + 0.32, 0.9); Sfx.chop(t + 0.62, 0.8); burst(t + 0.9, 0.35, 0.18, 'bandpass', 700, 0.8); return; }
    if (key === 'LIGHT_FIRE') { Sfx.whoosh(t, 0.5, 0.45, 200, 2600); osc('sine', 160, t, 0.6, 0.18, null, 260); Sfx.crackle(t + 0.15, 9, 1); return; }
    if (key === 'STOKE_FIRE') { Sfx.thud(t, 0.6); Sfx.whoosh(t + 0.05, 0.35, 0.25, 300, 1800); Sfx.crackle(t + 0.1, 7, 0.9); return; }
    if (key === 'CHECK_TRAPS') { burst(t, 0.3, 0.25, 'bandpass', 1200, 0.8); osc('square', 2400, t + 0.25, 0.04, 0.06); osc('square', 1800, t + 0.3, 0.05, 0.06); return; }
    if (key === 'BUILD') { Sfx.hammer(t); Sfx.hammer(t + 0.22, 0.9); Sfx.hammer(t + 0.44, 1); Sfx.chime(t + 0.62, [392, 523.25, 659.25], 0.7); return; }
    if (key === 'CRAFT') { for (i = 0; i < 3; i++) burst(t + i * 0.12, 0.1, 0.22, 'bandpass', 2200 - i * 300, 3); Sfx.clang(t + 0.4, 0.6); return; }
    if (key === 'BUY') { Sfx.coin(t); Sfx.coin(t + 0.12, 0.8); Sfx.coin(t + 0.22, 0.6); return; }
    if (key === 'EMBARK') { for (i = 0; i < 4; i++) Sfx.step(t + i * 0.22, 0.9); Sfx.chime(t + 0.2, [293.66, 440, 587.33], 0.8, 'sawtooth'); return; }
    if (key.indexOf('FOOTSTEPS') === 0) { Sfx.step(t, 0.8); Sfx.step(t + 0.16, 0.6); return; }
    if (key === 'EAT_MEAT') { Sfx.crunch(t, 1); Sfx.crunch(t + 0.25, 0.8); return; }
    if (key === 'USE_MEDS') { Sfx.sparkle(t, 1.2); osc('sine', 523.25, t, 0.4, 0.08, null, 784); return; }
    if (key.indexOf('WEAPON_UNARMED') === 0) { Sfx.swish(t, 0.6); Sfx.thud(t + 0.08, 0.8); return; }
    if (key.indexOf('WEAPON_MELEE') === 0) { Sfx.swish(t, 0.9); Sfx.clang(t + 0.1, 0.8); return; }
    if (key.indexOf('WEAPON_RANGED') === 0) { var r = key.slice(-1); if (r === '3') Sfx.laser(t); else Sfx.shot(t); return; }
    if (key === 'DEATH') { osc('sawtooth', 220, t, 1.4, 0.12, null, 55); Sfx.thud(t, 1); return; }
    if (key === 'REINFORCE_HULL') { Sfx.hammer(t); Sfx.clang(t + 0.2, 1); return; }
    if (key === 'UPGRADE_ENGINE') { osc('sawtooth', 80, t, 0.8, 0.12, null, 320); Sfx.clang(t + 0.6, 0.6); return; }
    if (key === 'LIFT_OFF') { Sfx.rumble(t, 2.5, 1); osc('sawtooth', 60, t, 2.5, 0.08, null, 400); return; }
    if (key.indexOf('ASTEROID_HIT') === 0) { Sfx.thud(t, 1); Sfx.crunch(t, 1); return; }
    if (key === 'CRASH') { Sfx.rumble(t, 1.4, 1.2); Sfx.clang(t, 1); return; }
    if (key.indexOf('LANDMARK_') === 0) { Sfx.stinger(t, 'mystery'); return; }
    if (key.indexOf('EVENT_') === 0) {
      var danger = /BEAST|SOLDIER|THIEF|PLAGUE|SICKNESS|FIRE|NOISES/.test(key);
      Sfx.stinger(t, danger ? 'danger' : 'mystery'); return;
    }
    if (key.indexOf('ENCOUNTER_') === 0) { Sfx.stinger(t, 'danger'); return; }
    Sfx.ui(t);
  }

  // ---------- Prosedürel müzik ----------
  // Ölçekler (Hz) — D dorian / D minör pentatonik tabanlı
  function n2f(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  var MOODS = {
    cold:     { bpm: 52, root: 38, prog: [[0, 7, 15], [-2, 5, 14], [-4, 3, 12], [-5, 2, 10]], mel: [0, 3, 5, 7, 10, 12], melP: 0.12, drum: 0, wind: 0.11, crackle: 0, pad: 0.05, padType: 'triangle', bright: 700 },
    ember:    { bpm: 60, root: 38, prog: [[0, 7, 15], [-2, 5, 14], [-4, 3, 12], [-2, 5, 14]], mel: [0, 3, 5, 7, 10, 12, 15], melP: 0.25, drum: 0, wind: 0.06, crackle: 0.5, pad: 0.06, padType: 'triangle', bright: 1100 },
    hearth:   { bpm: 72, root: 38, prog: [[0, 7, 15], [5, 9, 12], [-2, 5, 14], [3, 7, 10]], mel: [0, 2, 3, 5, 7, 9, 10, 12, 14], melP: 0.42, drum: 0, wind: 0.03, crackle: 0.9, pad: 0.065, padType: 'triangle', bright: 1500 },
    forest:   { bpm: 64, root: 40, prog: [[0, 7, 15], [-4, 3, 12], [-2, 5, 14], [0, 7, 14]], mel: [0, 3, 5, 7, 10, 12], melP: 0.22, drum: 0, wind: 0.08, crackle: 0, pad: 0.055, padType: 'sine', bright: 900, birds: 0.18 },
    village:  { bpm: 84, root: 38, prog: [[0, 7, 16], [5, 9, 12], [7, 11, 14], [0, 7, 16]], mel: [0, 2, 4, 7, 9, 12, 14], melP: 0.55, drum: 0.6, wind: 0.02, crackle: 0.3, pad: 0.06, padType: 'triangle', bright: 1800, birds: 0.08 },
    path:     { bpm: 66, root: 36, prog: [[0, 7, 15], [1, 8, 13], [0, 7, 15], [-2, 5, 13]], mel: [0, 1, 5, 7, 8, 12], melP: 0.2, drum: 0.25, wind: 0.1, crackle: 0, pad: 0.05, padType: 'sawtooth', bright: 800 },
    world:    { bpm: 58, root: 35, prog: [[0, 7, 15], [1, 8, 13], [-2, 5, 12], [0, 6, 15]], mel: [0, 1, 5, 7, 8, 12], melP: 0.16, drum: 0.2, wind: 0.13, crackle: 0, pad: 0.05, padType: 'sawtooth', bright: 650 },
    space:    { bpm: 96, root: 45, prog: [[0, 7, 16], [-3, 4, 12], [-7, 0, 9], [-5, 2, 11]], mel: [0, 4, 7, 11, 12, 16, 19], melP: 0.7, drum: 0, wind: 0, crackle: 0, pad: 0.05, padType: 'sawtooth', bright: 2400, arp: true },
    ending:   { bpm: 54, root: 41, prog: [[0, 7, 16], [5, 12, 16], [-3, 7, 12], [-5, 7, 14]], mel: [0, 2, 4, 7, 9, 12, 14, 16], melP: 0.35, drum: 0, wind: 0.02, crackle: 0, pad: 0.07, padType: 'triangle', bright: 1600 }
  };
  var MUSIC_MAP = {
    MUSIC_FIRE_DEAD: 'cold', MUSIC_FIRE_SMOLDERING: 'ember', MUSIC_FIRE_FLICKERING: 'ember', MUSIC_FIRE_BURNING: 'hearth', MUSIC_FIRE_ROARING: 'hearth',
    MUSIC_SILENT_FOREST: 'forest', MUSIC_LONELY_HUT: 'forest', MUSIC_TINY_VILLAGE: 'village', MUSIC_MODEST_VILLAGE: 'village', MUSIC_LARGE_VILLAGE: 'village', MUSIC_RAUCOUS_VILLAGE: 'village',
    MUSIC_DUSTY_PATH: 'path', MUSIC_WORLD: 'world', MUSIC_SHIP: 'space', MUSIC_SPACE: 'space', MUSIC_ENDING: 'ending'
  };

  var Music = KvkSound.music = {
    mood: 'cold', bar: 0, beat: 0, nextT: 0, timer: null, tension: 0, windNode: null, windGain: null, windFilter: null, level: 1,
    setMood: function (m) {
      if (!MOODS[m]) return;
      this.mood = m;
      this.updateWind();
    },
    kick: function () { if (settings.music) this.start(); },
    start: function () {
      if (this.timer || !ready()) return;
      this.nextT = KvkSound.ctx.currentTime + 0.15;
      var self = this;
      this.timer = setInterval(function () { self.schedule(); }, 90);
      this.updateWind();
    },
    stop: function () { if (this.timer) { clearInterval(this.timer); this.timer = null; } this.updateWind(); },
    updateWind: function () {
      if (!ready()) return;
      var ctx = KvkSound.ctx, M = MOODS[this.mood];
      if (!this.windNode) {
        var n = noise(); n.loop = true;
        var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.value = 500;
        var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 260; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
        var g = ctx.createGain(); g.gain.value = 0.0001;
        n.connect(f); f.connect(g); g.connect(KvkSound.musicBus); n.start();
        this.windNode = n; this.windGain = g; this.windFilter = f;
      }
      var target = (this.timer && settings.music) ? (M.wind || 0) : 0.0001;
      this.windGain.gain.setTargetAtTime(Math.max(0.0001, target), ctx.currentTime, 1.2);
    },
    schedule: function () {
      if (!ready() || !settings.music) return;
      var ctx = KvkSound.ctx, M = MOODS[this.mood], spb = 60 / M.bpm;
      while (this.nextT < ctx.currentTime + 0.4) {
        this.playBeat(this.nextT, M, spb);
        this.nextT += spb / 2; // sekizlik
        this.beat++;
        if (this.beat % 8 === 0) this.bar++;
      }
    },
    playBeat: function (t, M, spb) {
      var b8 = this.beat % 8, chord = M.prog[this.bar % M.prog.length], root = M.root;
      var out = KvkSound.musicBus;
      if (b8 === 0) {
        // pad akoru (2 ölçü boyunca)
        var dur = spb * 4.2;
        chord.forEach(function (iv) { padVoice(n2f(root + 12 + iv), t, dur, M); });
        // bas
        bassVoice(n2f(root + chord[0]), t, spb * 3.6, M);
      }
      // melodi
      if (M.arp) {
        var arpN = [0, 1, 2, 1][b8 % 4];
        pluck(n2f(root + 24 + chord[arpN] + (b8 >= 4 ? 12 : 0)), t, 0.35, 0.045, M);
      } else if ((b8 % 2 === 0 || Math.random() < 0.3) && Math.random() < M.melP) {
        var deg = M.mel[Math.floor(Math.random() * M.mel.length)];
        pluck(n2f(root + 24 + deg), t, spb * 1.6, 0.06, M);
      }
      // davul
      if (M.drum) {
        if (b8 === 0 || b8 === 4) drumVoice(t, 0.5 * M.drum, 1);
        if ((b8 === 3 || b8 === 7) && Math.random() < 0.6) drumVoice(t, 0.25 * M.drum, 2);
        if (b8 % 2 === 1 && Math.random() < 0.5) burstTo(t, 0.03, 0.05 * M.drum, 'highpass', 6000, out);
      }
      // ateş çıtırtısı
      if (M.crackle && Math.random() < M.crackle * 0.5) {
        for (var i = 0; i < 2; i++) burstTo(t + Math.random() * spb * 0.5, 0.02, 0.05 + Math.random() * 0.06, 'bandpass', 1600 + Math.random() * 3000, out);
      }
      // kuş sesi
      if (M.birds && Math.random() < M.birds * 0.12) bird(t);
      // gerilim katmanı (olay/karşılaşma müziği)
      if (this.tension > 0 && b8 % 2 === 0) {
        heartbeat(t, 0.25 * this.tension);
      }
    }
  };
  function burstTo(t, dur, vol, ft, f, out) { burst(t, dur, vol, ft, f, 2, out); }
  function padVoice(f, t, dur, M) {
    var ctx = KvkSound.ctx, g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = M.bright; lp.Q.value = 0.5;
    [-7, 7].forEach(function (dt) { var o = ctx.createOscillator(); o.type = M.padType; o.frequency.value = f; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + 0.1); });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(M.pad * (M.padType === 'sawtooth' ? 0.45 : 1), t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    lp.connect(g); g.connect(KvkSound.musicBus); g.connect(KvkSound.verb);
  }
  function bassVoice(f, t, dur, M) {
    var ctx = KvkSound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(KvkSound.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }
  function pluck(f, t, dur, vol, M) {
    var ctx = KvkSound.ctx, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f * 2;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(6000, M.bright * 2.2), t); lp.frequency.exponentialRampToValueAtTime(400, t + dur);
    var o2g = ctx.createGain(); o2g.gain.value = 0.25;
    o.connect(lp); o2.connect(o2g); o2g.connect(lp);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g); g.connect(KvkSound.musicBus); g.connect(KvkSound.verb);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  function drumVoice(t, vol, kind) {
    var ctx = KvkSound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(kind === 1 ? 140 : 220, t); o.frequency.exponentialRampToValueAtTime(kind === 1 ? 55 : 120, t + 0.18);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); g.connect(KvkSound.musicBus); o.start(t); o.stop(t + 0.35);
  }
  function bird(t) {
    var ctx = KvkSound.ctx, f = 2600 + Math.random() * 1400;
    for (var i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      var o = ctx.createOscillator(), g = ctx.createGain(), tt = t + i * 0.11;
      o.type = 'sine'; o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 1.35, tt + 0.07);
      g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.018, tt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.08);
      o.connect(g); g.connect(KvkSound.musicBus); g.connect(KvkSound.verb); o.start(tt); o.stop(tt + 0.1);
    }
  }
  function heartbeat(t, vol) {
    var ctx = KvkSound.ctx;
    [0, 0.16].forEach(function (d, i) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(70, t + d); o.frequency.exponentialRampToValueAtTime(40, t + d + 0.15);
      g.gain.setValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(vol * (i ? 0.7 : 1), t + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.2);
      o.connect(g); g.connect(KvkSound.musicBus); o.start(t + d); o.stop(t + d + 0.25);
    });
  }

  // ---------- Dış API ----------
  KvkSound.play = function (key) { try { playKey(key); } catch (e) {} };
  KvkSound.ui = function () { try { if (settings.sfx && ready()) Sfx.ui(KvkSound.ctx.currentTime + 0.005); } catch (e) {} };
  KvkSound.sfx = Sfx;
  KvkSound.save = function () { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} };
  KvkSound.setMusic = function (on) {
    settings.music = !!on; KvkSound.save();
    if (KvkSound.musicBus) KvkSound.musicBus.gain.setTargetAtTime(on ? 0.55 : 0, KvkSound.ctx.currentTime, 0.3);
    if (on) { if (ready()) Music.start(); } else Music.stop();
    document.dispatchEvent(new CustomEvent('kvk-audio-change'));
  };
  KvkSound.setSfx = function (on) {
    settings.sfx = !!on; KvkSound.save();
    if (KvkSound.sfxBus) KvkSound.sfxBus.gain.setTargetAtTime(on ? 1 : 0, KvkSound.ctx.currentTime, 0.05);
    document.dispatchEvent(new CustomEvent('kvk-audio-change'));
  };

  // AudioEngine köprüsü (A Dark Room motoru dosya bekliyordu; dosyalar yoktu, hiç ses çıkmıyordu)
  function keyFor(src) {
    if (!window.AudioLibrary || !src) return null;
    for (var k in window.AudioLibrary) if (window.AudioLibrary[k] === src) return k;
    return null;
  }
  KvkSound.bridge = function () {
    var AE = window.AudioEngine;
    if (!AE || AE._kvkBridged) return;
    AE._kvkBridged = true;
    AE.init = function () { build(); AE._initialized = true; AE._audioContext = KvkSound.ctx; AE._master = KvkSound.master; };
    AE.loadAudioFile = function () { return Promise.resolve(null); };
    AE.playSound = function (src) { KvkSound.play(keyFor(src)); };
    AE.playBackgroundMusic = function (src) { var m = MUSIC_MAP[keyFor(src)]; if (m) Music.setMood(m); };
    AE.playEventMusic = function (src) { Music.tension = 1; KvkSound.play(keyFor(src)); };
    AE.stopEventMusic = function () { Music.tension = 0; };
    AE.setBackgroundMusicVolume = function (v, s) { if (KvkSound.musicBus && settings.music) KvkSound.musicBus.gain.setTargetAtTime(0.55 * Math.max(0, Math.min(1, v == null ? 1 : v)), KvkSound.ctx.currentTime, s || 0.3); };
    AE.setMasterVolume = function () {}; // ses ayarları artık Ayarlar ekranındaki Müzik / Efekt anahtarlarında
    AE.isAudioContextRunning = function () { return ready(); };
    AE.tryResumingAudioContext = function () { unlock(); };
  };
})();
