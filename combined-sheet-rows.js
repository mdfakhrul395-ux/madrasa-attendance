/* ShikkhaOS — সম্মিলিত মার্কশিট: সব পাতায় সমান রো ও সমান উপর-নিচের মার্জিন
 * index.html-এ combined-sheet-fit.js এর পরে লোড হবে।
 */
(function () {
  'use strict';
  if (window.__csRowsInstalled) return;
  window.__csRowsInstalled = true;

  var ROWS = 15;                  // প্রতি পাতায় রো-এর ঘর (রো বড়/ছোট করতে এটি কমান/বাড়ান)
  var TOP = '6mm', BOTTOM = '9mm'; // বর্ডারের ভেতরের ফাঁকা
  var EDGE = '6mm';               // কাগজের কিনারা থেকে বর্ডারের দূরত্ব
  var current = null;

  function clean() {
    var old = document.querySelectorAll('.csFill, #csRowsStyle');
    for (var i = 0; i < old.length; i++) old[i].remove();
  }

  function bodyOf(table) { return table.tBodies[table.tBodies.length - 1]; }

  function apply() {
    var fit = document.getElementById('csFitStyle'); // প্রিন্ট চলাকালে থাকে
    if (fit === current) return;
    current = fit;
    clean();
    if (!fit) return;

    var tables = document.querySelectorAll('#csPrint .pg table.t');
    var max = ROWS;
    tables.forEach(function (t) {
      var b = bodyOf(t);
      if (b) max = Math.max(max, b.rows.length);
    });

    tables.forEach(function (t) {
      var b = bodyOf(t);
      if (!b || !b.rows.length) return;
      var sample = b.rows[b.rows.length - 1];
      for (var n = b.rows.length; n < max; n++) {
        var row = sample.cloneNode(true);
        row.className = 'csFill';
        b.appendChild(row);
      }
    });

    var st = document.createElement('style');
    st.id = 'csRowsStyle';
    var portrait = false;
    try { portrait = localStorage.getItem('csFitDir') === 'portrait'; } catch (e) { /* ignore */ }
    var inset = portrait ? '' : '#csPrint .pgw .pg{left:' + EDGE + '!important;top:' + EDGE + '!important;' +
      'width:calc(100% - ' + EDGE + ' - ' + EDGE + ')!important;height:calc(100% - ' + EDGE + ' - ' + EDGE + ')!important}';
    // combined-sheet.js-এর "@page A4" body-তে থাকে বলে সেটিই জিতে যায়; বাছাই করা কাগজের মাপ এখানে বসানো হয়
    var paper = 'legal';
    try { paper = localStorage.getItem('csFitPaper') || 'legal'; } catch (e) { /* ignore */ }
    var SIZES = { legal: ['14in', '8.5in'], a4: ['297mm', '210mm'], letter: ['11in', '8.5in'] };
    var sz = SIZES[paper] || SIZES.legal;
    st.textContent = '@page{size:' + (portrait ? sz[1] + ' ' + sz[0] : sz[0] + ' ' + sz[1]) + ';margin:0}' +
      '@media print{' +
      '#csPrint .pg table.t tbody td{height:7.4mm!important}' +
      '#csPrint .pgw .pg{zoom:1!important}' + // combined-sheet.js-এর zoom:.84 বাতিল, নইলে পাতা ছোট হয়
      inset +
      '#csPrint .pgw .pg{padding-top:' + TOP + '!important;padding-bottom:' + BOTTOM + '!important}' +
      '#csPrint tr.csFill, #csPrint tr.csFill>*{visibility:hidden!important;background:transparent!important;border-left:none!important;border-right:none!important;border-bottom:none!important;box-shadow:none!important}' +
      '}';
    document.body.appendChild(st); // csStyle-এর পরে থাকতে হবে
  }

  new MutationObserver(apply).observe(document.head, { childList: true });
})();
