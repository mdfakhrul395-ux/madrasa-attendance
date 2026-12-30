/* ShikkhaOS — সম্মিলিত মার্কশিট: অ্যাপ থেকেই প্রিন্ট (আগের মতো), পাতা ঠিকভাবে ভরে (v13)
 *
 * combined-sheet.js এর পরে লোড হবে (index.html: <script defer src="combined-sheet-fit.js"></script>)।
 * combined-sheet.js নিজে বদলাতে হয় না।
 *
 *  - আগের মতোই "🖨️ প্রিন্ট করুন" বাটন, অ্যাপের ভেতর থেকেই প্রিন্ট ডায়ালগ খোলে (নতুন ট্যাব/ফ্রেম নয়)
 *  - প্রিন্টের মুহূর্তে মার্কশিটের চারপাশের সব উপাদান লুকানো হয় ও ঘরের মার্জিন/প্রস্থ সরানো হয়,
 *    যাতে ফোনের প্রিন্ট লেখাকে ছোট না করে; মার্কশিট নির্বাচিত কাগজের পুরো জায়গা ভরে
 *  - প্রিন্ট শেষে (বা বাতিলে) সবকিছু আগের অবস্থায় ফিরে যায়
 */
(function () {
  'use strict';
  if (window.__csFitInstalled) return;
  window.__csFitInstalled = true;

  // [নাম, লম্বা দিক ÷ ছোট দিক, ছোট দিক (ইঞ্চি), লম্বা দিক (ইঞ্চি)]
  var PAPERS = {
    legal: ['Legal (৮.৫ × ১৪ ইঞ্চি)', 14 / 8.5, 8.5, 14],
    a4: ['A4 (২১০ × ২৯৭ মি.মি.)', 297 / 210, 8.27, 11.69],
    letter: ['Letter (৮.৫ × ১১ ইঞ্চি)', 11 / 8.5, 8.5, 11]
  };
  var CAP = 15; // প্রতি পাতায় শিক্ষার্থীর সংখ্যা (combined-sheet.js এর সাথে একই)
  var K = 0.995; // পাতার মাপের চেয়ে সামান্য ছোট, যাতে ফাঁকা পাতা না আসে
  // ফোনের প্রিন্ট ডায়ালগ লেখাকে প্রায় এই অনুপাতে ছোট করে বসায় (আপনার ফোনের প্রিভিউ মেপে পাওয়া: ≈ ০.৮৩৮),
  // এবং পাতার মাঝখানে, ওপরের দিক ধরে রাখে। এই অনুপাত ধরে ওপর-নিচের মার্জিন সমান করা হয়।
  var S_EST = 0.838;
  var MARGIN_FINAL = 22; // ওপর-নিচের মার্জিন (ছাপা পাতায় পিক্সেল ≈ ৫.৮ মি.মি.), দুদিকেই সমান

  function pref() {
    var p = null, d = null, m = null;
    try { p = localStorage.getItem('csFitPaper'); d = localStorage.getItem('csFitDir'); m = localStorage.getItem('csFitMode'); } catch (e) { /* ignore */ }
    return { paper: PAPERS[p] ? p : 'legal', dir: d === 'portrait' ? 'portrait' : 'landscape', mode: m === 'pct' ? 'pct' : 'fx' };
  }

  var FONT_CSS = '  #csPrint tr.csFill{visibility:hidden}' +
'  #csPrint .tw table.t th{font-size:12px!important}' +
      '  #csPrint .tw table.t th.sb{font-size:12.5px!important}' +
      '  #csPrint .tw table.t th.sb small{font-size:11px!important}' +
      '  #csPrint .tw table.t th.l{font-size:11.5px!important}' +
      '  #csPrint .tw table.t td{font-size:13px!important;line-height:1.15}' +
      '  #csPrint .tw table.t td.nm{font-size:13px!important;white-space:normal!important;line-height:1.15!important;padding:1px 3px 1px 5px!important;word-break:normal}' +
      '  #csPrint .tw table.t td.gg{font-size:12.5px!important;font-weight:800}' +
      '  #csPrint .tw table.t td.tt{font-weight:800}' +
      '  #csPrint .tw table.t td:last-child{font-size:12px!important}';

  // স্বয়ংক্রিয় পদ্ধতি: মার্কশিটের উচ্চতা এমনভাবে ধরা হয় যাতে ছাপা পাতায় ওপরে ও নিচে মার্জিন সমান হয়।
  // প্রস্থ পাতার প্রস্থ (১০০%) থাকে; দুপাশের ফাঁক ফোনের প্রিন্ট ডায়ালগ নিজে ঠিক করে (বদলানো যায় না)।
  function fitCssFx(p) {
    var P = PAPERS[p.paper];
    var shortPx = Math.round(P[2] * 96), longPx = Math.round(P[3] * 96);
    var land = p.dir === 'landscape';
    var pw = land ? longPx : shortPx, ph = land ? shortPx : longPx;      // ছাপা পাতার মাপ (পিক্সেল)
    var topM = Math.round(MARGIN_FINAL / S_EST);                         // ওপরের মার্জিন (লেআউট পিক্সেলে)
    var sheetH = Math.round((ph - 2 * MARGIN_FINAL) / S_EST);            // মার্কশিটের উচ্চতা
    var total = topM + sheetH;
    var s = '@page{size:auto;margin:0}' +
      '@media print{' +
      '  .csFitHide{display:none!important}' +
      '  .csFitAnc{width:100%!important;max-width:none!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;position:static!important;transform:none!important;overflow:visible!important;height:auto!important;display:block!important;float:none!important;zoom:1!important;background:#fff!important}' +
      '  html,body{margin:0!important;padding:0!important;height:auto!important;background:#fff!important}' +
      '  #csPrint .csZoom{zoom:1!important;transform:none!important}' +
      '  #csPrint .pgw{position:relative;width:100%;height:' + total + 'px;overflow:hidden;box-sizing:border-box;break-after:page;page-break-after:always}' +
      '  #csPrint .pgw:last-child{break-after:auto;page-break-after:auto}' +
      '  #csPrint .pgw .pg{position:absolute;margin:0!important;box-sizing:border-box!important;display:flex!important;flex-direction:column;padding-bottom:12mm!important;break-after:auto!important;page-break-after:auto!important}' +
      '  #csPrint .pg .hd,#csPrint .pg .meta{flex:none}' +
      '  #csPrint .tw{flex:1 1 0;min-height:0}' +
      '  #csPrint .tw table.t{height:100%}' + FONT_CSS;
    if (land) {
      s += '  #csPrint .pgw .pg{left:0;top:' + topM + 'px;width:100%!important;height:' + sheetH + 'px!important}';
    } else {
      var len = Math.round((ph - 2 * MARGIN_FINAL) / S_EST);             // ঘোরানো মার্কশিটের দৈর্ঘ্য
      s += '  #csPrint .pgw{height:' + (topM + len) + 'px}' +
        '  #csPrint .pgw .pg{left:' + pw + 'px;top:' + topM + 'px;width:' + len + 'px!important;height:' + pw + 'px!important;transform-origin:0 0;transform:rotate(90deg)}';
    }
    return s + '}';
  }

  function fitCss(p) { return p.mode === 'pct' ? fitCssPct(p) : fitCssFx(p); }

  function fitCssPct(p) {
    var r = PAPERS[p.paper][1];
    var s = '@page{size:auto;margin:0}' +
      '@media print{' +
      '  .csFitHide{display:none!important}' +
      '  .csFitAnc{width:100%!important;max-width:none!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;position:static!important;transform:none!important;overflow:visible!important;height:auto!important;display:block!important;float:none!important;zoom:1!important;background:#fff!important}' +
      '  html,body{margin:0!important;padding:0!important;height:auto!important;background:#fff!important}' +
      '  #csPrint .csZoom{zoom:1!important;transform:none!important}' +
      '  #csPrint .pgw{position:relative;width:100%;height:0;overflow:hidden;box-sizing:content-box;break-after:page;page-break-after:always}' +
      '  #csPrint .pgw:last-child{break-after:auto;page-break-after:auto}' +
      '  #csPrint .pgw .pg{position:absolute;margin:0!important;box-sizing:border-box!important;display:flex!important;flex-direction:column;padding-bottom:12mm!important;break-after:auto!important;page-break-after:auto!important}' +
      '  #csPrint .pg .hd,#csPrint .pg .meta{flex:none}' +
      '  #csPrint .tw{flex:1 1 0;min-height:0}' +
      '  #csPrint .tw table.t{height:100%}' +
      FONT_CSS;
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

  // প্রতি বিষয়ের G কলামে গ্রেডের বদলে পয়েন্ট (A+ = 5, A = 4, A- = 3.5, B = 3, C = 2, D = 1, F = 0)।
  // সর্বশেষ পাতার "গ্রেড" কলামটি (মোট ফলাফলের গ্রেড) অক্ষরেই থাকে।
  var POINTS = { 'A+': '5', 'A': '4', 'A-': '3.5', 'B': '3', 'C': '2', 'D': '1', 'F': '0' };
  function applyPoints() {
    var tables = document.querySelectorAll('#csPrint table.t');
    for (var t = 0; t < tables.length; t++) {
      var tb = tables[t];
      if (tb.getAttribute('data-pts')) continue;
      var heads = tb.querySelectorAll('thead tr:first-child th');
      var hasTotals = false;
      for (var h = 0; h < heads.length; h++) if ((heads[h].textContent || '').indexOf('অবস্থান') > -1) hasTotals = true;
      var rows = tb.querySelectorAll('tbody tr');
      for (var r = 0; r < rows.length; r++) {
        var tds = rows[r].children;
        for (var i = 0; i < tds.length; i++) {
          var td = tds[i];
          if (!td.classList.contains('gg')) continue;
          if (hasTotals && i === tds.length - 2) continue; // মোট ফলাফলের গ্রেড কলাম
          var g = (td.textContent || '').trim();
          if (POINTS.hasOwnProperty(g)) { td.setAttribute('data-g', g); td.textContent = POINTS[g]; }
        }
      }
      tb.setAttribute('data-pts', '1');
    }
  }

  // গ্রেডের রঙ: A+/A সবুজ, A-/B নীল, C/D কমলা, F লাল — এক নজরে বোঝার জন্য
  function colorGrades(root) {
    var cells = root.querySelectorAll('td.gg');
    for (var i = 0; i < cells.length; i++) {
      var g = (cells[i].getAttribute('data-g') || cells[i].textContent || '').trim(), c = '';
      if (g === 'A+' || g === 'A') c = '#166534';
      else if (g === 'A-' || g === 'B') c = '#1d4ed8';
      else if (g === 'C' || g === 'D') c = '#c2410c';
      else if (g === 'F') c = '#c0261c';
      if (c) cells[i].style.setProperty('color', c, 'important');
    }
  }

  // বেশি অঙ্কের নম্বর (১০০, ৬২.৫) ঘরের বাইরে কাটা না পড়ে, তাই অক্ষরের সংখ্যা ধরে শুধু ওই ঘরের লেখা সামান্য ছোট হয়
  // (নামের লেখা কখনো ছোট হয় না; লম্বা নাম দুই লাইনে ভাগ হয়)
  function fitText(root) {
    var cells = root.querySelectorAll('.tw table.t tbody td');
    for (var i = 0; i < cells.length; i++) {
      var td = cells[i];
      if (td.parentNode.className === 'csFill') continue;
      var len = (td.textContent || '').replace(/\s+/g, ' ').trim().length;
      if (!len) continue;
      var fs = 0;
      if (td.classList.contains('nm')) {
        fs = 0; // সব নামের লেখা একই মাপের; লম্বা নাম দুই লাইনে ভাগ হয়
      } else if (len >= 3 && !td.classList.contains('gg')) {
        // অবস্থান ("১০তম") ও গ্রেড বাদে: সংখ্যার ঘর
        fs = Math.max(7, Math.min(13, 20 / (len * 0.6)));
        if (td.parentNode.lastElementChild === td && len <= 5 && !/^[0-9.]+$/.test((td.textContent || '').trim())) fs = 0;
      }
      if (fs) td.style.setProperty('font-size', fs.toFixed(1) + 'px', 'important');
    }
  }

  // কম শিক্ষার্থীর পাতায় (যেমন শেষ পাতা) অদৃশ্য ফাঁকা সারি যোগ করা হয়, যাতে সব পাতায় সারির উচ্চতা একই থাকে
  function addFillers(root) {
    var pgs = root.querySelectorAll('.pg');
    for (var i = 0; i < pgs.length; i++) {
      var tb = pgs[i].querySelector('.tw table.t tbody');
      if (!tb) continue;
      var rows = tb.querySelectorAll('tr');
      if (!rows.length) continue;
      var tpl = rows[rows.length - 1];
      for (var n = rows.length; n < CAP; n++) {
        var tr = tpl.cloneNode(true);
        tr.className = 'csFill';
        tr.setAttribute('aria-hidden', 'true');
        var tds = tr.querySelectorAll('td');
        for (var k = 0; k < tds.length; k++) tds[k].innerHTML = '&nbsp;';
        tb.appendChild(tr);
      }
    }
  }

  // মার্কশিট থেকে উপরের দিকে গিয়ে প্রতি স্তরের অন্য সব উপাদান লুকানো, আর ঘরগুলোর মাপের বাধা সরানো
  function markPath(on) {
    if (!on) {
      var all = document.querySelectorAll('.csFitHide,.csFitAnc');
      for (var i = 0; i < all.length; i++) { all[i].classList.remove('csFitHide'); all[i].classList.remove('csFitAnc'); }
      return;
    }
    var root = document.getElementById('csPrint');
    var n = root;
    while (n && n !== document.documentElement) {
      var p = n.parentElement;
      if (!p) break;
      var kids = p.children;
      for (var k = 0; k < kids.length; k++) {
        var c = kids[k], tag = c.tagName;
        if (c !== n && tag !== 'STYLE' && tag !== 'SCRIPT' && tag !== 'LINK') c.classList.add('csFitHide');
      }
      if (p !== document.documentElement) p.classList.add('csFitAnc');
      n = p;
    }
  }

  function unwrap() {
    markPath(false);
    var fills = document.querySelectorAll('#csPrint tr.csFill');
    for (var f = 0; f < fills.length; f++) fills[f].remove();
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
    try {
      unwrap();
      wrap(root);
      addFillers(root);
      colorGrades(root);
      fitText(root);
      markPath(true);
      var st = document.createElement('style');
      st.id = 'csFitStyle';
      st.textContent = fitCss(pref());
      document.head.appendChild(st);
      window.addEventListener('afterprint', function () { setTimeout(unwrap, 300); }, { once: true });
      setTimeout(function () { window.print(); }, 200);
    } catch (e) {
      console.error('[combined-sheet-fit]', e);
      try { unwrap(); } catch (e2) { /* ignore */ }
      window.print();
    }
  }

  // ---- বাছাই ও প্রিন্ট বাটন ----
  function setup() {
    try { applyPoints(); } catch (e) { console.error('[combined-sheet-fit]', e); }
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
      '<select id="csFitDir"><option value="landscape"' + (p.dir === 'landscape' ? ' selected' : '') + '>আড়াআড়ি (Landscape)</option>' +
      '<option value="portrait"' + (p.dir === 'portrait' ? ' selected' : '') + '>লম্বা (Portrait) — মার্কশিট নিজে ঘুরে পাতা ভরবে</option></select>';
    var first = bar.querySelector('button');
    ctl.insertAdjacentHTML('beforeend',
      '<label style="font-size:13px;">প্রিন্ট মাপ পদ্ধতি</label>' +
      '<select id="csFitMode"><option value="fx"' + (p.mode === 'fx' ? ' selected' : '') + '>স্বয়ংক্রিয় (ওপর-নিচ সমান মার্জিন)</option>' +
      '<option value="pct"' + (p.mode === 'pct' ? ' selected' : '') + '>আগের পদ্ধতি (নতুনটি ঠিক না এলে)</option></select>');
    bar.insertBefore(ctl, first);
    // আগের "প্রিন্ট করুন" বাটনটিই থাকবে, শুধু এখন এটি পাতা-ভরানো প্রিন্ট চালায়
    if (first && first.textContent.indexOf('প্রিন্ট') > -1) {
      first.removeAttribute('onclick');
      first.onclick = fitPrint;
    }
    ctl.addEventListener('change', function () {
      try {
        localStorage.setItem('csFitPaper', document.getElementById('csFitPaper').value);
        localStorage.setItem('csFitDir', document.getElementById('csFitDir').value);
        localStorage.setItem('csFitMode', document.getElementById('csFitMode').value);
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
