/* ЦГТ — Supabase үүлэн хадгалалт.
 * Тооцоолуурын өгөгдлийг (localStorage) хэрэглэгчийн Supabase бүртгэлд хадгалж,
 * өөр төхөөрөмж, хөтөч дээрээс нэвтрэхэд буцааж татна.
 * Тооцооны кодод хүрэхгүй: зөвхөн localStorage-ийн доорх түлхүүрүүдийг дагана.
 * Gemini API түлхүүр (CGT_GEMINI_KEY) үүлэнд ХАДГАЛАГДАХГҮЙ, төхөөрөмж бүр дээр тусдаа.
 */
(function () {
  'use strict';
  var CFG = window.CGT_CLOUD_CONFIG || {};
  if (!CFG.url || !CFG.key) { console.warn('[cloud] config.js тохируулаагүй'); return; }

  var TABLE = CFG.table || 'cgt_state';
  var SYNC_KEYS = ['AM_GAA_WINTER_GRID_V6', 'CGT_AI_METHOD', 'CGT_GEMINI_MODEL', 'CGT_AI_CHAT'];
  var META_KEY = 'CGT_CLOUD_META';
  var RELOAD_FLAG = 'CGT_CLOUD_RELOADED';
  var DEBOUNCE_MS = 2000;

  var LS = window.localStorage;
  var rawSet = Storage.prototype.setItem;
  var rawRemove = Storage.prototype.removeItem;
  var applying = false;
  var sb = null, user = null, timer = null, lastSaved = null, status = 'idle';

  function readMeta() {
    try { return JSON.parse(LS.getItem(META_KEY)) || { synced: {}, local: {} }; }
    catch (e) { return { synced: {}, local: {} }; }
  }
  function writeMeta(m) { try { rawSet.call(LS, META_KEY, JSON.stringify(m)); } catch (e) {} }
  function ts(s) { return s ? new Date(s).getTime() || 0 : 0; }

  // ---- localStorage өөрчлөлтийг барих ----
  function markDirty(key) {
    var m = readMeta();
    m.local[key] = new Date().toISOString();
    writeMeta(m);
    schedulePush();
  }
  Storage.prototype.setItem = function (k, v) {
    rawSet.call(this, k, v);
    if (this === LS && !applying && SYNC_KEYS.indexOf(k) >= 0) markDirty(k);
  };
  Storage.prototype.removeItem = function (k) {
    rawRemove.call(this, k);
    if (this === LS && !applying && SYNC_KEYS.indexOf(k) >= 0) markDirty(k);
  };

  function schedulePush() {
    if (!user) return;
    clearTimeout(timer);
    setStatus('pending');
    timer = setTimeout(push, DEBOUNCE_MS);
  }

  // ---- Үүл рүү илгээх ----
  async function push() {
    if (!user) return;
    var m = readMeta();
    var keys = SYNC_KEYS.filter(function (k) { return ts(m.local[k]) > ts(m.synced[k]); });
    if (!keys.length) { setStatus('saved'); return; }
    if (!navigator.onLine) { setStatus('offline'); return; }
    setStatus('saving');
    var now = new Date().toISOString();
    var rows = keys.map(function (k) {
      return { user_id: user.id, key: k, value: LS.getItem(k), updated_at: now };
    });
    var res = await sb.from(TABLE).upsert(rows, { onConflict: 'user_id,key' });
    if (res.error) { console.error('[cloud] push', res.error); setStatus('error', res.error.message); return; }
    m = readMeta();
    keys.forEach(function (k) { m.synced[k] = now; if (ts(m.local[k]) <= ts(now)) m.local[k] = now; });
    writeMeta(m);
    lastSaved = new Date();
    setStatus('saved');
  }

  // ---- Үүлнээс татах ----
  async function pull(opts) {
    opts = opts || {};
    if (!user) return;
    setStatus('saving');
    var res = await sb.from(TABLE).select('key,value,updated_at').eq('user_id', user.id);
    if (res.error) { console.error('[cloud] pull', res.error); setStatus('error', res.error.message); return; }
    var m = readMeta();
    var changed = false, needPush = false;
    var cloud = {};
    (res.data || []).forEach(function (r) { cloud[r.key] = r; });
    SYNC_KEYS.forEach(function (k) {
      var r = cloud[k];
      var localTs = ts(m.local[k]);
      if (r && (opts.force || ts(r.updated_at) > Math.max(localTs, ts(m.synced[k])))) {
        if (LS.getItem(k) !== r.value) {
          applying = true;
          try { r.value == null ? rawRemove.call(LS, k) : rawSet.call(LS, k, r.value); } finally { applying = false; }
          changed = true;
        }
        m.synced[k] = r.updated_at; m.local[k] = r.updated_at;
      } else if (LS.getItem(k) != null && (!r || localTs > ts(r.updated_at))) {
        if (!m.local[k]) m.local[k] = new Date().toISOString();
        needPush = true;
      }
    });
    writeMeta(m);
    if (changed && !sessionStorage.getItem(RELOAD_FLAG)) {
      sessionStorage.setItem(RELOAD_FLAG, '1');
      location.reload();
      return;
    }
    sessionStorage.removeItem(RELOAD_FLAG);
    if (needPush) await push(); else { lastSaved = lastSaved || new Date(); setStatus('saved'); }
  }

  // ---- UI ----
  var css = '' +
    '#cgtCloud{position:fixed;left:18px;bottom:18px;z-index:9000;font-family:Inter,"Segoe UI",Arial,sans-serif;font-size:13px}' +
    '#cgtCloud .pill{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;border:1px solid rgba(94,234,212,.35);' +
    'background:rgba(2,12,20,.88);color:#d7fff4;cursor:pointer;box-shadow:0 6px 24px rgba(0,0,0,.35);backdrop-filter:blur(6px)}' +
    '#cgtCloud .dot{width:8px;height:8px;border-radius:50%;background:#64748b}' +
    '#cgtCloud .dot.saved{background:#22c55e}#cgtCloud .dot.pending,#cgtCloud .dot.saving{background:#f59e0b}' +
    '#cgtCloud .dot.error{background:#ef4444}#cgtCloud .dot.offline{background:#94a3b8}' +
    '#cgtCloud .menu{position:absolute;left:0;bottom:46px;min-width:270px;padding:14px;border-radius:14px;background:#06131d;' +
    'border:1px solid rgba(94,234,212,.3);color:#d7fff4;box-shadow:0 12px 40px rgba(0,0,0,.5);display:none}' +
    '#cgtCloud.open .menu{display:block}' +
    '#cgtCloud .menu h4{margin:0 0 6px;font-size:14px}#cgtCloud .menu p{margin:0 0 10px;color:#8fb5ad;line-height:1.45}' +
    '#cgtCloud input{width:100%;box-sizing:border-box;padding:9px 10px;border-radius:9px;border:1px solid #1f4a4a;background:#0b1e29;color:#e6fff7;margin-bottom:8px}' +
    '#cgtCloud button.b{width:100%;padding:9px;border-radius:9px;border:0;margin-top:6px;cursor:pointer;font-weight:600;background:#0f766e;color:#fff}' +
    '#cgtCloud button.g{background:transparent;border:1px solid #1f4a4a;color:#cdeee6}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var box = document.createElement('div'); box.id = 'cgtCloud';
  box.innerHTML = '<div class="menu"></div><div class="pill"><span class="dot"></span><span class="lbl">☁ Нэвтрэх</span></div>';
  document.body.appendChild(box);
  var menu = box.querySelector('.menu'), dot = box.querySelector('.dot'), lbl = box.querySelector('.lbl');
  box.querySelector('.pill').addEventListener('click', function () { box.classList.toggle('open'); render(); });
  document.addEventListener('click', function (e) { if (!box.contains(e.target)) box.classList.remove('open'); });

  function hhmm(d) { return d ? d.toTimeString().slice(0, 5) : ''; }
  var errMsg = '';
  function setStatus(s, msg) {
    status = s; errMsg = msg || '';
    dot.className = 'dot ' + s;
    if (!user) { lbl.textContent = '☁ Нэвтрэх'; return; }
    lbl.textContent = {
      saved: '☁ Хадгалсан ' + hhmm(lastSaved),
      pending: '☁ Хадгалах гэж байна…',
      saving: '☁ Хадгалж байна…',
      offline: '☁ Интернэтгүй — дараа илгээнэ',
      error: '☁ Алдаа',
      idle: '☁ ' + (user.email || '')
    }[s] || '☁';
    if (box.classList.contains('open')) render();
  }

  function render() {
    if (!user) {
      menu.innerHTML = '<h4>Үүлэнд хадгалах</h4><p>Имэйлээ оруулна уу. Нэвтрэх холбоос ирнэ. Нэвтэрсний дараа тооцоо тань автоматаар хадгалагдаж, өөр төхөөрөмж дээр нээгдэнэ.</p>' +
        '<input type="email" id="cgtEmail" placeholder="name@example.com" autocomplete="email">' +
        '<button class="b" id="cgtSend">Нэвтрэх холбоос илгээх</button><p id="cgtMsg" style="margin:8px 0 0"></p>';
      var inp = menu.querySelector('#cgtEmail'), msg = menu.querySelector('#cgtMsg');
      menu.querySelector('#cgtSend').onclick = async function () {
        var email = (inp.value || '').trim();
        if (!/^\S+@\S+\.\S+$/.test(email)) { msg.textContent = 'Имэйл буруу байна.'; return; }
        msg.textContent = 'Илгээж байна…';
        var r = await sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: location.origin + location.pathname } });
        msg.textContent = r.error ? ('Алдаа: ' + r.error.message) : 'Имэйлээ шалгаад холбоос дээр дарна уу.';
      };
      return;
    }
    menu.innerHTML = '<h4>☁ ' + esc(user.email || '') + '</h4>' +
      '<p>' + (status === 'error' ? 'Алдаа: ' + esc(errMsg) : (lastSaved ? 'Сүүлд хадгалсан: ' + hhmm(lastSaved) : 'Өөрчлөлт бүр автоматаар хадгалагдана.')) + '</p>' +
      '<button class="b" id="cgtPush">Одоо хадгалах</button>' +
      '<button class="b g" id="cgtPull">Үүлнээс дахин татах</button>' +
      '<button class="b g" id="cgtOut">Гарах</button>';
    menu.querySelector('#cgtPush').onclick = function () {
      var m = readMeta(); var now = new Date().toISOString();
      SYNC_KEYS.forEach(function (k) { if (LS.getItem(k) != null) m.local[k] = now; });
      writeMeta(m); push();
    };
    menu.querySelector('#cgtPull').onclick = function () {
      if (confirm('Энэ төхөөрөмж дээрх өгөгдлийг үүлэн дэх хувилбараар солих уу?')) { sessionStorage.removeItem(RELOAD_FLAG); pull({ force: true }); }
    };
    menu.querySelector('#cgtOut').onclick = async function () { await push(); await sb.auth.signOut(); };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  window.addEventListener('online', function () { if (user) push(); });
  window.addEventListener('beforeunload', function () { if (user && timer) { clearTimeout(timer); push(); } });

  // ---- Supabase ачаалах ----
  function loadLib(cb) {
    if (window.supabase && window.supabase.createClient) return cb();
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
    s.onload = cb;
    s.onerror = function () { setStatus('offline'); lbl.textContent = '☁ Интернэтгүй'; };
    document.head.appendChild(s);
  }
  loadLib(async function () {
    sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'implicit' } });
    window.CGTCloud = { client: sb, push: push, pull: pull, keys: SYNC_KEYS };
    var first = true;
    sb.auth.onAuthStateChange(function (ev, session) {
      var u = session ? session.user : null;
      var changedUser = (u && u.id) !== (user && user.id);
      user = u;
      if (!user) { setStatus('idle'); render(); return; }
      if (changedUser || first) { first = false; pull(); }
      if (location.hash.indexOf('access_token') >= 0) history.replaceState(null, '', location.pathname + location.search);
    });
    var s = await sb.auth.getSession();
    if (!s.data.session) { setStatus('idle'); }
  });
})();
