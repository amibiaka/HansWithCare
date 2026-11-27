/* App shell: router, language, network state, install prompt, channel detection, service worker */
const APP = (() => {
  const { $, $$, esc } = UI;
  let deferredInstall = null;
  let pendingRecover = null;
  let pendingRecoverError = false;
  function authHashTokens() {
    const h = (location.hash || '').replace(/^#/, '');
    if (!/(^|&)access_token=/.test(h) || !/type=(recovery|invite)/.test(h)) return null;
    try { const p = new URLSearchParams(h); const at = p.get('access_token'); if (!at) return null;
      const exp = p.get('expires_at') ? parseInt(p.get('expires_at'), 10) : (Math.floor(Date.now() / 1000) + parseInt(p.get('expires_in') || '3600', 10));
      return { access_token: at, refresh_token: p.get('refresh_token') || '', expires_at: exp, type: p.get('type') };
    } catch (e) { return null; }
  }
  function forgotPasswordView() {
    UI.render((pendingRecoverError ? '<div class="alert red">' + esc(t('sp_link_expired')) + '</div>' : '') + '<h1>' + esc(t('sp_forgot_title')) + '</h1><p class="small muted">' + esc(t('sp_forgot_hint')) + '</p><div class="card"><label class="f">' + esc(t('reg_email')) + '<input type="email" id="fpEmail" autocomplete="username" inputmode="email"></label><button class="btn primary block" id="fpGo">' + esc(t('sp_send_link')) + '</button><p class="hint" id="fpMsg"></p></div><a class="btn ghost block" href="#/pro/signin">' + esc(t('pro_signin')) + '</a>', { title: t('sp_forgot_title'), back: true });
    pendingRecoverError = false;
    const go = async () => {
      const email = $('#fpEmail').value.trim(), msg = $('#fpMsg');
      if (!(email.includes('@') && email.lastIndexOf('.') > email.indexOf('@'))) { msg.className = 'err'; msg.textContent = t('reg_email') + ': ' + t('required'); return; }
      const b = $('#fpGo'); b.disabled = true; msg.className = 'hint'; msg.textContent = '';
      try { await DB.remote.sendRecovery(email); msg.textContent = t('sp_sent'); }
      catch (e) { b.disabled = false; msg.className = 'err'; msg.textContent = e.message; }
    };
    $('#fpGo').onclick = go;
  }
  function setPasswordView() {
    if (!pendingRecover) { return forgotPasswordView(); }
    const rc = pendingRecover;
    UI.render('<h1>' + esc(t('sp_title')) + '</h1><p class="small muted">' + esc(t('sp_hint')) + '</p><div class="card"><label class="f">' + esc(t('sp_new')) + '<input type="password" id="sp1" autocomplete="new-password"></label><label class="f">' + esc(t('sp_confirm')) + '<input type="password" id="sp2" autocomplete="new-password"></label><p class="hint">' + esc(t('reg_password_hint')) + '</p><button class="btn primary block" id="spGo">' + esc(t('sp_save')) + '</button><p class="err" id="spErr"></p></div>', { title: t('sp_title') });
    const go = async () => {
      const p1 = $('#sp1').value, p2 = $('#sp2').value, err = $('#spErr');
      if (p1.length < 10 || !/[a-zA-Z]/.test(p1) || !/[0-9]/.test(p1)) { err.textContent = t('reg_password_hint'); return; }
      if (p1 !== p2) { err.textContent = t('sp_mismatch'); return; }
      const b = $('#spGo'); b.disabled = true; err.textContent = '';
      try { const u = await DB.passwordRecover(rc, p1); pendingRecover = null; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} UI.go(['admin','verifier','safety','privacy','finance'].includes(u.role) ? '#/admin' : '#/pro'); }
      catch (e) { err.textContent = e.message; b.disabled = false; }
    };
    $('#spGo').onclick = go;
  }

  const ROUTES = [
    [/^\/?$/, () => getLang() ? PATIENT.home() : PATIENT.langChooser()],
    [/^\/lang$/, () => PATIENT.langChooser()],
    [/^\/emergency$/, () => PATIENT.emergency()],
    [/^\/find$/, () => PATIENT.find()],
    [/^\/p\/(practitioner|pharmacy|facility|wellbeing)\/([\w-]+)$/, m => PATIENT.profile(m[1], m[2])],
    [/^\/request$/, () => PATIENT.request()],
    [/^\/voice$/, () => PATIENT.voice()],
    [/^\/rx$/, () => PATIENT.rx()],
    [/^\/products$/, () => PATIENT.products()],
    [/^\/cart$/, () => PATIENT.cartView()],
    [/^\/book\/([\w-]+)$/, m => PATIENT.book(m[1])],
    [/^\/cases$/, () => PATIENT.cases()],
    [/^\/case\/([\w-]+)$/, m => PATIENT.caseView(m[1])],
    [/^\/order\/([\w-]+)$/, m => PATIENT.orderView(m[1])],
    [/^\/guide$/, () => PATIENT.guide()],
    [/^\/menu$/, () => PATIENT.menu()],
    [/^\/install$/, () => installPage()],
    [/^\/packs$/, () => PATIENT.packs()],
    [/^\/about$/, () => PATIENT.page('about_body', 'menu_about')],
    [/^\/privacy$/, () => PATIENT.page('privacy_body', 'menu_privacy')],
    [/^\/rights$/, () => PATIENT.rights()],
    [/^\/complaint$/, () => PATIENT.complaint()],
    [/^\/pro\/signin$/, () => PRO.signin()],
    [/^\/register$/, () => REG.view()],
    [/^\/pro$/, () => PRO.dashboard()],
    [/^\/pro\/case\/([\w-]+)$/, m => PRO.proCase(m[1])],
    [/^\/pro\/order\/([\w-]+)$/, m => PRO.proOrder(m[1])],
    [/^\/admin$/, () => ADMIN.view()],
    [/^\/set-password$/, () => setPasswordView()]
  ];
  function route() {
    const hash = location.hash.replace(/^#/, '') || '/';
    const path = hash.split('?')[0];
    UI.closeModal();
    if (!getLang() && path !== '/lang' && path !== '/set-password') { PATIENT.langChooser(); return; }
    for (const r of ROUTES) { const m = path.match(r[0]); if (m) { try { r[1](m); } catch (e) { console.error(e); UI.render('<div class="alert red">Error: ' + esc(e.message) + '</div><a class="btn" href="#/">' + esc(t('nav_home')) + '</a>'); } nav(path); return; } }
    UI.go('#/');
  }
  function nav(path) {
    const key = path === '/' ? 'home' : path.startsWith('/find') || path.startsWith('/p/') ? 'find' : path.startsWith('/case') || path.startsWith('/order') ? 'cases' : path === '/guide' ? 'guide' : 'menu';
    $$('#bottomnav a').forEach(a => a.classList.toggle('active', a.getAttribute('data-nav') === key));
    const isPro = path.startsWith('/pro') || path.startsWith('/admin');
    document.getElementById('bottomnav').hidden = isPro && !!DB.session();
    document.getElementById('btnSOS').hidden = (isPro && !!DB.session()) || path === '/emergency';
    document.getElementById('topbar').classList.toggle('pro', isPro);
  }
  function channel() { if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) return 'telegram'; const ua = navigator.userAgent || ''; if (/WhatsApp/i.test(ua)) return 'whatsapp'; if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'pwa'; return 'web'; }
  function netState() { const d = document.getElementById('netdot'); const on = navigator.onLine; d.classList.toggle('off', !on); d.title = on ? t('online') : t('offline'); d.setAttribute('aria-label', on ? t('online') : t('offline')); }
  // QR code of the public address (version 4, error correction H, 33 x 33 modules, one hex string per row). It is drawn
  // on the device, so it works offline and needs no image file. Regenerate the rows if the address ever changes.
  const QR_URL = 'https://dehna.hanswithcare.com/';
  const QR_ROWS = ['fea529bf8', '82f804a08', 'bac3e5ae8', 'ba28abae8', 'ba0754ae8', '82ac74a08', 'feaaaabf8', '00d32e800', '3a8082f38', '0c211b628', 'ea59d2750', '65d7c9a60', 'ca13f6dd0', 'ec5491248', '530722c90', '01eed70f8', 'c20911498', 'f14a9da08', '0f9dec620', '84db5fdf0', 'b3e3129d0', 'a0acaca78', 'a6c5b0170', 'ad4de51e8', '8319fbf98', '00e0cc8e8', 'fe3db5ad0', '8267978f8', 'ba81d4f98', 'bab722cb0', 'baab64640', '825f62160', 'fe3a58c10'];
  const qrBits = () => QR_ROWS.map(r => r.split('').map(h => parseInt(h, 16).toString(2).padStart(4, '0')).join('').slice(0, 33));
  function qrSvg() {
    const b = qrBits(), n = b.length, q = 4; let d = '';
    b.forEach((row, y) => { for (let x = 0; x < n; x++) if (row[x] === '1') d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z'; });
    return '<svg id="qrImg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 2 * q) + ' ' + (n + 2 * q) + '" role="img" aria-label="QR code: ' + QR_URL + '" shape-rendering="crispEdges" style="display:block;width:min(260px,72vw);height:auto;margin:8px auto;border-radius:8px"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#1A1819"/></svg>';
  }
  function qrPng(cb) {
    const b = qrBits(), n = b.length, q = 4, s = 30; const cv = document.createElement('canvas'); cv.width = cv.height = (n + 2 * q) * s;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#1A1819';
    b.forEach((row, y) => { for (let x = 0; x < n; x++) if (row[x] === '1') g.fillRect((x + q) * s, (y + q) * s, s, s); });
    cv.toBlob(cb, 'image/png');
  }
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;
  // Card shown on the home page and in the menu: install button when the browser offers it, and the way to the QR code.
  function installPrompt(boxId) {
    const box = document.getElementById(boxId); if (!box) return;
    const alone = isStandalone(); const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
    box.innerHTML = '<div class="card"><div class="row between"><div style="flex:1;min-width:0"><b>' + esc(t(alone ? 'install_qr' : 'install_app')) + '</b><div class="small muted">' + esc(alone ? t('install_qr_hint') : t('install_hint') + (ios ? ' · Safari: Share → Add to Home Screen' : '')) + '</div></div><div class="row">' + (deferredInstall && !alone ? '<button class="btn small" id="doInstall" aria-label="' + esc(t('install_this')) + '">⬇</button>' : '') + '<a class="btn small ghost" href="#/install">QR</a></div></div></div>';
    const b = $('#doInstall'); if (b) b.onclick = () => { deferredInstall.prompt(); deferredInstall = null; installPrompt(boxId); };
  }
  // Page "Install the app": install on this device, and a QR code another phone can scan to open and install Dehna.
  function installPage() {
    const alone = isStandalone(); const ch = channel();
    const how = '<div class="card">' + (alone ? '<div class="alert green">' + esc(t('install_done')) + '</div>' : '<p class="small">' + esc(t('install_hint')) + '</p>' + (ch === 'telegram' || ch === 'whatsapp' ? '<div class="alert amber small">' + esc(t('install_inapp')) + '</div>' : '') + (deferredInstall ? '<button class="btn primary block" id="insNow">⬇ ' + esc(t('install_this')) + '</button>' : '') + '<ul class="small" style="padding-left:18px"><li>' + esc(t('install_android')) + '</li><li>' + esc(t('install_ios')) + '</li></ul>') + '</div>';
    const qr = '<div class="card" style="text-align:center"><h2>' + esc(t('install_qr')) + '</h2><p class="small">' + esc(t('install_qr_hint')) + '</p>' + qrSvg() + '<p><b>dehna.hanswithcare.com</b></p><div class="row" style="justify-content:center"><button class="btn" id="insQr">⬇ ' + esc(t('install_qr_dl')) + '</button><button class="btn ghost" id="insShare">' + esc(t('share')) + '</button></div></div>';
    UI.render('<h1>' + esc(t('install_app')) + '</h1>' + qr + how, { back: true, title: t('install_app') });
    const now = $('#insNow'); if (now) now.onclick = () => { deferredInstall.prompt(); deferredInstall = null; installPage(); };
    $('#insQr').onclick = () => qrPng(blob => { if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dehna-qr.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
    $('#insShare').onclick = () => { if (navigator.share) navigator.share({ title: 'Dehna', text: t('install_qr_hint'), url: QR_URL }).catch(() => {}); else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(QR_URL).then(() => UI.toast(t('install_copied'))).catch(() => UI.toast(QR_URL)); else UI.toast(QR_URL); };
  }
  function langSheet() {
    UI.modal('<h2>' + esc(t('choose_lang')) + '</h2><div class="lang-grid">' + LANGS.map(l => '<button data-lang="' + l.code + '" aria-pressed="' + (getLang() === l.code) + '" lang="' + l.code + '">' + esc(l.native) + '<br><small class="muted">' + esc(l.name) + '</small></button>').join('') + '</div><p class="hint">' + esc(t('lang_persist')) + '</p>', (el, close) => { $$('[data-lang]', el).forEach(b => b.onclick = () => { setLang(b.getAttribute('data-lang')); close(); route(); }); });
  }
  function init() {
    DB.init(); initLang();
    if (window.Telegram && window.Telegram.WebApp) { try { window.Telegram.WebApp.ready(); window.Telegram.WebApp.expand(); } catch (e) {} }
    document.getElementById('btnLang').onclick = langSheet;
    document.getElementById('btnBack').onclick = () => history.length > 1 ? history.back() : UI.go('#/');
    document.getElementById('btnSOS').onclick = () => UI.go('#/emergency');
    window.addEventListener('hashchange', route);
    window.addEventListener('online', netState); window.addEventListener('offline', netState); netState();
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; const b = document.getElementById('installBox'); if (b) installPrompt('installBox'); if (location.hash.split('?')[0] === '#/install') installPage(); });
    window.addEventListener('appinstalled', () => { deferredInstall = null; if (location.hash.split('?')[0] === '#/install') installPage(); });
    // Cloud sync: pull on start, on reconnect, on focus and on an interval; re-render live views when rows changed
    DB.on(kind => { if (kind !== 'sync') return; const path = location.hash.replace(/^#/, '').split('?')[0]; const wizard = /^\/(request|rx|cart|book|guide|lang|complaint|rights)/.test(path); if (!wizard && document.getElementById('modal').hidden) route(); });
    if (DB.remote && DB.remote.enabled) { DB.sync(); window.addEventListener('online', () => DB.sync()); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') DB.sync(); }); setInterval(() => { if (document.visibilityState === 'visible') DB.sync(); }, ((window.DEHNA_CONFIG || {}).syncIntervalSec || 20) * 1000); }
    window.addEventListener('storage', e => { if (e.key && e.key.startsWith('hwc.') && e.key !== 'hwc.lang') { DB.init(); route(); } });
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) { navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e)); }
    CASES.syncQueued();
    const rc = authHashTokens();
    if (rc) { pendingRecover = rc; if (!getLang()) setLang('en'); try { history.replaceState(null, '', location.pathname + location.search + '#/set-password'); } catch (e) { location.hash = '#/set-password'; } }
    else if (/[#&]error=/.test(location.hash)) { pendingRecoverError = true; if (!getLang()) setLang('en'); try { history.replaceState(null, '', location.pathname + location.search + '#/set-password'); } catch (e) { location.hash = '#/set-password'; } }
    route();
  }
  document.addEventListener('DOMContentLoaded', init);
  return { route, channel, installPrompt };
})();
