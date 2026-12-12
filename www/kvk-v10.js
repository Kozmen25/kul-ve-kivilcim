/* Kül ve Kıvılcım — v10 arayüz katmanı (Köz Stüdyo)
 * - Ses köprüsü (kvk-audio.js) motor başlamadan bağlanır.
 * - Açılış: ilk kez "Oyuna Başla"; sonra "Maceraya Devam Et" + "Yeni Oyuna Başla" (onaylı).
 * - Sade üst çubuk, kilitli/açık bölgeleri gösteren alt sekmeler, Ayarlar'da Ses bölümü.
 * Bu dosya </body> öncesinde, diğer tüm betiklerden sonra yüklenir.
 */
(function () {
  'use strict';

  // ---------- 1. Ses köprüsü (Engine.init'ten önce, eşzamanlı) ----------
  try { if (window.KvkSound && window.KvkSound.bridge) window.KvkSound.bridge(); } catch (e) {}

  var PLAYED_KEY = 'kvk_played_v10';
  var AUTOSTART_KEY = 'kvk_autostart_v10';

  // Motor kaydı yazmadan önce oyuncunun gerçekten oynayıp oynamadığına bak.
  function detectProgress() {
    try { if (localStorage.getItem(PLAYED_KEY) === '1') return true; } catch (e) {}
    var g = null;
    try { g = JSON.parse(localStorage.getItem('gameState') || 'null'); } catch (e) {}
    if (!g) return false;
    try {
      var stores = g.stores || {};
      for (var k in stores) if (stores[k] > 0) return true;
      if (g.game && g.game.fire && g.game.fire.value > 0) return true;
      if (g.game && g.game.builder && g.game.builder.level > 0) return true;
      if (g.features && g.features.location && g.features.location.outside) return true;
    } catch (e) {}
    return false;
  }
  var hadProgress = detectProgress();
  var autoStart = false;
  try { autoStart = sessionStorage.getItem(AUTOSTART_KEY) === '1'; sessionStorage.removeItem(AUTOSTART_KEY); } catch (e) {}

  // ---------- Çevrilmemiş motor sözcükleri ----------
  (function patchTranslate() {
    var orig = window._;
    if (typeof orig !== 'function') return;
    var lang = 'tr';
    try { lang = localStorage.getItem('lang') || 'tr'; } catch (e) {}
    if (lang !== 'tr') return;
    var EXTRA = { 'village': 'köy', 'pop ': 'nüfus ', 'forest': 'orman', 'free': 'boşta', 'supplies:': 'erzak:', 'supplies': 'erzak', 'perks:': 'yetenekler:', 'weight': 'ağırlık', 'free {0}/{1}': 'boş {0}/{1}' };
    var wrapped = function (t) {
      if (typeof t === 'string' && EXTRA.hasOwnProperty(t)) {
        var r = orig.apply(this, arguments);
        if (r === t) { r = EXTRA[t]; if (arguments.length > 1) for (var i = 1; i < arguments.length; i++) r = r.replace('{' + (i - 1) + '}', arguments[i]); }
        return r;
      }
      return orig.apply(this, arguments);
    };
    for (var k in orig) { try { wrapped[k] = orig[k]; } catch (e) {} }
    window._ = wrapped;
  })();

  // ---------- Yardımcılar ----------
  function $id(id) { return document.getElementById(id); }
  function el(tag, attrs, html) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'class') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    if (html != null) n.innerHTML = html;
    return n;
  }
  function tick() { try { if (window.KvkSound) window.KvkSound.ui(); } catch (e) {} }

  // Titreşim: iOS WebView navigator.vibrate'i desteklemez; Capacitor Haptics'e yönlendir.
  (function patchHaptics() {
    var H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
    if (!H) return;
    var last = 0;
    try {
      navigator.vibrate = function (p) {
        var ms = Array.isArray(p) ? (p[0] || 0) : (p || 0);
        if (!ms) return true;
        var now = Date.now(); if (now - last < 60) return true; last = now;
        try { H.impact({ style: ms >= 40 ? 'HEAVY' : (ms >= 20 ? 'MEDIUM' : 'LIGHT') }); } catch (e) {}
        return true;
      };
    } catch (e) {}
  })();

  function toast(icon, title, sub) {
    var wrap = $id('kvk10-toast');
    if (!wrap) { wrap = el('div', { id: 'kvk10-toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(wrap); }
    wrap.innerHTML = '<span class="kvk10-toast-ic">' + icon + '</span><span><strong>' + title + '</strong>' + (sub ? '<br><small>' + sub + '</small>' : '') + '</span>';
    wrap.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { wrap.classList.remove('show'); }, 2400);
  }

  // ---------- 2. Açılış ekranı ----------
  function setupSplash() {
    var splash = $id('kvk-splash');
    var play = $id('kvk-splash-play');
    var fresh = $id('kvk-splash-new');
    if (!splash || !play) return;

    function hideSplash() {
      splash.classList.add('hidden');
      setTimeout(function () { splash.style.display = 'none'; }, 480);
      try { localStorage.setItem(PLAYED_KEY, '1'); } catch (e) {}
      document.body.classList.add('kvk10-started');
      try { if (window.Engine && window.Room && Engine.activeModule !== Room && !hadProgress) Engine.travelTo(Room); } catch (e) {}
    }

    if (autoStart) { splash.style.display = 'none'; splash.classList.add('hidden'); document.body.classList.add('kvk10-started'); try { localStorage.setItem(PLAYED_KEY, '1'); } catch (e) {} return; }

    if (hadProgress) {
      play.textContent = '▶ Maceraya Devam Et';
      if (fresh) { fresh.hidden = false; fresh.removeAttribute('hidden'); }
    } else {
      play.textContent = '▶ Oyuna Başla';
      if (fresh) fresh.hidden = true;
    }
    play.addEventListener('click', function () { tick(); hideSplash(); });
    if (fresh) fresh.addEventListener('click', function () { tick(); confirmNewGame(); });
  }

  function confirmNewGame() {
    var m = $id('kvk10-confirm');
    if (!m) {
      m = el('div', { id: 'kvk10-confirm', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kvk10-confirm-title' },
        '<div class="kvk10-confirm-card">' +
          '<div class="kvk10-confirm-ic">⚠️</div>' +
          '<div id="kvk10-confirm-title" class="kvk10-confirm-title">Yeni oyuna başlamak istediğine emin misin?</div>' +
          '<div class="kvk10-confirm-sub">Şu anki ilerlemen silinecek ve oyun en baştan başlayacak. Bu geri alınamaz.</div>' +
          '<div class="kvk10-confirm-actions">' +
            '<button type="button" class="kvk10-btn ghost" data-act="no">Vazgeç</button>' +
            '<button type="button" class="kvk10-btn danger" data-act="yes">Evet, yeni oyun</button>' +
          '</div>' +
        '</div>');
      document.body.appendChild(m);
      m.addEventListener('click', function (e) {
        var act = e.target && e.target.getAttribute('data-act');
        if (e.target === m || act === 'no') { tick(); m.classList.remove('open'); }
        else if (act === 'yes') { tick(); startNewGame(); }
      });
    }
    m.classList.add('open');
  }

  function startNewGame() {
    var keep = {};
    var KEEP = ['kvk_prefs_v3', 'kvk_haptic', 'lang', 'kvk_audio_v10'];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (KEEP.indexOf(k) !== -1 || /^kvk_slot_/.test(k)) keep[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    var prestige = null;
    try { if (window.Prestige) prestige = Prestige.get(); } catch (e) {}
    try { sessionStorage.setItem(AUTOSTART_KEY, '1'); } catch (e) {}
    // Silme sırasında eski katmanların kaydı geri yazmasını engelle
    try {
      var proto = Object.getPrototypeOf(localStorage);
      var orig = proto.setItem;
      window.State = {};
      localStorage.clear();
      for (var kk in keep) orig.call(localStorage, kk, keep[kk]);
      orig.call(localStorage, PLAYED_KEY, '1');
      proto.setItem = function () {};
      if (prestige && window.Prestige) { proto.setItem = orig; try { Prestige.set(prestige); } catch (e) {} proto.setItem = function () {}; }
    } catch (e) {}
    location.reload();
  }

  // ---------- 3. Üst çubuk ----------
  function buildTopBar() {
    if ($id('kvk10-top')) return;
    var logo = $id('kvk-brand-logo');
    var bar = el('header', { id: 'kvk10-top' },
      '<div class="kvk10-top-left">' +
        (logo ? '<img class="kvk10-logo" alt="" src="' + logo.getAttribute('src') + '">' : '') +
        '<div class="kvk10-titles"><div class="kvk10-title">Kül ve Kıvılcım</div><div class="kvk10-sub" id="kvk10-sub">🔥 Sönük</div></div>' +
      '</div>' +
      '<div class="kvk10-top-right">' +
        '<button type="button" class="kvk10-pill" id="kvk10-surge" aria-label="Kıvılcım gücü">⚡ <span id="kvk10-surge-val">25%</span></button>' +
        '<button type="button" class="kvk10-icon" id="kvk10-codex" aria-label="Başarımlar">🏆<span class="kvk10-badge" id="kvk10-ach"></span></button>' +
        '<button type="button" class="kvk10-icon" id="kvk10-settings" aria-label="Ayarlar">⚙️</button>' +
      '</div>');
    document.body.insertBefore(bar, document.body.firstChild);
    $id('kvk10-surge').addEventListener('click', function () { tick(); var b = $id('kvk-surge-btn'); if (b) $(b).trigger('click'); });
    $id('kvk10-codex').addEventListener('click', function () { tick(); var b = $id('kvk-codex-btn'); if (b) $(b).trigger('click'); });
    $id('kvk10-settings').addEventListener('click', function () { tick(); var b = $id('kvk-settings-btn'); if (b) $(b).trigger('click'); });
  }

  function syncTopBar() {
    var sb = $id('kvk-surge-btn'), sv = $id('kvk10-surge-val'), sp = $id('kvk10-surge');
    if (sb && sv) {
      var m = (sb.textContent || '').match(/(\d+)\s*%|%\s*(\d+)/);
      var pct = m ? (m[1] || m[2]) : null;
      var ready = /hazır|ready|patlat|!/i.test(sb.textContent || '') || pct === '100';
      sv.textContent = pct != null ? pct + '%' : (ready ? 'Hazır' : '');
      if (sp) sp.classList.toggle('ready', !!ready);
    }
    var ac = $id('kvk-ach-count'), badge = $id('kvk10-ach');
    if (ac && badge) { var t = (ac.textContent || '').split('/')[0]; badge.textContent = t && t !== '0' ? t : ''; }
    var fp = $id('kvk-fire-pill'), wp = $id('kvk-weather-pill'), sub = $id('kvk10-sub');
    if (sub) {
      var day = wp ? ((wp.textContent || '').match(/Gün\s*\d+/) || [''])[0] : '';
      var fire = fp ? (fp.textContent || '').trim() : '';
      sub.textContent = [fire, day].filter(Boolean).join(' • ');
    }
  }

  // ---------- 4. Kaynak şeridi: sadece sahip olunanlar ----------
  function syncResources() {
    var strip = $id('kvk-res-strip');
    if (!strip) return;
    var chips = strip.querySelectorAll('.kvk-res-chip');
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i];
      if (/İtibar|Kombo|Reputation|Combo/i.test(c.textContent || '')) { c.classList.add('kvk10-zero'); continue; }
      var span = c.querySelector('span[id^="res-"]');
      if (!span) continue;
      var v = parseFloat((span.textContent || '0').replace(/[^\d.-]/g, '')) || 0;
      c.classList.toggle('kvk10-zero', v <= 0 && span.id !== 'res-shards');
    }
  }

  // ---------- 5. Alt sekmeler: açılan bölgeler, kilitli bölgeler ----------
  var TABS = [
    { id: 'room', ic: '🔥', label: 'Oda', always: true },
    { id: 'outside', ic: '🌲', label: 'Orman' },
    { id: 'path', ic: '🧭', label: 'Yol' },
    { id: 'ship', ic: '🚀', label: 'Gemi', hideLocked: true },
    { id: 'fabricator', ic: '⚙️', label: 'Atölye', hideLocked: true },
    { id: 'forge', ic: '🔮', label: 'Ocak', special: true },
    { id: 'settings', ic: '☰', label: 'Ayarlar', special: true }
  ];
  var LOCK_HINT = {
    outside: 'Ateşi yak ve gelen yabancıya yardım et; orman açılacak.',
    path: 'Köyde pusula yap; yol açılacak.'
  };

  function buildTabs() {
    var nav = $id('kvk-mobile-bar');
    if (!nav) return;
    var fresh = nav.cloneNode(false); // eski tıklama dinleyicileri olmadan
    fresh.innerHTML = '';
    TABS.forEach(function (t) {
      var b = el('button', { type: 'button', class: 'kvk-mob-tab', 'data-mob': t.id },
        '<span class="kvk10-tab-ic">' + t.ic + '</span><span class="kvk10-tab-lb">' + t.label + '</span>');
      b.addEventListener('click', function () { onTab(t.id); });
      fresh.appendChild(b);
    });
    nav.parentNode.replaceChild(fresh, nav);
    syncTabs();
  }

  function locBtn(id) { return document.getElementById('location_' + id); }

  function onTab(id) {
    tick();
    try { if (navigator.vibrate) navigator.vibrate(10); } catch (e) {}
    if (id === 'forge') { var f = $id('kvk-forge-btn'); if (f) $(f).trigger('click'); return; }
    if (id === 'settings') { var s = $id('kvk-settings-btn'); if (s) $(s).trigger('click'); return; }
    var lb = locBtn(id);
    if (!lb) { toast('🔒', 'Henüz açılmadı', LOCK_HINT[id] || 'Hikâyede ilerledikçe açılacak.'); return; }
    try {
      var mod = { room: window.Room, outside: window.Outside, path: window.Path, ship: window.Ship, fabricator: window.Fabricator }[id];
      if (mod && window.Engine) Engine.travelTo(mod); else $(lb).trigger('click');
    } catch (e) { $(lb).trigger('click'); }
    syncTabs();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }

  function syncTabs() {
    var nav = $id('kvk-mobile-bar');
    if (!nav || !window.Engine) return;
    var am = Engine.activeModule;
    var activeId = null;
    if (am) {
      if (am === window.Room) activeId = 'room';
      else if (am === window.Outside) activeId = 'outside';
      else if (am === window.Path) activeId = 'path';
      else if (am === window.Ship) activeId = 'ship';
      else if (am === window.Fabricator) activeId = 'fabricator';
    }
    var away = am && (am === window.World || am === window.Space);
    document.body.classList.toggle('kvk10-away', !!away);
    TABS.forEach(function (t) {
      var b = nav.querySelector('.kvk-mob-tab[data-mob="' + t.id + '"]');
      if (!b) return;
      var unlocked = t.special || t.always || !!locBtn(t.id);
      b.classList.toggle('locked', !unlocked);
      b.classList.toggle('active', activeId === t.id);
      b.classList.toggle('kvk10-hide', !unlocked && !!t.hideLocked);
      if (!unlocked) b.setAttribute('aria-label', t.label + ' (kilitli)'); else b.removeAttribute('aria-label');
    });
  }

  // ---------- 6. Ayarlar: Ses bölümü ve dil ----------
  function buildSettingsAudio() {
    var modal = $id('kvk-settings-modal');
    if (!modal || $id('kvk10-audio-sec')) return;
    var card = modal.querySelector('.kvk-codex-card') || modal.firstElementChild;
    if (!card) return;
    var sec = el('div', { id: 'kvk10-audio-sec', class: 'kvk10-set-sec' },
      '<div class="kvk10-set-h">Ses</div>' +
      '<label class="kvk10-switch-row"><span>🎵 Müzik</span><button type="button" role="switch" class="kvk10-switch" id="kvk10-sw-music"></button></label>' +
      '<label class="kvk10-switch-row"><span>🔊 Ses efektleri</span><button type="button" role="switch" class="kvk10-switch" id="kvk10-sw-sfx"></button></label>' +
      '<div class="kvk10-set-note">Telefon sessiz moddayken de oyun sesi duyulur. Sesi telefonun yan tuşlarından ayarlayabilirsin.</div>' +
      '<div class="kvk10-switch-row"><button type="button" class="kvk10-test-btn" id="kvk10-snd-test">🔔 Sesi dene</button><span class="kvk10-set-note" id="kvk10-snd-diag"></span></div>' +
      '<div class="kvk10-set-h" style="margin-top:14px;">Dil</div><div id="kvk10-lang-slot"></div>');
    // Başlık bloğundan hemen sonra ekle
    var header = card.firstElementChild;
    if (header && header.nextSibling) card.insertBefore(sec, header.nextSibling); else card.appendChild(sec);
    var lang = $id('kvk-lang-select');
    if (lang) $id('kvk10-lang-slot').appendChild(lang);
    // Eski karışık ses düğmelerini kaldır
    ['kvk-set-music-btn', 'kvk-set-sound-btn'].forEach(function (id) { var b = $id(id); if (b) b.style.display = 'none'; });

    function render() {
      var S = window.KvkSound && window.KvkSound.settings;
      var m = $id('kvk10-sw-music'), s = $id('kvk10-sw-sfx');
      if (!S || !m || !s) return;
      m.setAttribute('aria-checked', S.music ? 'true' : 'false'); m.classList.toggle('on', !!S.music);
      s.setAttribute('aria-checked', S.sfx ? 'true' : 'false'); s.classList.toggle('on', !!S.sfx);
      var mb = $id('kvk-music-btn'); if (mb) mb.textContent = S.music ? '🎵 Müzik: Açık' : '🎵 Müzik: Kapalı';
    }
    $id('kvk10-sw-music').addEventListener('click', function (e) { e.preventDefault(); if (window.KvkSound) KvkSound.setMusic(!KvkSound.settings.music); tick(); render(); });
    $id('kvk10-sw-sfx').addEventListener('click', function (e) { e.preventDefault(); if (window.KvkSound) KvkSound.setSfx(!KvkSound.settings.sfx); tick(); render(); });
    document.addEventListener('kvk-audio-change', render);
    function diag() {
      var d = window.KvkSound && KvkSound.diag ? KvkSound.diag() : null, out = $id('kvk10-snd-diag');
      if (!out) return;
      if (!d) { out.textContent = 'Ses motoru yüklenmedi'; return; }
      out.textContent = (d.ctx === 'running' ? 'Ses motoru açık' : 'Ses motoru kapalı (' + d.ctx + ')') + (d.silent === 'çalıyor' ? ' • sessiz mod koruması açık' : '');
    }
    $id('kvk10-snd-test').addEventListener('click', function (e) {
      e.preventDefault();
      if (window.KvkSound) { try { KvkSound.play('LIGHT_FIRE'); } catch (er) {} }
      setTimeout(diag, 300);
    });
    render(); setTimeout(diag, 300);
  }

  // Görünür arayüz öğelerinde dokunma sesi
  function bindUiTicks() {
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest && e.target.closest('.kvk-btn-ctrl, .kvk-mini-btn, .kvk-tab-btn, #kvk-quest-claim-btn, #kvk-scan-btn, #kvk-mini-open');
      if (t) tick();
    }, true);
  }

  // ---------- Başlat ----------
  function boot() {
    try { if (window.$SM) $SM.set('config.soundOn', true); } catch (e) {}
    buildTopBar();
    buildTabs();
    buildSettingsAudio();
    bindUiTicks();
    setupSplash();
    document.body.classList.add('kvk10'); document.documentElement.classList.add('kvk10');
    syncTopBar(); syncResources();
    setInterval(function () { syncTopBar(); syncResources(); syncTabs(); }, 500);
    try { $.Dispatch && $.Dispatch('stateUpdate').subscribe(function () { syncTabs(); }); } catch (e) {}
  }
  if (window.jQuery) jQuery(boot); else document.addEventListener('DOMContentLoaded', boot);
})();
