// SPDX-License-Identifier: MIT. Shed tells an app's maker (and their AI) what went wrong in visitors'
// browsers: script errors, failed loads, unhandled promise errors and a page that stayed blank.
// No content of the page, no keystrokes, no query strings: the error, where it happened, and the browser.
(function () {
  if (window.__shedWatch) return; window.__shedWatch = 1;
  var sent = {}, n = 0;
  var browser = (function (u) { return /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Other'; })(navigator.userAgent) + (/Mobi/.test(navigator.userAgent) ? ' (phone)' : '');
  function report(p) {
    var key = p.kind + '|' + p.message + '|' + (p.line || '');
    if (sent[key] || n >= 8) return; sent[key] = 1; n++;
    p.page = location.pathname; p.browser = browser;
    try { fetch('/_shed/problems', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }); } catch (e) { /* never break the page */ }
  }
  var short = function (s, k) { s = String(s == null ? '' : s); return s.length > k ? s.slice(0, k) + '…' : s; };
  var where = function (u) { try { var x = new URL(u, location.href); return x.origin === location.origin ? x.pathname : x.origin + x.pathname; } catch (e) { return short(u, 200); } };
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && (t.src || t.href)) {
      report({ kind: 'load', message: 'Couldn\'t load ' + t.tagName.toLowerCase() + ' ' + where(t.src || t.href) });
      return;
    }
    report({ kind: 'error', message: short(e.message, 300), source: e.filename ? where(e.filename) : '', line: e.lineno || 0, col: e.colno || 0, stack: short(e.error && e.error.stack, 1200) });
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason || {};
    report({ kind: 'promise', message: short(r.message || r, 300), stack: short(r.stack, 1200) });
  });
  var ce = console.error;
  console.error = function () {
    try { var a = arguments[0]; report({ kind: 'console', message: short(a && a.stack ? a.message : Array.prototype.slice.call(arguments).map(String).join(' '), 300), stack: short(a && a.stack, 1200) }); } catch (e) { /* ignore */ }
    return ce.apply(console, arguments);
  };
  // The most common way an AI-made page fails: it loads, then shows nothing.
  window.addEventListener('load', function () {
    setTimeout(function () {
      var b = document.body;
      if (!b) return;
      var text = (b.innerText || '').trim();
      var media = b.querySelector('canvas,img,svg,video,iframe,input,button');
      if (!text && !media) report({ kind: 'blank', message: 'The page was still blank 4 seconds after it loaded' });
    }, 4000);
  });
})();
