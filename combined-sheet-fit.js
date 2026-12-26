/* ShikkhaOS — সম্মিলিত মার্কশিট: প্রিন্টে নির্বাচিত কাগজের সাইজ অনুযায়ী পুরো পাতা জুড়ে বসানো (v2)
 *
 * combined-sheet.js এর পরে লোড হবে (index.html: <script defer src="combined-sheet-fit.js"></script>)।
 * combined-sheet.js নিজে বদলাতে হয় না।
 *
 * কীভাবে কাজ করে:
 *  - সম্মিলিত মার্কশিটের পাতায় "প্রিন্টের কাগজ" ও "পাতার দিক" বাছাই আসে (Legal / A4 / Letter; লম্বা / আড়াআড়ি)
 *  - প্রিন্ট ডায়ালগে একই কাগজ ও দিক বাছলে মার্কশিট ঠিক পুরো পাতা ভরে (শতাংশ-ভিত্তিক মাপ, ভিউপোর্ট ইউনিট নয়)
 *  - কাগজ লম্বা (portrait) বাছলে মার্কশিট নিজে ঘুরে পাতা ভরে; সারির উচ্চতা বেড়ে বাকি জায়গা ভরে
 */
(function () {
  'use strict';
  if (window.__csFitInstalled) return;
  window.__csFitInstalled = true;

  var PAPERS = { legal: ['Legal (৮.৫ × ১৪ ইঞ্চি)', 14 / 8.5], a4: ['A4 (২১০ × ২৯৭ মি.মি.)', 297 / 210], letter: ['Letter (৮.৫ × ১১ ইঞ্চি)', 11 / 8.5] };
  var K = 0.995; // পাতার মাপের চেয়ে সামান্য ছোট, যাতে ফাঁকা পাতা না আসে

  function pref() {
    var p = localStorage.getItem('csFitPaper'), d = localStorage.getItem('csFitDir');
    return { paper: PAPERS[p] ? p : 'legal', dir: d === 'landscape' ? 'landscape' : 'portrait' };
  }

  function css(p) {
    var r = PAPERS[p.paper][1];
    var base = '' +
      '@page{size:auto;margin:0}' +
      '@media print{' +
      '  html,body{margin:0!important;padding:0!important;height:auto!important;background:#fff!important}' +
      '  #csPrint .csZoom{zoom:1!important;transform:none!important}' +
      '  #csPrint .pgw{position:relative;width:100%;height:0;overflow:hidden;box-sizing:content-box;break-after:page;page-break-after:always;break-inside:avoid;page-break-inside:avoid}' +
      '  #csPrint .pgw:last-child{break-after:auto;page-break-after:auto}' +
      '  #csPrint .pgw .pg{position:absolute;margin:0!important;box-sizing:border-box!important;display:flex!important;flex-direction:column;padding-bottom:12mm!important;break-after:auto!important;page-break-after:auto!important}' +
      '  #csPrint .pg .hd,#csPrint .pg .meta{flex:none}' +
      '  #csPrint .tw{flex:1 1 0;min-height:0}' +
      '  #csPrint .tw table.t{height:100%}';
    if (p.dir === 'landscape') {
      base += '  #csPrint .pgw{padding-bottom:' + (100 / r * K).toFixed(3) + '%}' +
        '  #csPrint .pgw .pg{left:0;top:0;width:100%!important;height:100%!important}';
    } else {
      base += '  #csPrint .pgw{padding-bottom:' + (100 * r * K).toFixed(3) + '%}' +
        '  #csPrint .pgw .pg{left:100%;top:0;width:' + (100 * r * K).toFixed(3) + '%!important;height:' + (100 / (r * K)).toFixed(3) + '%!important;transform-origin:0 0;transform:rotate(90deg)}';
    }
    return base + '}';
  }

  function applyStyle() {
    var st = document.getElementById('csFitStyle');
    if (!st) { st = document.createElement('style'); st.id = 'csFitStyle'; document.head.appendChild(st); }
    st.textContent = css(pref());
  }

  function addControls() {
    if (document.getElementById('csFitCtl')) return;
    var bar = document.getElementById('csBar');
    if (!bar) return;
    var p = pref();
    var ctl = document.createElement('div');
    ctl.id = 'csFitCtl';
    ctl.className = 'no-print';
    ctl.style.cssText = 'margin:6px 0 10px;';
    ctl.innerHTML =
      '<label style="font-size:13px;">প্রিন্টের কাগজ (প্রিন্ট ডায়ালগেও একই কাগজ বাছুন)</label>' +
      '<select id="csFitPaper">' + Object.keys(PAPERS).map(function (k) { return '<option value="' + k + '"' + (k === p.paper ? ' selected' : '') + '>' + PAPERS[k][0] + '</option>'; }).join('') + '</select>' +
      '<label style="font-size:13px;">পাতার দিক (ডায়ালগের Orientation-এর সাথে মিলিয়ে)</label>' +
      '<select id="csFitDir"><option value="portrait"' + (p.dir === 'portrait' ? ' selected' : '') + '>লম্বা (Portrait) — মার্কশিট নিজে ঘুরে পাতা ভরবে</option>' +
      '<option value="landscape"' + (p.dir === 'landscape' ? ' selected' : '') + '>আড়াআড়ি (Landscape)</option></select>';
    var firstBtn = bar.querySelector('button');
    bar.insertBefore(ctl, firstBtn);
    ctl.addEventListener('change', function () {
      try {
        localStorage.setItem('csFitPaper', document.getElementById('csFitPaper').value);
        localStorage.setItem('csFitDir', document.getElementById('csFitDir').value);
      } catch (e) { /* ignore */ }
      applyStyle();
    });
  }

  function wrap() {
    var root = document.getElementById('csPrint');
    var st = document.getElementById('csFitStyle');
    if (!root) { if (st) st.remove(); return; }
    applyStyle();
    addControls();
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
