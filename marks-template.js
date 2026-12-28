/* ShikkhaOS — মার্কশিট এন্ট্রি: শ্রেণির বিষয়-তালিকা একবার সেট করলেই বাকি শিক্ষার্থীদের জন্য বারবার বিষয়ের নাম লিখতে হবে না
 *
 * index.html-এ marks-split.js এর পরে লোড করুন:
 *   <script defer src="marks-template.js"></script>
 * app.js / firestore.rules বদলাতে হয় না (নতুন কোনো কালেকশন নেই)।
 *
 * কীভাবে কাজ করে (রেজাল্ট ট্যাবের "নতুন মার্কশিট তৈরি করুন" কার্ডে "⚡ দ্রুত এন্ট্রি" অংশ যোগ হয়):
 *  1. শ্রেণির প্রথম শিক্ষার্থীর মার্কশিট আগের মতোই বিষয় যোগ করে সংরক্ষণ করুন।
 *     সংরক্ষণ হলেই ওই শ্রেণির বিষয়-তালিকা (নাম, পূর্ণ নম্বর, মূল্যায়নের পূর্ণ নম্বর) Firestore-এ জমা হয়,
 *     তাই সব শিক্ষকের সব ফোনে একই তালিকা আসে (নিয়ম প্রকাশের আগে শুধু ওই ফোনে জমা থাকে)।
 *  2. নিজে নিজে পরের শিক্ষার্থী বাছা হয়, পরীক্ষার নাম ও শিক্ষাবর্ষ আগের মতো থাকে, আর সব বিষয় তালিকা হয়ে আসে।
 *     শুধু প্রতিটি বিষয়ের মূল্যায়ন ও সেমিস্টার নম্বর বসিয়ে "যোগ করে সংরক্ষণ করুন" চাপুন।
 *  3. মেধাক্রম প্রতি সংরক্ষণে নয়, সব শেষে একবার হিসাব হয় (রিড কমাতে)
 *  4. তালিকা না থাকলে "বিষয়-তালিকা বসান" বাটন ওই শ্রেণির আগের মার্কশিট থেকে তালিকা নেয়।
 */
(function () {
  'use strict';
  if (window.__marksTplInstalled) return;
  window.__marksTplInstalled = true;

  if (typeof renderResultsScreen !== 'function' || typeof saveMarksheet !== 'function' || typeof db === 'undefined') {
    console.error('[marks-template] app.js ও marks-split.js এর পরে এই ফাইল লোড করুন।');
    return;
  }

  var el = function (id) { return document.getElementById(id); };
  var isNum = function (v) { return typeof v === 'number' && !isNaN(v); };
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var tpl = null, tplNote = '', fromTpl = false;
  var memTpl = {}, fetched = {}, lastMsg = '';
  var formState = { sid: '', exam: '', year: '' };

  // কোন শ্রেণির কাজ চলছে (ফোনে মনে রাখা হয়); "সকল শ্রেণি" বাছলে মুছে যায়
  function workKey() { return 'csWork_' + madrasaId; }
  function loadWork() { try { return localStorage.getItem(workKey()) || ''; } catch (e) { return ''; } }
  function saveWork(c) { try { if (c) localStorage.setItem(workKey(), c); else localStorage.removeItem(workKey()); } catch (e) { /* ignore */ } }
  function studentById(id) {
    for (var i = 0; i < studentsCache.length; i++) if (studentsCache[i].id === id) return studentsCache[i];
    return null;
  }

  function cloudId(cls) { return madrasaId + '_' + encodeURIComponent(cls).replace(/%/g, '~'); }
  function cloudRef(cls) { return db.collection('subject_templates').doc(cloudId(cls)); }
  function hasTyped() {
    var a = document.querySelectorAll('#tplBox .tplIn');
    for (var i = 0; i < a.length; i++) if (a[i].value !== '') return true;
    return false;
  }
  function diag(msg, e) {
    if (e && e.code === 'permission-denied') return; // নিয়ম এখনো প্রকাশ হয়নি: ওই ফোনের তালিকাতেই কাজ চলবে
    if (typeof showDiagBanner === 'function') showDiagBanner(msg + (e && e.message ? ': ' + e.message : ''));
  }
  // তালিকা জমা: মেমরি + ফোন + Firestore (সব ফোনে একই তালিকার জন্য)
  function saveTpl(cls, list) {
    memTpl[cls] = list; fetched[cls] = true;
    cacheSet(cls, list);
    try {
      cloudRef(cls).set({ madrasaId: madrasaId, className: cls, subjects: list, updatedAt: Date.now() })
        .catch(function (e) { diag('বিষয়-তালিকা ক্লাউডে সংরক্ষণ ব্যর্থ', e); });
    } catch (e) { diag('বিষয়-তালিকা ক্লাউডে সংরক্ষণ ব্যর্থ', e); }
  }
  function cloudFetch(cls) {
    if (fetched[cls]) return;
    fetched[cls] = true;
    cloudRef(cls).get().then(function (d) {
      if (!d.exists || !Array.isArray(d.data().subjects) || !d.data().subjects.length) return;
      var list = d.data().subjects.map(function (x) { return { name: x.name, full: x.full, evalFull: isNum(x.evalFull) ? x.evalFull : 0 }; });
      memTpl[cls] = list; cacheSet(cls, list);
      var st = selStudent();
      if (st && st.className === cls && !hasTyped()) { tpl = list; tplNote = cls + ' শ্রেণির সংরক্ষিত তালিকা'; renderBox(); }
    }).catch(function (e) { diag('বিষয়-তালিকা ক্লাউড থেকে আনা যায়নি', e); });
  }

  function selStudent() {
    var s = el('resStudent');
    if (!s || !s.value) return null;
    for (var i = 0; i < studentsCache.length; i++) if (studentsCache[i].id === s.value) return studentsCache[i];
    return null;
  }
  function keyFor(cls) { return 'subjTpl_' + madrasaId + '_' + cls; }
  function cacheGet(cls) {
    try { var v = JSON.parse(localStorage.getItem(keyFor(cls)) || 'null'); return (Array.isArray(v) && v.length) ? v : null; } catch (e) { return null; }
  }
  function cacheSet(cls, list) { try { localStorage.setItem(keyFor(cls), JSON.stringify(list)); } catch (e) { /* ignore */ } }
  function toTpl(subjects) {
    return subjects.map(function (s) { return { name: s.name, full: s.full, evalFull: isNum(s.evalFull) ? s.evalFull : 0 }; });
  }
  function bn(n) { return typeof toBanglaNumeral === 'function' ? toBanglaNumeral(n) : String(n); }

  // ---------- ফর্মে অংশটি বসানো ----------
  var origRes = window.renderResultsScreen;
  window.renderResultsScreen = function (isTeacher) {
    if (isTeacher) {
      // শ্রেণির কাজ চলছে: তালিকায় শুধু ওই শ্রেণির শিক্ষার্থী (পাতা নতুন করে তৈরি হলেও)
      try {
        var wc = loadWork();
        if (wc && resultsClassFilter === 'all' && getClassList().indexOf(wc) > -1) resultsClassFilter = wc;
      } catch (e) { /* ignore */ }
    }
    var out = origRes.apply(this, arguments);
    if (isTeacher) { try { inject(); } catch (e) { console.error('[marks-template]', e); } }
    return out;
  };

  // শ্রেণি ফিল্টার বদলালে কাজের শ্রেণিও বদলায় ("সকল শ্রেণি" = কোনো নির্দিষ্ট শ্রেণি নয়)
  var origCF = window.onResultsClassFilterChange;
  if (typeof origCF === 'function') {
    window.onResultsClassFilterChange = function (value) {
      saveWork(value === 'all' ? '' : value);
      formState.sid = '';
      return origCF.apply(this, arguments);
    };
  }

  // পাতা নতুন করে তৈরি হলে আগের বাছাই (শিক্ষার্থী, পরীক্ষার নাম, শিক্ষাবর্ষ) ফিরিয়ে আনা
  function restoreForm() {
    var sel = el('resStudent'), ex = el('resExam'), yr = el('resAcademicYear');
    if (sel && formState.sid) {
      for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === formState.sid) { sel.selectedIndex = i; break; }
    }
    if (ex && !ex.value && formState.exam) ex.value = formState.exam;
    if (yr && formState.year) yr.value = formState.year;
  }

  function trackForm() {
    var sel = el('resStudent'), ex = el('resExam'), yr = el('resAcademicYear');
    if (sel) {
      sel.addEventListener('change', function () {
        formState.sid = sel.value;
        var st = studentById(sel.value);
        if (st && st.className) saveWork(st.className);
      });
    }
    if (ex) ex.addEventListener('input', function () { formState.exam = ex.value; });
    if (yr) yr.addEventListener('input', function () { formState.year = yr.value; });
  }

  function inject() {
    var ay = el('resAcademicYear');
    if (!ay || el('tplPanel')) return;
    var div = document.createElement('div');
    div.id = 'tplPanel';
    div.style.cssText = 'background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:12px;margin:12px 0 4px;';
    div.innerHTML =
      '<div style="font-weight:bold;color:#166534;">⚡ দ্রুত এন্ট্রি</div>' +
      '<p class="muted" style="font-size:12px;margin:4px 0 8px;">শ্রেণির বিষয়-তালিকা একবার সংরক্ষণ হলে বাকিদের জন্য শুধু নম্বর বসাতে হবে।</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button class="small" id="tplLoadBtn">বিষয়-তালিকা বসান</button>' +
        '<button class="small secondary" id="tplRefreshBtn">🔄 আগের মার্কশিট থেকে নতুন করে নিন</button>' +
      '</div>' +
      '<p id="tplWarn" style="margin:8px 0 0;font-size:12px;color:#b45309;"></p>' +
      '<div id="tplRank" style="margin-top:6px;font-size:12px;color:#1e40af;"></div>' +
      '<div id="tplBox"></div>';
    ay.parentNode.insertBefore(div, ay.nextSibling);
    el('tplLoadBtn').onclick = function () { load(false); };
    el('tplRefreshBtn').onclick = function () { load(true); };
    restoreForm();
    trackForm();
    var sel = el('resStudent');
    if (sel) sel.addEventListener('change', onStudentChange);
    refreshFromCache();
    markRankNote();
  }

  function onStudentChange() {
    lastMsg = '';
    refreshFromCache();
    warnIfExists();
  }

  function refreshFromCache() {
    var st = selStudent();
    tpl = null; tplNote = '';
    if (st && st.className) {
      var cls = st.className, c = memTpl[cls] || cacheGet(cls);
      if (c) { tpl = c; tplNote = cls + ' শ্রেণির সংরক্ষিত তালিকা'; }
      renderBox();
      cloudFetch(cls);
    } else {
      renderBox();
    }
  }

  function warnIfExists() {
    var w = el('tplWarn');
    if (w) w.textContent = '';
    var st = selStudent();
    var exam = el('resExam') ? el('resExam').value.trim() : '';
    var year = el('resAcademicYear') ? el('resAcademicYear').value.trim() : '';
    if (!st || !exam) return;
    db.collection('results').doc(st.id + '_' + exam + (year ? '_' + year : '')).get().then(function (d) {
      var w2 = el('tplWarn');
      if (w2 && d.exists && selStudent() && selStudent().id === st.id) w2.textContent = '⚠️ ' + st.name + '-এর এই পরীক্ষার মার্কশিট আগেই সংরক্ষিত আছে। আবার সংরক্ষণ করলে সেটি বদলে যাবে।';
    }).catch(function () { /* ignore */ });
  }

  // ---------- বিষয়-তালিকা আনা ----------
  function pickFrom(docs, cls, year, requireYear) {
    var best = null;
    docs.forEach(function (d) {
      var r = d.data();
      if (!Array.isArray(r.subjects) || !r.subjects.length) return;
      if (requireYear && (r.academicYear || '') !== year) return;
      var st = null;
      for (var i = 0; i < studentsCache.length; i++) if (studentsCache[i].id === r.studentId) { st = studentsCache[i]; break; }
      if (!st || st.className !== cls) return;
      if (!best || r.subjects.length > best.subjects.length) best = r;
    });
    return best;
  }

  function load(force) {
    var st = selStudent();
    if (!st) return alert('আগে শিক্ষার্থী নির্বাচন করুন');
    if (!st.className) return alert('এই শিক্ষার্থীর শ্রেণি দেওয়া নেই');
    var cls = st.className;
    if (!force) {
      var c = memTpl[cls] || cacheGet(cls);
      if (c) { tpl = c; tplNote = cls + ' শ্রেণির সংরক্ষিত তালিকা'; renderBox(); return; }
    }
    var exam = el('resExam') ? el('resExam').value.trim() : '';
    var year = el('resAcademicYear') ? el('resAcademicYear').value.trim() : '';
    var btn = el('tplLoadBtn'), btn2 = el('tplRefreshBtn');
    if (btn) btn.disabled = true; if (btn2) btn2.disabled = true;
    var done = function () { if (btn) btn.disabled = false; if (btn2) btn2.disabled = false; };
    var apply = function (rec, label) {
      tpl = toTpl(rec.subjects);
      tplNote = cls + ' শ্রেণি • ' + label;
      saveTpl(cls, tpl);
      renderBox();
    };
    var latest = function () {
      return db.collection('results').where('madrasaId', '==', madrasaId).orderBy('date', 'desc').limit(80).get().then(function (snap) {
        var rec = pickFrom(snap.docs, cls, '', false);
        if (rec) { apply(rec, '"' + (rec.examName || '') + '" মার্কশিট থেকে নেওয়া'); return; }
        alert('এই শ্রেণির কোনো মার্কশিট পাওয়া যায়নি।\nপ্রথম শিক্ষার্থীর বিষয়গুলো নিচের ফর্মে আগের মতো যোগ করে সংরক্ষণ করুন; এরপর বাকিদের জন্য তালিকা নিজে আসবে।');
      });
    };
    var p = exam
      ? db.collection('results').where('madrasaId', '==', madrasaId).where('examName', '==', exam).get().then(function (snap) {
          var rec = pickFrom(snap.docs, cls, year, true);
          if (rec) { apply(rec, '"' + exam + '" এর মার্কশিট থেকে নেওয়া'); return; }
          return latest();
        })
      : latest();
    p.then(done).catch(function (e) {
      done();
      alert('তালিকা আনা যায়নি: ' + e.message);
      if (typeof showDiagBanner === 'function') showDiagBanner('বিষয়-তালিকা লোড ব্যর্থ: ' + e.message);
    });
  }

  // ---------- দ্রুত এন্ট্রির সারি ----------
  var IN = 'width:100%;box-sizing:border-box;padding:8px 4px;text-align:center;border:1px solid #cbd5e1;border-radius:8px;font-size:15px;';

  function renderBox() {
    var box = el('tplBox');
    if (!box) return;
    if (!tpl) {
      box.innerHTML = '<p class="muted" style="margin:10px 0 0;font-size:12px;">এই শ্রেণির জন্য এখনো বিষয়-তালিকা নেই। প্রথম শিক্ষার্থীর মার্কশিট আগের মতো সংরক্ষণ করলেই তালিকা এখানে এসে যাবে।</p>';
      return;
    }
    var h = '<p style="margin:10px 0 4px;font-size:13px;color:#166534;"><b>' + esc(tplNote) + '</b> • ' + bn(tpl.length) + 'টি বিষয়</p>' +
      '<div style="display:grid;grid-template-columns:1fr 78px 78px;gap:6px;font-size:12px;color:#6b7280;padding:4px 0;">' +
      '<span>বিষয়</span><span style="text-align:center;">মূল্যায়ন</span><span style="text-align:center;">সেমিস্টার</span></div>';
    tpl.forEach(function (s, i) {
      var semFull = r2(s.full - s.evalFull);
      h += '<div style="display:grid;grid-template-columns:1fr 78px 78px;gap:6px;align-items:center;padding:6px 0;border-top:1px solid #d1fae5;">' +
        '<div><b>' + esc(s.name) + '</b><div class="muted" style="font-size:11px;">পূর্ণ ' + esc(s.full) + (s.evalFull > 0 ? ' (মূল্যায়ন ' + esc(s.evalFull) + ' + সেমিস্টার ' + esc(semFull) + ')' : ' (শুধু সেমিস্টার)') + '</div></div>' +
        (s.evalFull > 0
          ? '<input class="tplIn" id="tplE_' + i + '" type="number" inputmode="decimal" placeholder="/' + esc(s.evalFull) + '" style="' + IN + '">'
          : '<span style="text-align:center;color:#9ca3af;">–</span>') +
        '<input class="tplIn" id="tplS_' + i + '" type="number" inputmode="decimal" placeholder="/' + esc(semFull) + '" style="' + IN + '">' +
        '</div>';
    });
    h += '<p class="muted" style="font-size:12px;margin:8px 0;">যে বিষয়ে শিক্ষার্থী অনুপস্থিত, সেটি ফাঁকা রাখলে বাদ যাবে।</p>' +
      '<button id="tplSaveBtn">✅ যোগ করে সংরক্ষণ করুন</button>' +
      '<button class="small secondary" id="tplClearBtn" style="margin-top:8px;">তালিকা মুছুন</button>' +
      '<p id="tplMsg" style="margin:8px 0 0;font-size:13px;color:#166534;font-weight:bold;">' + esc(lastMsg) + '</p>';
    box.innerHTML = h;
    var ins = box.querySelectorAll('.tplIn');
    for (var k = 0; k < ins.length; k++) {
      (function (idx) {
        ins[idx].addEventListener('keydown', function (ev) {
          if (ev.key !== 'Enter') return;
          ev.preventDefault();
          if (ins[idx + 1]) ins[idx + 1].focus(); else el('tplSaveBtn').focus();
        });
      })(k);
    }
    el('tplSaveBtn').onclick = saveFromTpl;
    el('tplClearBtn').onclick = function () {
      var st = selStudent();
      if (!confirm('এই শ্রেণির সংরক্ষিত বিষয়-তালিকা মুছতে চান?')) return;
      if (st && st.className) {
        try { localStorage.removeItem(keyFor(st.className)); } catch (e) { /* ignore */ }
        memTpl[st.className] = null; fetched[st.className] = true;
        try { cloudRef(st.className).delete().catch(function (e) { diag('তালিকা মুছতে ব্যর্থ', e); }); } catch (e) { /* ignore */ }
      }
      tpl = null; tplNote = '';
      renderBox();
    };
  }

  function saveFromTpl() {
    var st = selStudent();
    if (!st) return alert('শিক্ষার্থী নির্বাচন করুন');
    var exam = el('resExam') ? el('resExam').value.trim() : '';
    if (!exam) return alert('পরীক্ষার নাম লিখুন');
    var out = [], skipped = 0;
    for (var i = 0; i < tpl.length; i++) {
      var s = tpl[i], ev = el('tplE_' + i), sm = el('tplS_' + i);
      var evStr = ev ? ev.value.trim() : '', smStr = sm ? sm.value.trim() : '';
      if (smStr === '' && evStr === '') { skipped++; continue; }
      if (smStr === '') return alert(s.name + ': সেমিস্টার পরীক্ষার নম্বর দিন');
      var semFull = r2(s.full - s.evalFull), w = Number(smStr);
      if (isNaN(w) || w < 0 || w > semFull) return alert(s.name + ': সেমিস্টারের নম্বর ০ থেকে ' + semFull + '-এর মধ্যে দিন');
      if (s.evalFull > 0) {
        if (evStr === '') return alert(s.name + ': মূল্যায়নের নম্বর দিন');
        var e = Number(evStr);
        if (isNaN(e) || e < 0 || e > s.evalFull) return alert(s.name + ': মূল্যায়নের নম্বর ০ থেকে ' + s.evalFull + '-এর মধ্যে দিন');
        out.push({ name: s.name, full: s.full, obtained: r2(e + w), evalFull: s.evalFull, eval: e, sem: w });
      } else {
        out.push({ name: s.name, full: s.full, obtained: r2(w), evalFull: 0, sem: w });
      }
    }
    if (!out.length) return alert('অন্তত একটি বিষয়ের নম্বর দিন');
    if (skipped && !confirm(bn(skipped) + 'টি বিষয়ের নম্বর ফাঁকা। সেগুলো বাদ দিয়ে সংরক্ষণ করবেন?')) return;
    currentMarksheetSubjects = out;
    if (typeof renderSubjectRows === 'function') renderSubjectRows();
    fromTpl = true;
    window.saveMarksheet();
  }

  // ---------- সংরক্ষণের পর: তালিকা জমা, পরের শিক্ষার্থী ----------
  var origSave = window.saveMarksheet;
  window.saveMarksheet = function () {
    var st = selStudent();
    var exam = el('resExam') ? el('resExam').value : '';
    var year = el('resAcademicYear') ? el('resAcademicYear').value : '';
    var subs = currentMarksheetSubjects.slice();
    var viaTpl = fromTpl; fromTpl = false;
    var ok = !!(st && exam.trim() && subs.length);
    var realAlert = window.alert;
    if (ok) {
      // প্রতি শিক্ষার্থীর পর "সংরক্ষণ করা হয়েছে" বার্তায় ঠিক আছে চাপতে হবে না; অন্য সব বার্তা আগের মতো দেখাবে
      window.alert = function (m) {
        if (String(m).indexOf('মার্কশিট সংরক্ষণ করা হয়েছে') === 0) return;
        return realAlert.apply(window, arguments);
      };
    }
    var out;
    try { out = origSave.apply(this, arguments); } catch (e) { window.alert = realAlert; throw e; }
    if (!ok) { window.alert = realAlert; return out; }
    var tries = 0;
    (function poll() {
      if (currentMarksheetSubjects.length === 0) { window.alert = realAlert; afterSaved(st, exam, year, subs, viaTpl); return; }
      if (++tries < 50) setTimeout(poll, 300); else window.alert = realAlert;
    })();
    return out;
  };

  function afterSaved(st, exam, year, subs, viaTpl) {
    var exEl = el('resExam'), yrEl = el('resAcademicYear');
    if (!exEl) return; // পাতা বদলে গেছে
    exEl.value = exam;
    if (yrEl) yrEl.value = year;
    // শ্রেণির তালিকা না থাকলে প্রথম শিক্ষার্থীর বিষয়গুলোই তালিকা হয় (থাকলে অকারণে বদলায় না)
    if (!viaTpl && st.className && !(memTpl[st.className] || cacheGet(st.className))) saveTpl(st.className, toTpl(subs));
    var sel = el('resStudent'), msg = '';
    var cur = selStudent();
    if (cur && cur.id !== st.id) {
      // সংরক্ষণ চলার সময় আপনি নিজেই অন্য শিক্ষার্থী বেছে নিয়েছেন: আর সরানো হবে না
      msg = '✅ ' + st.name + '-এর মার্কশিট সংরক্ষিত';
    } else {
      // পরের শিক্ষার্থী শুধু একই শ্রেণি থেকে বাছা হয়
      var next = -1;
      if (sel) {
        for (var i = sel.selectedIndex + 1; i < sel.options.length; i++) {
          var s2 = studentById(sel.options[i].value);
          if (s2 && s2.className === st.className) { next = i; break; }
        }
      }
      if (next > -1) {
        sel.selectedIndex = next;
        msg = '✅ ' + st.name + ' সংরক্ষিত • পরের শিক্ষার্থী: ' + sel.options[next].text;
      } else {
        msg = '✅ ' + st.name + ' সংরক্ষিত • ' + (st.className || 'এই') + ' শ্রেণির সব শিক্ষার্থী শেষ';
      }
    }
    if (sel) formState.sid = sel.value;
    formState.exam = exam; formState.year = year;
    lastMsg = msg;
    refreshFromCache();   // পাতার অবস্থান বদলায় না, শুধু ঘরগুলো খালি হয়
    warnIfExists();
    var w = el('tplWarn');
    if (w && !w.textContent) { w.style.color = '#166534'; w.textContent = msg; }
    setTimeout(function () { var w3 = el('tplWarn'); if (w3) w3.style.color = '#b45309'; }, 4000);
  }

  // ---------- মেধাক্রম: প্রতি সংরক্ষণে নয়, সব শেষে একবার (রিড কমাতে) ----------
  // app.js প্রতিটি মার্কশিট সংরক্ষণের পর ওই পরীক্ষার সব মার্কশিট আবার পড়ে মেধাক্রম হিসাব করে।
  // এখানে সেই হিসাব জমিয়ে রাখা হয় এবং নিচের যেকোনো একটি ঘটলে একবারই চলে:
  //  - অন্য ট্যাবে যাওয়া / কোনো মার্কশিট দেখা / অ্যাপ বন্ধ বা ব্যাকগ্রাউন্ডে যাওয়া
  //  - "🏁 এখনই মেধাক্রম হিসাব করুন" বাটন
  //  - শেষ সংরক্ষণের ৫ মিনিট পর (কিছু না করলেও)
  var origRecompute = window.recomputeMeritRanks;
  var pendingRank = {}, rankTimer = null, rankBypass = false, rankBusy = false;

  function pendingCount() { return Object.keys(pendingRank).length; }

  function markRankNote() {
    var box = el('tplRank');
    if (!box) return;
    if (rankBusy) { box.innerHTML = '⏳ মেধাক্রম হিসাব হচ্ছে...'; return; }
    if (!pendingCount()) { box.innerHTML = ''; return; }
    box.innerHTML = '⏳ মেধাক্রম হিসাব বাকি আছে (সব শিক্ষার্থী শেষ হলে একবারই হবে) ' +
      '<button class="small secondary" id="tplRankNow" style="margin-left:6px;">🏁 এখনই হিসাব করুন</button>';
    var b = el('tplRankNow');
    if (b) b.onclick = function () { flushRanks(); };
  }

  function flushRanks() {
    if (rankTimer) { clearTimeout(rankTimer); rankTimer = null; }
    var p = pendingRank; pendingRank = {};
    var ks = Object.keys(p);
    if (!ks.length) return Promise.resolve();
    rankBusy = true; markRankNote();
    var finish = function () { rankBusy = false; markRankNote(); };
    return Promise.all(ks.map(function (k) { return origRecompute(p[k].examName, p[k].academicYear); }))
      .then(finish, function (e) { finish(); diag('মেধাক্রম হিসাব ব্যর্থ', e); });
  }

  if (typeof origRecompute === 'function') {
    window.recomputeMeritRanks = function (examName, academicYear) {
      if (rankBypass) return origRecompute(examName, academicYear);
      pendingRank[(examName || '') + '||' + (academicYear || '')] = { examName: examName, academicYear: academicYear };
      if (rankTimer) clearTimeout(rankTimer);
      rankTimer = setTimeout(flushRanks, 5 * 60 * 1000);
      markRankNote();
      return Promise.resolve();
    };

    // "মেধাক্রম হালনাগাদ করুন" বাটন সঙ্গে সঙ্গেই হিসাব করবে
    var origAll = window.recomputeAllMeritRanks;
    if (typeof origAll === 'function') {
      window.recomputeAllMeritRanks = function () {
        pendingRank = {};
        if (rankTimer) { clearTimeout(rankTimer); rankTimer = null; }
        rankBypass = true;
        setTimeout(function () { rankBypass = false; }, 90000);
        markRankNote();
        return origAll.apply(this, arguments);
      };
    }

    // অন্য ট্যাবে গেলে আগে জমানো হিসাবটি চালানো হয়
    var origTab = window.teacherTab;
    if (typeof origTab === 'function') {
      window.teacherTab = function (tab) {
        if (tab !== 'results' && pendingCount()) flushRanks();
        return origTab.apply(this, arguments);
      };
    }

    // মার্কশিট দেখার আগে মেধাক্রম হালনাগাদ, যাতে মেধাক্রম সঠিক দেখায়
    var origView = window.viewMarksheet;
    if (typeof origView === 'function') {
      window.viewMarksheet = function () {
        var self = this, args = arguments;
        if (pendingCount()) {
          flushRanks().then(function () { origView.apply(self, args); });
          return;
        }
        return origView.apply(this, arguments);
      };
    }

    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && pendingCount()) flushRanks(); });
    window.addEventListener('pagehide', function () { if (pendingCount()) flushRanks(); });
  }
})();
