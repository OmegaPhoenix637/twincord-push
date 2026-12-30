// Twincord's notification web app: on the iPhone Home Screen it asks for notification permission, subscribes to Web
// Push and links the subscription to your account with the code from the Twincord module (Nexus app).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const show = (id, on = true) => { $(id).hidden = !on; };
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const params = new URLSearchParams(location.search);
  // The code comes with the link from Twincord; a Home Screen app started without it can take it from the box.
  let code = (params.get('c') || localStorage.getItem('tc-code') || '').toUpperCase();
  if (code) localStorage.setItem('tc-code', code);
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);

  const post = (body) => fetch(TWINCORD.registerUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: TWINCORD.anonKey, authorization: 'Bearer ' + TWINCORD.anonKey },
    body: JSON.stringify(body),
  });

  // Is this code (still) good? 'bad' only when the server says so: no connection is not an expired code.
  const check = (c) => post({ action: 'check', code: c }).then((r) => (r.ok ? 'ok' : r.status === 404 ? 'bad' : 'down')).catch(() => 'down');

  // This icon turned notifications on before, and the phone didn't take them away since.
  async function isLinked() {
    if (localStorage.getItem('tc-linked') !== '1') return false;
    if (!supported) return true;
    if (Notification.permission === 'denied') return false;
    // No answer within two seconds: believe what we remember.
    const gone = navigator.serviceWorker.getRegistration()
      .then((reg) => (reg ? reg.pushManager.getSubscription().then((s) => !s) : false)).catch(() => false);
    return !(await Promise.race([gone, new Promise((r) => setTimeout(() => r(false), 2000))]));
  }

  // Already linked on this phone: a tap on a notification can land here (iOS opens the app's start page), so go on
  // to Twincord in the Nexus app.
  async function openTwincord() {
    let url = 'nexus://open/twincord';
    try {
      const c = await caches.open('tc');
      const r = await c.match('tap');
      if (r) {
        const t = JSON.parse(await r.text());
        await c.delete('tap');
        if (Date.now() - t.at < 60000 && /^(nexus|twincord):\/\//.test(t.url)) url = t.url;
      }
    } catch (_) {}
    $('open').href = url;
    show('linked');
    location.href = url;
  }

  // Only with a valid code (from your signed-in Twincord) does the page show anything.
  async function start() {
    // The icon keeps the link it was made with, so every later start brings the same one-time code again: once linked,
    // that code is used up and says nothing.
    if (standalone && await isLinked()) { openTwincord(); return; }
    if (!code) {
      // A Home Screen app that lost its link: it may take the code by hand.
      if (standalone) askCode(''); else show('gate');
      return;
    }
    const answer = await check(code);
    if (answer === 'down') {
      const t = 'No connection with Twincord right now. Check your internet and try again.';
      if (standalone) { show('enable'); status(t, 'err'); } else { $('gate-text').textContent = t; show('gate'); }
      return;
    }
    if (answer === 'bad') {
      localStorage.removeItem('tc-code');
      code = '';
      if (standalone) askCode('The code in this icon was used already, or is older than a day.'); else show('gate');
      return;
    }
    show('lead');
    if (ios && !standalone) { $('mycode').textContent = code; show('install'); return; }
    if (!supported) { show('old'); return; }
    show('enable');
  }
  const status = (t, cls) => { $('status').textContent = t; $('status').className = cls || 'muted'; };
  const askCode = (t) => { show('enable'); show('codebox'); status(t, 'err'); };
  start();

  // Linked, but nothing comes in: link this same icon again with a new code.
  $('again').addEventListener('click', () => { code = ''; show('linked', false); askCode(''); });

  $('on').addEventListener('click', async () => {
    const typed = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (typed) code = typed;
    if (!code) { show('codebox'); status('Type the code from Twincord first.', 'err'); return; }
    $('on').disabled = true;
    try {
      status('Asking for permission…');
      // Must be the first await after the tap: iOS only shows the question during a tap.
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') throw new Error('Notifications are off for Twincord. Turn them on in Settings → Notifications → Twincord, then try again.');
      status('Turning on…');
      const reg = await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: TWINCORD.vapidPublicKey });
      const r = await post({ action: 'register', code, subscription: sub.toJSON(), device: navigator.userAgent.slice(0, 120) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (r.status === 404) { localStorage.removeItem('tc-code'); show('codebox'); }
        throw new Error(j.error || 'That didn\'t work (' + r.status + ').');
      }
      localStorage.setItem('tc-linked', '1');
      show('enable', false);
      show('done');
    } catch (e) {
      status(e.message || String(e), 'err');
    } finally {
      $('on').disabled = false;
    }
  });
})();
