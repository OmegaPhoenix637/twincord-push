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

  // Already linked on this phone: a tap on a notification can land here (iOS opens the app's start page), so go on
  // to Twincord in the Nexus app; the one-time code is used up by now, that's fine.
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
    if (standalone && localStorage.getItem('tc-linked') === '1' && !params.get('c')) { openTwincord(); return; }
    if (!code) {
      // A Home Screen app that lost its link: it may take the code by hand.
      if (standalone) { show('enable'); show('codebox'); } else show('gate');
      return;
    }
    const ok = await post({ action: 'check', code }).then((r) => r.ok).catch(() => false);
    if (!ok) {
      localStorage.removeItem('tc-code');
      if (standalone) { show('enable'); show('codebox'); status('That code is unknown or expired: make a new one in Twincord.', 'err'); } else show('gate');
      return;
    }
    show('lead');
    if (ios && !standalone) { show('install'); return; }
    if (!supported) { show('old'); return; }
    show('enable');
  }
  const status = (t, cls) => { $('status').textContent = t; $('status').className = cls || 'muted'; };
  start();

  $('on').addEventListener('click', async () => {
    const typed = $('code').value.trim().toUpperCase();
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
