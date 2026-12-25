/* ShikkhaOS — সম্মিলিত মার্কশিট: প্রিন্টে নির্বাচিত কাগজের সাইজ অনুযায়ী পুরো পাতা জুড়ে বসানো
 *
 * combined-sheet.js এর পরে লোড হবে (index.html: <script defer src="combined-sheet-fit.js"></script>)।
 * combined-sheet.js নিজে বদলাতে হয় না; এটি শুধু প্রিন্টের মাপ ঠিক করে:
 *  - কাগজ A4 / Legal / Letter যেটাই হোক, মার্কশিট পুরো পাতা ভরে
 *  - কাগজ portrait থাকলে মার্কশিট নিজে ঘুরে (landscape হয়ে) পাতা ভরে, landscape হলে সরাসরি ভরে
 *  - সারির উচ্চতা বেড়ে পাতার বাকি জায়গা ভরে, তাই নিচে ফাঁকা থাকে না
 */
(function () {
  'use strict';
  if (window.__csFitInstalled) return;
  window.__csFitInstalled = true;

  var CSS = '' +
    '@page{size:auto;margin:0}' +
    '@media print{' +
    '  html,body{margin:0!important;padding:0!important;height:auto!important;background:#fff!important}' +
    '  #csPrint .csZoom{zoom:1!important;transform:none!important}' +
    '  #csPrint .pgw{position:relative;width:100vw;height:100vh;overflow:hidden;break-after:page;page-break-after:always;box-sizing:border-box}' +
    '  #csPrint .pgw:last-child{break-after:auto;page-break-after:auto}' +
    '  #csPrint .pgw .pg{margin:0!important;display:flex!important;flex-direction:column;box-sizing:border-box!important;width:100vw!important;height:100vh!important;padding-bottom:13mm!important;break-after:auto!important;page-break-after:auto!important}' +
    '  #csPrint .pg .hd,#csPrint .pg .meta{flex:none}' +
    '  #csPrint .tw{flex:1 1 0;min-height:0}' +
    '  #csPrint .tw table.t{height:100%}' +
    '}' +
    '@media print and (orientation:portrait){' +
    '  #csPrint .pgw .pg{position:absolute;top:0;left:100vw;width:100vh!important;height:100vw!important;transform-origin:0 0;transform:rotate(90deg)}' +
    '}';

  function wrap() {
    var root = document.getElementById('csPrint');
    var st = document.getElementById('csFitStyle');
    if (!root) { if (st) st.remove(); return; }
    if (!st) {
      st = document.createElement('style');
      st.id = 'csFitStyle';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    var pgs = root.querySelectorAll('.pg');
    for (var i = 0; i < pgs.length; i++) {
      var pg = pgs[i];
      if (!pg.parentNode.classList.contains('pgw')) {
        var w = document.createElement('div');
        w.className = 'pgw';
        pg.parentNode.insertBefore(w, pg);
        w.appendChild(pg);
      }
      var t = null, kids = pg.children;
      for (var j = 0; j < kids.length; j++) if (kids[j].tagName === 'TABLE' && kids[j].classList.contains('t')) { t = kids[j]; break; }
      if (t) {
        var tw = document.createElement('div');
        tw.className = 'tw';
        pg.insertBefore(tw, t);
        tw.appendChild(t);
      }
    }
  }

  var busy = false;
  function run() {
    if (busy) return;
    busy = true;
    try { wrap(); } catch (e) { console.error('[combined-sheet-fit]', e); }
    busy = false;
  }

  function start() {
    var app = document.getElementById('app') || document.body;
    new MutationObserver(run).observe(app, { childList: true, subtree: true });
    window.addEventListener('beforeprint', run);
    run();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
