/* ShikkhaOS — চূড়ান্ত ফলাফল বিবরণী (৩য় সেমিস্টার শেষে শ্রেণির সবার চূড়ান্ত ফলাফল একটি পাতায়, প্রিন্টের জন্য)
 *
 * index.html-এ marks-template.js এর পরে লোড করুন:
 *   <script defer src="final-sheet.js"></script>
 * app.js / final-result.js / firestore.rules বদলাতে হয় না (নতুন কোনো কালেকশন নেই)।
 *
 * কীভাবে কাজ করে:
 *  - রেজাল্ট ট্যাবের ওপরে "🏁 চূড়ান্ত ফলাফল বিবরণী" কার্ড আসে (শুধু শিক্ষকের জন্য)
 *  - শ্রেণি, শিক্ষাবর্ষ ও তিনটি সেমিস্টারের পরীক্ষা বাছলে ওই শ্রেণির সবার চূড়ান্ত ফলাফল নিজে হিসাব হয়
 *  - হিসাব final-result.js এর নিয়মেই: ১ম ২৫% + ২য় ২৫% + ৩য় ৫০%; অকৃতকার্য শুধু ৩য় সেমিস্টারে ফেল করলে
 *  - কলাম: রোল, নাম, সর্বমোট নম্বর, প্রাপ্ত নম্বর, গ্রেড পয়েন্ট, লেটার গ্রেড, অবস্থান, মন্তব্য
 *  - ৩য় সেমিস্টারের মার্কশিট না থাকলে "Abs"; নিচে গ্রেডভিত্তিক সংখ্যা ও মোট
 */
(function () {
  'use strict';
  if (window.__finalSheetInstalled) return;
  window.__finalSheetInstalled = true;

  if (typeof renderResultsScreen !== 'function' || typeof computeMarksheetTotals !== 'function' ||
      typeof gradeFromAvgGpa !== 'function' || typeof db === 'undefined') {
    console.error('[final-sheet] app.js এর পরে এই ফাইল লোড করুন।');
    return;
  }

  var W = [0.25, 0.25, 0.5];
  var SEMS = ['১ম সেমিস্টার', '২য় সেমিস্টার', '৩য় সেমিস্টার'];
  var GRADES = ['A+', 'A', 'A-', 'B', 'C', 'D', 'F'];
  var el = function (id) { return document.getElementById(id); };
  var r2 = function (v) { return Math.round((Number(v) + 1e-9) * 100) / 100; };
  var yk = function (y) { return y || '_'; };
  var examList = null;          // সাম্প্রতিক মার্কশিট থেকে পাওয়া পরীক্ষার তালিকা (সেশনে একবার)
  var docCache = {};            // "পরীক্ষা||বছর" → সব মার্কশিট (সেশনে একবার পড়া হয়)

  // ---------- রেজাল্ট ট্যাবে এন্ট্রি কার্ড ----------
  var origRes = window.renderResultsScreen;
  window.renderResultsScreen = function (isTeacher) {
    var out = origRes.apply(this, arguments);
    try {
      // সুপার অ্যাডমিন যে মাদ্রাসার "চূড়ান্ত ফলাফল" বন্ধ করেছেন, সেখানে এই কার্ডও আসে না
      if (isTeacher && typeof role !== 'undefined' && role === 'teacher' && !(appSettings && appSettings.finalResultEnabled === false)) {
        var app = el('app');
        if (app && !el('fsEntryCard')) {
          var html = '<div class="card" id="fsEntryCard" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
            '<div><b>🏁 চূড়ান্ত ফলাফল বিবরণী</b><div class="muted" style="font-size:12px;">৩য় সেমিস্টারের পর পুরো শ্রেণির চূড়ান্ত ফলাফল, প্রিন্টের জন্য</div></div>' +
            '<button class="small" onclick="fsOpen()">খুলুন</button></div>';
          var cs = el('csEntryCard');
          if (cs) cs.insertAdjacentHTML('afterend', html); else app.insertAdjacentHTML('afterbegin', html);
        }
      }
    } catch (e) { /* ignore */ }
    return out;
  };

  // ---------- নির্বাচনের পাতা ----------
  window.fsOpen = function () {
    if (typeof renderTeacherNav === 'function') renderTeacherNav('results');
    var classes = getClassList();
    var savedCls = localStorage.getItem('fsClass') || '';
    var year = localStorage.getItem('fsYear') || String(new Date().getFullYear());
    var branch = (appSettings && appSettings.branch) || localStorage.getItem('csBranch') || '';
    setScreen(
      '<div class="card">' +
        '<h2>চূড়ান্ত ফলাফল বিবরণী</h2>' +
        '<label>শ্রেণি</label>' +
        '<select id="fsClass">' + (classes.map(function (c) { return '<option value="' + esc(c) + '"' + (c === savedCls ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') || '<option value="">কোনো শ্রেণি নেই</option>') + '</select>' +
        '<label>শিক্ষাবর্ষ</label>' +
        '<input id="fsYear" value="' + esc(year) + '" inputmode="numeric">' +
        '<p class="muted" style="font-size:12px;margin:10px 0 0;">তিনটি সেমিস্টারের পরীক্ষা (নিজে নিজে বসে; ভুল হলে বদলান)</p>' +
        [0, 1, 2].map(function (i) { return '<label>' + SEMS[i] + ' (' + ['২৫%', '২৫%', '৫০%'][i] + ')</label><select id="fsSem' + i + '"><option value="">লোড হচ্ছে...</option></select>'; }).join('') +
        '<label>শাখা (ঐচ্ছিক, যেমন: দাখিল)</label>' +
        '<input id="fsBranch" value="' + esc(branch) + '" placeholder="শাখার নাম">' +
        '<p id="fsErr" class="muted" style="color:#dc2626;"></p>' +
        '<button id="fsGo" onclick="fsBuild()">চূড়ান্ত ফলাফল বিবরণী তৈরি করুন</button>' +
        '<button class="secondary" onclick="renderResultsScreen(true)" style="margin-top:8px;">ফিরে যান</button>' +
      '</div>');
    var y = el('fsYear');
    if (y) y.addEventListener('input', function () { fillSems(); });
    loadExamList();
  };

  function configFor(year) {
    var all = appSettings && appSettings.finalResultExams;
    var c = all && all[yk(year)];
    return (Array.isArray(c) && c.length === 3) ? c.slice() : null;
  }

  function loadExamList() {
    if (examList) { fillSems(); return; }
    // সাম্প্রতিক মার্কশিট থেকে পরীক্ষার নাম ও তারিখ (রিডের খরচ কমাতে সর্বোচ্চ ১৫০টি)
    db.collection('results').where('madrasaId', '==', madrasaId).orderBy('date', 'desc').limit(150).get()
      .then(function (snap) {
        var map = {};
        snap.docs.forEach(function (d) {
          var r = d.data();
          if (!r.examName) return;
          var k = r.examName + '||' + (r.academicYear || '');
          var dt = r.date || '';
          if (!map[k] || dt < map[k].date) map[k] = { examName: r.examName, year: r.academicYear || '', date: dt };
        });
        examList = Object.keys(map).map(function (k) { return map[k]; });
        fillSems();
      })
      .catch(function (e) {
        examList = [];
        fillSems();
        if (typeof showDiagBanner === 'function') showDiagBanner('চূড়ান্ত ফলাফল: পরীক্ষার তালিকা লোড ব্যর্থ: ' + e.message);
      });
  }

  function fillSems() {
    var yEl = el('fsYear');
    if (!yEl) return;
    var year = yEl.value.trim();
    var names = [];
    (examList || []).filter(function (x) { return x.year === year; })
      .sort(function (a, b) { return a.date.localeCompare(b.date); })
      .forEach(function (x) { names.push(x.examName); });
    var cfg = configFor(year);
    var all = names.slice();
    if (cfg) cfg.forEach(function (n) { if (all.indexOf(n) < 0) all.push(n); });
    var pick = cfg || names.slice(0, 3);
    for (var i = 0; i < 3; i++) {
      var sel = el('fsSem' + i);
      if (!sel) continue;
      if (!all.length) { sel.innerHTML = '<option value="">এই শিক্ষাবর্ষে কোনো পরীক্ষা পাওয়া যায়নি</option>'; continue; }
      sel.innerHTML = '<option value="">— বাছুন —</option>' + all.map(function (n) {
        return '<option value="' + esc(n) + '"' + (pick[i] === n ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('');
    }
  }

  // ---------- তৈরি ----------
  function loadExam(exam, year) {
    var key = exam + '||' + year;
    if (docCache[key]) return Promise.resolve(docCache[key]);
    return db.collection('results').where('madrasaId', '==', madrasaId)
      .where('examName', '==', exam).where('academicYear', '==', year).get()
      .then(function (snap) {
        var map = {};
        snap.docs.forEach(function (d) {
          var r = d.data();
          if (Array.isArray(r.subjects) && r.subjects.length) map[r.studentId] = r;
        });
        docCache[key] = map;
        return map;
      });
  }

  window.fsBuild = function () {
    var err = el('fsErr'); if (err) err.textContent = '';
    var cls = el('fsClass') ? el('fsClass').value : '';
    var year = el('fsYear') ? el('fsYear').value.trim() : '';
    var branch = el('fsBranch') ? el('fsBranch').value.trim() : '';
    var exams = [0, 1, 2].map(function (i) { return el('fsSem' + i) ? el('fsSem' + i).value : ''; });
    if (!cls) { if (err) err.textContent = 'শ্রেণি বাছাই করুন'; return; }
    if (exams.some(function (x) { return !x; })) { if (err) err.textContent = 'তিনটি সেমিস্টারের পরীক্ষাই বাছুন'; return; }
    if (new Set(exams).size !== 3) { if (err) err.textContent = 'তিনটি সেমিস্টারে তিনটি আলাদা পরীক্ষা বাছুন'; return; }
    try { localStorage.setItem('fsClass', cls); localStorage.setItem('fsYear', year); localStorage.setItem('csBranch', branch); } catch (e) { /* ignore */ }
    var btn = el('fsGo');
    if (btn) { btn.disabled = true; btn.textContent = 'লোড হচ্ছে...'; }
    Promise.all(exams.map(function (n) { return loadExam(n, year); }))
      .then(function (maps) { show(cls, year, branch, exams, maps); })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'চূড়ান্ত ফলাফল বিবরণী তৈরি করুন'; }
        if (err) err.textContent = 'লোড ব্যর্থ: ' + e.message;
        if (typeof showDiagBanner === 'function') showDiagBanner('চূড়ান্ত ফলাফল বিবরণী লোড ব্যর্থ: ' + e.message);
      });
  };

  // ---------- হিসাব (final-result.js এর নিয়মে) ----------
  function compute(students, maps) {
    var rows = students.map(function (st) {
      var rs = maps.map(function (m) { return m[st.id] || null; });
      var row = { st: st, status: 'ok' };
      if (!rs[2]) { row.status = 'abs'; return row; }
      if (!rs[0] || !rs[1]) { row.status = 'incomplete'; return row; }
      var sums = rs.map(function (r) { return computeMarksheetTotals(r.subjects); });
      var marks = 0, full = 0, gpa = 0;
      for (var i = 0; i < 3; i++) {
        marks += sums[i].totalObtained * W[i];
        full += sums[i].totalFull * W[i];
        gpa += Number(sums[i].gpa) * W[i];
      }
      gpa = r2(gpa);
      row.marks = marks; row.full = full; row.gpa = gpa;
      row.failed = !!sums[2].hasFailedSubject;
      var g = gradeFromAvgGpa(gpa);
      row.grade = row.failed ? 'F' : (g === 'F' ? 'D' : g);
      return row;
    });
    // অবস্থান: চূড়ান্ত জিপিএ → সর্বমোট নম্বর → রোল; অকৃতকার্যের অবস্থান নেই
    var pass = rows.filter(function (x) { return x.status === 'ok' && !x.failed; }).sort(function (a, b) {
      return (b.gpa - a.gpa) || (b.marks - a.marks) || meritRollCompare(a.st.roll, b.st.roll);
    });
    pass.forEach(function (x, i) { x.rank = i + 1; });
    var counts = {}; GRADES.forEach(function (g) { counts[g] = 0; });
    var abs = 0;
    rows.forEach(function (x) {
      if (x.status === 'abs') abs++;
      else if (x.status === 'ok') counts[x.grade]++;
    });
    return { rows: rows, counts: counts, abs: abs };
  }

  // প্রিন্টের সময় মার্কশিটের চারপাশের সব উপাদান লুকানো ও ঘরগুলোর মার্জিন/প্যাডিং সরানো হয় (ওপরের বাড়তি ফাঁক ও ছোট হয়ে যাওয়া ঠেকাতে);
  // প্রিন্ট শেষে সবকিছু আগের অবস্থায় ফেরে।
  function fsMark(on) {
    if (!on) {
      var all = document.querySelectorAll('.fsHide,.fsAnc');
      for (var i = 0; i < all.length; i++) { all[i].classList.remove('fsHide'); all[i].classList.remove('fsAnc'); }
      return;
    }
    var n = el('fsPrint');
    while (n && n !== document.documentElement) {
      var p = n.parentElement;
      if (!p) break;
      var kids = p.children;
      for (var k = 0; k < kids.length; k++) {
        var c = kids[k], tag = c.tagName;
        if (c !== n && tag !== 'STYLE' && tag !== 'SCRIPT' && tag !== 'LINK') c.classList.add('fsHide');
      }
      if (p !== document.documentElement) p.classList.add('fsAnc');
      n = p;
    }
  }

  window.fsPrint = function () {
    try {
      fsMark(false);
      fsMark(true);
      window.addEventListener('afterprint', function () { setTimeout(function () { fsMark(false); }, 300); }, { once: true });
      setTimeout(function () { window.print(); }, 150);
    } catch (e) {
      fsMark(false);
      alert('প্রিন্ট শুরু করা যায়নি: ' + e.message);
    }
  };

  // ---------- পাতা ----------
  var GT = '<table class="fsg"><tr><th>Class Interval</th><th>Grade Point</th><th>Letter Grade</th></tr>' +
    [['80-100', '5.00', 'A+'], ['70-79', '4.00', 'A'], ['60-69', '3.50', 'A-'], ['50-59', '3.00', 'B'], ['40-49', '2.00', 'C'], ['33-39', '1.00', 'D'], ['00-32', '0.00', 'F']]
      .map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + x[1] + '</td><td>' + x[2] + '</td></tr>'; }).join('') + '</table>';

  var CSS = '' +
    '@page{size:auto;margin:0}' +
    '#fsPrint{background:#fff;color:#111;padding:10px 8px;border:1px solid #cfd8d3;border-radius:10px;box-sizing:border-box}' +
    '#fsPrint .fh{display:flex;align-items:flex-start;gap:10px}' +
    '#fsPrint .fh .fl{flex:0 0 76px}' +
    '#fsPrint .fh .fl img{width:72px;height:72px;object-fit:contain;display:block}' +
    '#fsPrint .fh .fc{flex:1 1 auto;text-align:center;min-width:0}' +
    '#fsPrint .fh .bs{font-size:12px;color:#555}' +
    '#fsPrint .fh h1{font-size:27px;margin:0;color:#0b5d3b;line-height:1.25}' +
    '#fsPrint .fh p{font-size:13px;margin:2px 0}' +
    '#fsPrint .fh .tt{display:inline-block;margin-top:4px;font-weight:800;font-size:17px;border-bottom:2px solid #0b5d3b;padding:0 8px}' +
    '#fsPrint .fh .fr{flex:0 0 auto;margin-right:-8px}' +
    '#fsPrint table.fsg{border-collapse:collapse;font-size:9px;width:auto;margin:0}' +
    '#fsPrint table.fsg td,#fsPrint table.fsg th{border:1px solid #b9c9c1;padding:0 5px;text-align:center;font-weight:500;background:#fff;color:#111;font-size:9px;line-height:1.25;height:auto}' +
    '#fsPrint table.fsg th{background:#0b5d3b;color:#fff}' +
    '#fsPrint .fm{display:flex;justify-content:space-between;font-weight:700;font-size:15px;margin:10px 2px 5px}' +
    '#fsPrint table.ft{width:100%;border-collapse:collapse;table-layout:fixed;font-size:15px;margin:0}' +
    '#fsPrint table.ft th,#fsPrint table.ft td{border:1px solid #333;padding:1px 4px;text-align:center;background:#fff;color:#111;height:24px;line-height:1.2;overflow:hidden;white-space:nowrap}' +
    '#fsPrint table.ft th{background:#0b5d3b;color:#fff;font-size:14px;height:auto;padding:5px 3px;white-space:normal}' +
    '#fsPrint table.ft td.nm{text-align:left;padding-left:8px;white-space:normal}' +
    '#fsPrint table.ft td.cm{font-size:14px;padding:1px 2px}' +
    '#fsPrint table.ft tr:nth-child(even) td{background:#f4f8f6}' +
    '#fsPrint table.ft tr{break-inside:avoid;page-break-inside:avoid}' +
    '#fsPrint table.ft td.g{font-weight:700}' +
    '#fsPrint table.ft tr.lastrow{break-after:avoid;page-break-after:avoid}' +
    '#fsPrint table.ft tr.sumr td{padding:0;height:auto;background:#fff!important}' +
    '#fsPrint .sum{display:flex;flex-wrap:nowrap;font-size:13.5px;font-weight:700}' +
    '#fsPrint .sum span{flex:1 1 0;min-width:0;white-space:nowrap;text-align:center;padding:6px 1px;border-right:1px solid #333}' +
    '#fsPrint .sum span:last-child{border-right:0}' +
    '#fsPrint .sgn{display:flex;justify-content:flex-end;margin-top:40px;break-inside:avoid;page-break-inside:avoid}' +
    '#fsPrint .sgn div{min-width:250px;text-align:center;border-top:1.5px solid #111;padding-top:4px;font-size:14px;font-weight:700}' +
    '@media screen{' +
    '  #fsPrint .fwx{overflow-x:auto}' +
    '  #fsPrint table.ft{min-width:700px}' +
    '}' +
    '@media screen and (max-width:700px){' +
    '  #fsPrint .fh{display:block}' +
    '  #fsPrint .fh .fl img{margin:0 auto 4px}' +
    '  #fsPrint .fh .fr{margin:8px auto 0;display:flex;justify-content:center}' +
    '}' +
    '@media print{' +
    '  #bottomNav,#topBar,header,.no-print,#fsBar{display:none!important}' +
    '  .fsHide{display:none!important}' +
    '  .fsAnc{width:100%!important;max-width:none!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;position:static!important;transform:none!important;overflow:visible!important;height:auto!important;display:block!important;float:none!important;zoom:1!important;background:#fff!important}' +
    '  html,body{background:#fff!important;margin:0!important;padding:0!important}' +
    '  #fsPrint{border:0;border-radius:0;padding:28px 30px}' +
    '  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '}';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function show(cls, year, branch, exams, maps) {
    var students = studentsByClass(cls);
    if (!students.length) { alert('এই শ্রেণিতে কোনো শিক্ষার্থী নেই'); fsOpen(); return; }
    var data = compute(students, maps);
    var logo = safeDataUrl(appSettings && appSettings.logoDataUrl);
    var name = (appSettings && appSettings.madrasaName) || 'শিক্ষা প্রতিষ্ঠান';
    var addr = [(appSettings && appSettings.address) || '', (appSettings && appSettings.phone) || ''].filter(Boolean).join(' । ');
    var yTxt = year ? '- ' + toBanglaNumeral(year) + ' খ্রি.' : '';

    // "Abs" সারিতে সর্বমোট নম্বর: ওই শ্রেণির অন্য শিক্ষার্থীদের সর্বমোট নম্বরই দেখানো হয়
    var fullRef = null;
    data.rows.forEach(function (x) { if (x.status === 'ok' && fullRef === null) fullRef = Math.round(x.full); });

    var body = data.rows.map(function (x) {
      var roll = (x.st.roll !== undefined && x.st.roll !== null && String(x.st.roll).trim() !== '') ? toBanglaNumeral(String(x.st.roll).trim()) : '-';
      var cells;
      if (x.status === 'ok') {
        var comment = x.failed ? 'অকৃতকার্য' : '';
        cells = '<td>' + esc(Math.round(x.full)) + '</td><td>' + esc(Math.round(x.marks)) + '</td><td>' + esc(x.gpa.toFixed(2)) +
          '</td><td class="g">' + esc(x.grade) + '</td><td>' + (x.rank ? esc(banglaOrdinal(x.rank)) : '-') + '</td><td class="cm">' + comment + '</td>';
      } else {
        var cm = x.status === 'abs' ? 'Abs' : 'অসম্পূর্ণ';
        cells = '<td>' + (x.status === 'abs' && fullRef !== null ? fullRef : '-') + '</td><td>-</td><td>-</td><td>-</td><td>-</td><td class="cm">' + cm + '</td>';
      }
      return '<tr' + (x === data.rows[data.rows.length - 1] ? ' class="lastrow"' : '') + '><td>' + esc(roll) + '</td><td class="nm">' + esc(x.st.name) + '</td>' + cells + '</tr>';
    }).join('');

    var total = data.rows.length;
    var sum = GRADES.map(function (g) { return '<span>' + esc(g) + '= ' + pad2(data.counts[g]) + '</span>'; }).join('') +
      '<span>Abs.= ' + pad2(data.abs) + '</span><span>Total= ' + pad2(total) + '</span>';

    setScreen('<style id="fsStyle">' + CSS + '</style>' +
      '<div id="fsBar" class="card no-print">' +
        '<h2 style="margin-bottom:4px;">চূড়ান্ত ফলাফল বিবরণী প্রস্তুত</h2>' +
        '<p class="muted" style="margin:0 0 8px;">' + esc(cls) + ' • ' + esc(year || '-') + ' • ' + toBanglaNumeral(total) + ' জন শিক্ষার্থী' + (data.abs ? ' • Abs ' + toBanglaNumeral(data.abs) + ' জন' : '') + '</p>' +
        '<p class="muted" style="font-size:12px;margin:0 0 8px;">' + esc(SEMS[0]) + ': ' + esc(exams[0]) + ' • ' + esc(SEMS[1]) + ': ' + esc(exams[1]) + ' • ' + esc(SEMS[2]) + ': ' + esc(exams[2]) + '</p>' +
        '<button onclick="fsPrint()">🖨️ প্রিন্ট করুন</button>' +
        '<button class="secondary" onclick="fsOpen()" style="margin-top:8px;">ফিরে যান</button>' +
        '<p class="muted" style="font-size:12px;margin:8px 0 0;">প্রিন্ট ডায়ালগে কাগজ A4 বা Legal, দিক Portrait (লম্বা) বাছুন। এক পাতায় ৪০ জন পর্যন্ত আঁটবে।</p>' +
      '</div>' +
      '<div id="fsPrint">' +
        '<div class="fh"><div class="fl">' + (logo ? '<img src="' + esc(logo) + '" alt="">' : '') + '</div>' +
          '<div class="fc"><div class="bs">বিসমিল্লাহির রাহমানির রাহীম</div><h1>' + esc(name) + '</h1>' + (addr ? '<p>' + esc(addr) + '</p>' : '') +
          '<span class="tt">চূড়ান্ত ফলাফল বিবরণী' + esc(yTxt) + '</span></div>' +
          '<div class="fr">' + GT + '</div></div>' +
        '<div class="fm"><span>শ্রেণি: ' + esc(cls) + '</span><span>' + (branch ? 'শাখা: ' + esc(branch) : '') + '</span></div>' +
        '<div class="fwx"><table class="ft"><colgroup><col style="width:7%"><col style="width:28%"><col style="width:11%"><col style="width:10%"><col style="width:10%"><col style="width:9%"><col style="width:10%"><col style="width:15%"></colgroup>' +
        '<tbody><tr class="fhr"><th>রোল<br>নং</th><th>শিক্ষার্থীর নাম</th><th>সর্বমোট<br>নম্বর</th><th>প্রাপ্ত<br>নম্বর</th><th>গ্রেড<br>পয়েন্ট</th><th>লেটার<br>গ্রেড</th><th>অবস্থান</th><th>মন্তব্য</th></tr>' + body + '<tr class="sumr"><td colspan="8"><div class="sum">' + sum + '</div></td></tr></tbody></table></div>' +
        '<div class="sgn"><div>প্রধান শিক্ষক / ব্যবস্থাপনা পরিচালকের স্বাক্ষর</div></div>' +
      '</div>');
  }
})();
