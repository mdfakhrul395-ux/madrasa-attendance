/* ShikkhaOS — সম্মিলিত মার্কশিট: অ্যাপ থেকেই প্রিন্ট, কাগজের সাইজ অনুযায়ী পুরো পাতা জুড়ে (v5)
 *
 * combined-sheet.js এর পরে লোড হবে (index.html: <script defer src="combined-sheet-fit.js"></script>)।
 * combined-sheet.js নিজে বদলাতে হয় না।
 *
 *  - নতুন বাটন "📐 পাতা ভরে প্রিন্ট করুন": চাপলেই শুধু ওই মুহূর্তে মাপ-ঠিক-করা স্টাইল বসে, তারপর অ্যাপ থেকেই প্রিন্ট ডায়ালগ খোলে
 *  - প্রিন্ট শেষে (বা বাতিল করলে) পাতা আগের অবস্থায় ফিরে যায়
 *  - আগের "সাধারণ প্রিন্ট" বাটন অপরিবর্তিত থাকে, কোনো সমস্যা হলে সেটি দিয়ে আগের মতো প্রিন্ট করা যায়
 */
(function () {
  'use strict';
  if (window.__csFitInstalled) return;
  window.__csFitInstalled = true;

  var PAPERS = { legal: ['Legal (৮.৫ × ১৪ ইঞ্চি)', 14 / 8.5], a4: ['A4 (২১০ × ২৯৭ মি.মি.)', 297 / 210], letter: ['Letter (৮.৫ × ১১ ইঞ্চি)', 11 / 8.5] };
  var K = 0.995; // পাতার মাপের চেয়ে সামান্য ছোট, যাতে ফাঁকা পাতা না আসে

  function pref() {
    var p = null, d = null;
    try { p = localStorage.getItem('csFitPaper'); d = localStorage.getItem('csFitDir'); } catch (e) { /* ignore */ }
    return { paper: PAPERS[p] ? p : 'legal', dir: d === 'landscape' ? 'landscape' : 'portrait' };
  }

  function fitCss(p) {
    var r = PAPERS[p.paper][1];
    var s = '@page{size:auto;margin:0}' +
      '@media print{' +
      '  .csFitAnc{width:100%!important;max-width:none!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;position:static!important;transform:none!important;overflow:visible!important;height:auto!important;display:block!important;float:none!important;zoom:1!important;background:#fff!important}' +
      '  html,body{margin:0!important;padding:0!important;height:auto!important;background:#fff!important}' +
      '  #csPrint .csZoom{zoom:1!important;transform:none!important}' +
      '  #csPrint .pgw{position:relative;width:100%;height:0;overflow:hidden;box-sizing:content-box;break-after:page;page-break-after:always}' +
      '  #csPrint .pgw:last-child{break-after:auto;page-break-after:auto}' +
      '  #csPrint .pgw .pg{position:absolute;margin:0!important;box-sizing:border-box!important;display:flex!important;flex-direction:column;padding-bottom:12mm!important;break-after:auto!important;page-break-after:auto!important}' +
      '  #csPrint .pg .hd,#csPrint .pg .meta{flex:none}' +
      '  #csPrint .tw{flex:1 1 0;min-height:0}' +
      '  #csPrint .tw table.t{height:100%}';
    if (p.dir === 'landscape') {
      s += '  #csPrint .pgw{padding-bottom:' + (100 / r * K).toFixed(3) + '%}' +
        '  #csPrint .pgw .pg{left:0;top:0;width:100%!important;height:100%!important}';
    } else {
      s += '  #csPrint .pgw{padding-bottom:' + (100 * r * K).toFixed(3) + '%}' +
        '  #csPrint .pgw .pg{left:100%;top:0;width:' + (100 * r * K).toFixed(3) + '%!important;height:' + (100 / (r * K)).toFixed(3) + '%!important;transform-origin:0 0;transform:rotate(90deg)}';
    }
    return s + '}';
  }

  // ---- প্রিন্টের সময়ের জন্য পাতা মোড়ানো / পরে আগের অবস্থায় ফেরানো ----
  function wrap(root) {
    var pgs = root.querySelectorAll('.pg');
    for (var i = 0; i < pgs.length; i++) {
      var pg = pgs[i];
      if (pg.parentNode.classList.contains('pgw')) continue;
      var w = document.createElement('div');
      w.className = 'pgw';
      pg.parentNode.insertBefore(w, pg);
      w.appendChild(pg);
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

  function markAnc(on) {
    var root = document.getElementById('csPrint');
    var n = root ? root.parentElement : null;
    while (n) { if (on) n.classList.add('csFitAnc'); else n.classList.remove('csFitAnc'); n = n.parentElement; }
    if (!on) { var a = document.querySelectorAll('.csFitAnc'); for (var i = 0; i < a.length; i++) a[i].classList.remove('csFitAnc'); }
  }

  function unwrap() {
    markAnc(false);
    var st = document.getElementById('csFitStyle');
    if (st) st.remove();
    var root = document.getElementById('csPrint');
    if (!root) return;
    var tws = root.querySelectorAll('.tw');
    for (var i = 0; i < tws.length; i++) {
      var tw = tws[i];
      while (tw.firstChild) tw.parentNode.insertBefore(tw.firstChild, tw);
      tw.remove();
    }
    var ws = root.querySelectorAll('.pgw');
    for (var k = 0; k < ws.length; k++) {
      var w = ws[k];
      while (w.firstChild) w.parentNode.insertBefore(w.firstChild, w);
      w.remove();
    }
  }

  function fitPrint() {
    var root = document.getElementById('csPrint');
    if (!root) { window.print(); return; }
    unwrap();
    wrap(root);
    markAnc(true);
    var st = document.createElement('style');
    st.id = 'csFitStyle';
    st.textContent = fitCss(pref());
    document.head.appendChild(st);
    window.addEventListener('afterprint', function () { setTimeout(unwrap, 300); }, { once: true });
    setTimeout(function () { window.print(); }, 150);
  }

  // ---- বাছাই ও বাটন ----
  function setup() {
    var bar = document.getElementById('csBar');
    if (!bar || document.getElementById('csFitCtl')) return;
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
    var btn = document.createElement('button');
    btn.id = 'csFitBtn';
    btn.textContent = '📐 পাতা ভরে প্রিন্ট করুন';
    btn.onclick = fitPrint;

    var first = bar.querySelector('button');
    bar.insertBefore(ctl, first);
    bar.insertBefore(btn, first);
    // আগের প্রিন্ট বাটনটি দ্বিতীয় বাটন হিসেবে থাকবে (নাম বদলে "সাধারণ")
    if (first && first.textContent.indexOf('প্রিন্ট') > -1) {
      first.className = 'secondary';
      first.style.marginTop = '8px';
      first.textContent = '🖨️ সাধারণ প্রিন্ট (আগের মতো)';
    }
    ctl.addEventListener('change', function () {
      try {
        localStorage.setItem('csFitPaper', document.getElementById('csFitPaper').value);
        localStorage.setItem('csFitDir', document.getElementById('csFitDir').value);
      } catch (e) { /* ignore */ }
    });
  }

  function start() {
    var app = document.getElementById('app') || document.body;
    new MutationObserver(function () { try { setup(); } catch (e) { console.error('[combined-sheet-fit]', e); } }).observe(app, { childList: true, subtree: true });
    setup();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
