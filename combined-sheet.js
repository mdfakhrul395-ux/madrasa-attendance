/* ShikkhaOS — সম্মিলিত মার্কশিট (সকল শিক্ষার্থীর সকল বিষয় একসাথে, A4 landscape)
 *
 * index.html এ seat-plan.js এর পরে এবং class-order.js এর আগে লোড করুন:
 *   <script defer src="combined-sheet.js"></script>
 * app.js / dashboard.js / firestore.rules বদলাতে হয় না (নতুন কোনো কালেকশন নেই)।
 *
 * কীভাবে কাজ করে:
 *  - রেজাল্ট ট্যাবের ওপরে "সম্মিলিত মার্কশিট" কার্ড আসে (শুধু শিক্ষকের জন্য)
 *  - শ্রেণি + পরীক্ষা বাছলে ওই পরীক্ষার সংরক্ষিত মার্কশিট থেকে সব ঘর নিজে ভরে যায়
 *  - M = মূল্যায়ন, W = সেমিস্টার পরীক্ষা, T = মোট, G = গ্রেড
 *  - সর্বমোট, জিপিএ, গ্রেড অ্যাপের বর্তমান নিয়মেই; অবস্থান: জিপিএ → মোট নম্বর → রোল (ফেল করলে অবস্থান নেই)
 */
(function () {
  'use strict';

  if (typeof renderResultsScreen !== 'function' || typeof computeMarksheetTotals !== 'function' || typeof db === 'undefined') {
    console.error('[combined-sheet] app.js এর পরে এই ফাইল লোড করুন।');
    return;
  }

  const el = id => document.getElementById(id);
  let examCache = null;
  const addrKey = () => 'csAddress_' + madrasaId;
  const getAddress = () => localStorage.getItem(addrKey()) || (appSettings && appSettings.address) || '';

  // ---------- মূল্যায়ন (M) ও সেমিস্টার পরীক্ষা (W) আলাদা করা ----------
  // marks-split.js প্রতিটি বিষয়ে eval (মূল্যায়ন), sem (সেমিস্টার পরীক্ষা) ও evalFull রাখে।
  // মূল্যায়ন না থাকলে (evalFull = 0) M ফাঁকা। পুরনো মার্কশিটে এই ফিল্ড নেই: তখন M ফাঁকা, W = প্রাপ্ত নম্বর।
  function splitMW(s) {
    const obtained = Number(s.obtained) || 0;
    const isNum = v => typeof v === 'number' && !isNaN(v);
    if (isNum(s.sem)) {
      return { m: isNum(s.eval) ? s.eval : null, w: s.sem };
    }
    return { m: null, w: obtained };
  }

  const fmt = v => (v === null || v === undefined || v === '') ? '' : String(Math.round(Number(v) * 100) / 100);

  // ---------- রেজাল্ট ট্যাবে এন্ট্রি কার্ড ----------
  const origResults = window.renderResultsScreen;
  window.renderResultsScreen = function (isTeacher) {
    const out = origResults.apply(this, arguments);
    try {
      if (isTeacher && typeof role !== 'undefined' && role === 'teacher') {
        const app = el('app');
        if (app && !el('csEntryCard')) {
          app.insertAdjacentHTML('afterbegin',
            '<div class="card" id="csEntryCard" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
            '<div><b>📋 সম্মিলিত মার্কশিট</b><div class="muted" style="font-size:12px;">পুরো শ্রেণির সবার সব বিষয় একসাথে, প্রিন্টের জন্য</div></div>' +
            '<button class="small" onclick="csOpen()">খুলুন</button></div>');
        }
      }
    } catch (e) { /* ignore */ }
    return out;
  };

  // ---------- নির্বাচনের পাতা ----------
  window.csOpen = function () {
    if (typeof renderTeacherNav === 'function') renderTeacherNav('results');
    const classes = getClassList();
    const savedCls = localStorage.getItem('csClass') || '';
    const branch = (appSettings && appSettings.branch) || localStorage.getItem('csBranch') || '';
    setScreen(`
      <div class="card">
        <h2>সম্মিলিত মার্কশিট</h2>
        <label>শ্রেণি</label>
        <select id="csClass">${classes.map(c => `<option value="${esc(c)}"${c === savedCls ? ' selected' : ''}>${esc(c)}</option>`).join('') || '<option value="">কোনো শ্রেণি নেই</option>'}</select>
        <label>পরীক্ষা</label>
        <select id="csExam"><option value="">লোড হচ্ছে...</option></select>
        <label>শাখা (ঐচ্ছিক, যেমন: দাখিল)</label>
        <input id="csBranch" value="${esc(branch)}" placeholder="শাখার নাম">
        <label>মাদ্রাসার ঠিকানা (নামের নিচে ছাপা হবে)</label>
        <input id="csAddr" value="${esc(getAddress())}" placeholder="গ্রাম, ডাকঘর, উপজেলা, জেলা">
        <p id="csErr" class="muted" style="color:#dc2626;"></p>
        <button id="csGo" onclick="csBuild()">সম্মিলিত মার্কশিট তৈরি করুন</button>
        <button class="secondary" onclick="renderResultsScreen(true)" style="margin-top:8px;">ফিরে যান</button>
        <button class="small secondary" onclick="csReloadExams()" style="margin-top:8px;">🔄 পরীক্ষার তালিকা নতুন করে লোড করুন</button>
      </div>`);
    fillExams();
  };

  window.csReloadExams = function () { examCache = null; fillExams(); };

  function fillExams() {
    const sel = el('csExam');
    if (!sel) return;
    const paint = list => {
      const s = el('csExam');
      if (!s) return;
      if (!list.length) { s.innerHTML = '<option value="">কোনো পরীক্ষা পাওয়া যায়নি</option>'; return; }
      const saved = localStorage.getItem('csExam') || '';
      s.innerHTML = list.map(x => {
        const v = x.examName + '||' + x.year;
        return `<option value="${esc(v)}"${v === saved ? ' selected' : ''}>${esc(x.examName)}${x.year ? ' (' + esc(x.year) + ')' : ''}</option>`;
      }).join('');
    };
    if (examCache) { paint(examCache); return; }
    // সাম্প্রতিক মার্কশিট থেকে পরীক্ষার নাম বের করা (রিডের খরচ কমাতে সর্বোচ্চ ১৫০টি)
    db.collection('results').where('madrasaId', '==', madrasaId).orderBy('date', 'desc').limit(150).get()
      .then(snap => {
        const seen = {}, list = [];
        snap.docs.forEach(d => {
          const r = d.data();
          if (!r.examName) return;
          const k = r.examName + '||' + (r.academicYear || '');
          if (seen[k]) return;
          seen[k] = true;
          list.push({ examName: r.examName, year: r.academicYear || '' });
        });
        examCache = list;
        paint(list);
      })
      .catch(e => {
        const s = el('csExam');
        if (s) s.innerHTML = '<option value="">লোড ব্যর্থ</option>';
        if (typeof showDiagBanner === 'function') showDiagBanner('সম্মিলিত মার্কশিট: পরীক্ষার তালিকা লোড ব্যর্থ: ' + e.message);
      });
  }

  // ---------- তৈরি ----------
  window.csBuild = function () {
    const err = el('csErr');
    if (err) err.textContent = '';
    const cls = el('csClass') ? el('csClass').value : '';
    const ev = el('csExam') ? el('csExam').value : '';
    const branch = el('csBranch') ? el('csBranch').value.trim() : '';
    if (!cls) { if (err) err.textContent = 'শ্রেণি বাছাই করুন'; return; }
    if (!ev) { if (err) err.textContent = 'পরীক্ষা বাছাই করুন'; return; }
    const cut = ev.lastIndexOf('||');
    const examName = ev.slice(0, cut), year = ev.slice(cut + 2);
    localStorage.setItem('csClass', cls);
    localStorage.setItem('csExam', ev);
    localStorage.setItem('csBranch', branch);
    if (el('csAddr')) localStorage.setItem(addrKey(), el('csAddr').value.trim());

    const btn = el('csGo');
    if (btn) { btn.disabled = true; btn.textContent = 'লোড হচ্ছে...'; }
    db.collection('results').where('madrasaId', '==', madrasaId).where('examName', '==', examName).get()
      .then(snap => {
        const byStu = {};
        snap.docs.forEach(d => {
          const r = d.data();
          if ((r.academicYear || '') !== year) return;
          if (Array.isArray(r.subjects) && r.subjects.length) byStu[r.studentId] = r;
        });
        show(cls, examName, year, branch, byStu);
      })
      .catch(e => {
        if (btn) { btn.disabled = false; btn.textContent = 'সম্মিলিত মার্কশিট তৈরি করুন'; }
        if (err) err.textContent = 'লোড ব্যর্থ: ' + e.message;
        if (typeof showDiagBanner === 'function') showDiagBanner('সম্মিলিত মার্কশিট লোড ব্যর্থ: ' + e.message);
      });
  };

  // ---------- হিসাব ----------
  function compute(cls, byStu) {
    const students = studentsByClass(cls);
    const subjects = [], idx = {};
    students.forEach(st => {
      const r = byStu[st.id];
      if (!r) return;
      r.subjects.forEach(s => {
        if (!(s.name in idx)) { idx[s.name] = subjects.length; subjects.push({ name: s.name, full: s.full }); }
      });
    });
    const rows = students.map(st => {
      const r = byStu[st.id];
      const row = { st, r, cells: {} };
      if (r) {
        r.subjects.forEach(s => {
          const mw = splitMW(s);
          const pct = s.full > 0 ? (s.obtained / s.full) * 100 : 0;
          row.cells[s.name] = { m: mw.m, w: mw.w, t: s.obtained, g: gradeFromPercent(pct).grade };
        });
        const t = computeMarksheetTotals(r.subjects);
        row.total = t.totalObtained; row.gpa = Number(t.gpa); row.grade = t.grade; row.failed = t.grade === 'F';
      }
      return row;
    });
    // যে বিষয়ে কারও মূল্যায়ন (M) নম্বর নেই, সেই বিষয়ের M কলাম ফাঁকা থাকবে (০ দেখাবে না)
    subjects.forEach(sub => {
      const any = rows.some(x => x.cells[sub.name] && Number(x.cells[sub.name].m) > 0);
      if (!any) rows.forEach(x => { if (x.cells[sub.name]) x.cells[sub.name].m = null; });
    });
    // অবস্থান: জিপিএ → মোট নম্বর → রোল (অ্যাপের মেধাক্রমের নিয়ম), ফেল করলে অবস্থান নেই
    const pass = rows.filter(x => x.r && !x.failed).sort((a, b) =>
      (b.gpa - a.gpa) || (b.total - a.total) || meritRollCompare(a.st.roll, b.st.roll));
    pass.forEach((x, i) => { x.rank = i + 1; });
    return { rows, subjects };
  }

  // ---------- HTML ----------
  const GT = '<table class="gt"><tr><th>Class Interval</th><th>Grade Point</th><th>Letter Grade</th></tr>' +
    [['80-100', '5.00', 'A+'], ['70-79', '4.00', 'A'], ['60-69', '3.50', 'A-'], ['50-59', '3.00', 'B'], ['40-49', '2.00', 'C'], ['33-39', '1.00', 'D'], ['00-32', '0.00', 'F']]
      .map(x => `<tr><td>${x[0]}</td><td>${x[1]}</td><td>${x[2]}</td></tr>`).join('') + '</table>';

  function headHtml(ctx) {
    const logo = safeDataUrl(appSettings && appSettings.logoDataUrl);
    const name = (appSettings && appSettings.madrasaName) || 'শিক্ষা প্রতিষ্ঠান';
    const addr = [getAddress(), (appSettings && appSettings.phone) || ''].filter(Boolean).join(' । ');
    const title = ctx.examName + (ctx.year ? '- ' + toBanglaNumeral(ctx.year) + ' খ্রি.' : '');
    return `<div class="hd">${logo ? `<img src="${esc(logo)}" alt="">` : ''}
      <div class="bs">বিসমিল্লাহির রাহমানির রাহীম</div>
      <h1>${esc(name)}</h1>${addr ? `<p>${esc(addr)}</p>` : ''}
      <span class="pill">মার্কশিট</span>${GT}</div>
      <div class="meta"><span>শ্রেণি : ${esc(ctx.cls)}</span><span>${ctx.branch ? 'শাখা : ' + esc(ctx.branch) : ''}</span><span>${esc(title)}</span></div>`;
  }

  function tableHtml(rows, subs, names, totals) {
    const rh = 8.2; // প্রতি পাতায় সর্বোচ্চ ১৫ জন, তাই সারি একটু উঁচু
    let h = `<table class="t" style="--rh:${rh}mm"><colgroup><col style="width:9mm">${names ? '<col style="width:42mm">' : ''}` +
      subs.map(() => '<col><col><col><col>').join('') +
      (totals ? '<col style="width:11mm"><col style="width:10mm"><col style="width:9mm"><col style="width:11mm">' : '') +
      `</colgroup><thead><tr><th rowspan="2">রোল<br>নং</th>${names ? '<th rowspan="2" style="font-size:11px">শিক্ষার্থীর নাম</th>' : ''}`;
    subs.forEach(s => { h += `<th class="sb" colspan="4">${esc(s.name)}<br><small>${esc(toBanglaNumeral(s.full))}</small></th>`; });
    if (totals) h += '<th rowspan="2">সর্ব-<br>মোট</th><th rowspan="2">জিপিএ</th><th rowspan="2">গ্রেড</th><th rowspan="2">অবস্থান</th>';
    h += '</tr><tr>' + subs.map(() => '<th class="l">M</th><th class="l">W</th><th class="l">T</th><th class="l">G</th>').join('') + '</tr></thead><tbody>';
    rows.forEach(x => {
      const roll = x.st.roll !== undefined && x.st.roll !== null && String(x.st.roll).trim() !== '' ? toBanglaNumeral(String(x.st.roll).trim()) : '-';
      h += `<tr><td class="rl">${esc(roll)}</td>${names ? `<td class="nm">${esc(x.st.name)}</td>` : ''}`;
      subs.forEach(s => {
        const c = x.cells[s.name];
        h += c
          ? `<td class="bd">${esc(fmt(c.m))}</td><td>${esc(fmt(c.w))}</td><td class="tt">${esc(fmt(c.t))}</td><td class="gg${c.g === 'F' ? ' F' : ''}">${esc(c.g)}</td>`
          : '<td class="bd"></td><td></td><td></td><td></td>';
      });
      if (totals) {
        h += x.r
          ? `<td class="tt bd">${esc(fmt(x.total))}</td><td class="tt">${esc(x.gpa.toFixed(2))}</td><td class="gg${x.failed ? ' F' : ''}">${esc(x.grade)}</td><td class="tt">${x.rank ? esc(banglaOrdinal(x.rank)) : '-'}</td>`
          : '<td class="bd"></td><td></td><td></td><td></td>';
      }
      h += '</tr>';
    });
    return h + '</tbody></table>';
  }

  const CSS = `
  @page{size:A4 landscape;margin:0}
  #csPrint{color:#1d2b26;font-family:inherit}
  #csPrint .csZoom{transform-origin:top left}
  #csPrint .pg{position:relative;width:297mm;height:202mm;margin:0 0 12px;background:#fff;padding:6mm 8mm;border:2px solid #0b5d3b;outline:1px solid #b8902f;outline-offset:-6px;overflow:hidden;box-sizing:border-box}
  #csPrint .hd{position:relative;text-align:center;height:31mm}
  #csPrint .hd img{position:absolute;left:34mm;top:4mm;width:19mm;height:19mm;object-fit:contain}
  #csPrint .bs{font-size:9px;color:#6b7a73}
  #csPrint .hd h1{font-size:31px;color:#0b5d3b;line-height:1.15;margin:0;font-weight:800}
  #csPrint .hd p{font-size:14px;font-weight:600;line-height:1.3;margin:0}
  #csPrint .pill{display:inline-block;margin-top:3px;padding:3px 46px;border:3px solid #0b5d3b;border-radius:50%;font-weight:800;font-size:28px;line-height:1.3;color:#0b5d3b}
  #csPrint table.gt{position:absolute;right:0;top:0;border-collapse:collapse;font-size:7px;width:auto;margin:0}
  #csPrint table.gt td,#csPrint table.gt th{border:1px solid #b9c9c1;padding:0 4px;text-align:center;background:#fff;font-weight:500;color:#1d2b26;height:auto;font-size:7px}
  #csPrint table.gt th{background:#0b5d3b;color:#fff}
  #csPrint .meta{display:flex;justify-content:space-between;font-weight:700;font-size:14px;margin:0 0 3px}
  #csPrint table.t{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9.5px;margin:0}
  #csPrint table.t th,#csPrint table.t td{border:1px solid #6c8278;text-align:center;padding:0;height:var(--rh,8.5mm);overflow:hidden;background:#fff;color:#1d2b26;font-size:9.5px;line-height:1.1}
  #csPrint table.t th{background:#e6f1ec;color:#0b5d3b;font-weight:700;padding:1px;height:auto}
  #csPrint table.t th.sb{height:17mm;padding:1mm 2px;vertical-align:middle;background:linear-gradient(180deg,#12784d,#08462c);color:#fff;font-size:12.5px;font-weight:800;line-height:1.3;overflow-wrap:anywhere;border-left:2px solid #fff;border-right:2px solid #fff;border-bottom:3px solid #d4a93c}
  #csPrint table.t th.sb small{display:inline-block;margin-top:2px;padding:0 6px;border-radius:8px;background:#fff;color:#0b5d3b;font-size:9px;font-weight:700}
  #csPrint table.t th.l{position:static!important;height:6.5mm;line-height:6mm;vertical-align:middle;background:#f4f8f6;font-size:10px}
  #csPrint table.t td.nm{text-align:left;padding-left:4px;font-weight:600;font-size:10px;white-space:nowrap}
  #csPrint table.t td.rl{font-weight:700;background:#f4f8f6}
  #csPrint table.t tbody tr:nth-child(even) td{background:#f7faf8}
  #csPrint table.t td.tt{font-weight:700;color:#0b5d3b}
  #csPrint table.t td.gg{font-weight:700;font-size:9px}
  #csPrint table.t td.bd{border-left:2px solid #0b5d3b}
  #csPrint .F{color:#c0261c!important}
  #csPrint .sg{position:absolute;right:10mm;bottom:3mm;font-size:9.5px;border-top:1px solid #1d2b26;padding-top:2px}
  @media print{
    html,body{background:#fff!important;margin:0!important;padding:0!important}
    #bottomNav,#topBar,header,.no-print,#csBar{display:none!important}
    #csPrint .csZoom{zoom:1!important;transform:none!important;width:auto!important;height:auto!important}
    #csPrint .pg{zoom:.84;margin:0 auto;page-break-after:always;break-after:page;page-break-inside:avoid;break-inside:avoid}
    #csPrint .pg:last-child{page-break-after:auto;break-after:auto}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  }`;

  function chunk(arr, first, rest) {
    const out = []; let i = 0, n = first;
    while (i < arr.length) { out.push(arr.slice(i, i + n)); i += n; n = rest; }
    return out.length ? out : [[]];
  }

  function show(cls, examName, year, branch, byStu) {
    const data = compute(cls, byStu);
    const ctx = { cls, examName, year, branch };
    if (!data.rows.length) { alert('এই শ্রেণিতে কোনো শিক্ষার্থী নেই'); return; }
    if (!data.subjects.length) { alert('এই শ্রেণির জন্য এই পরীক্ষার কোনো মার্কশিট পাওয়া যায়নি'); csOpen(); return; }

    // বিষয় ভাগ: ১ম পাতায় নামসহ ৯টি, পরের পাতায় ১০টি করে; ≤৯টি হলে সর্বমোটসহ এক পাতাতেই
    const subChunks = data.subjects.length <= 9 ? [data.subjects] : chunk(data.subjects, 9, 10);
    // শিক্ষার্থী ভাগ: প্রতি পাতায় সর্বোচ্চ ১৫ জন
    const rowChunks = chunk(data.rows, 15, 15);

    let pages = '';
    rowChunks.forEach(rc => {
      subChunks.forEach((sc, i) => {
        const last = i === subChunks.length - 1;
        pages += `<div class="pg">${headHtml(ctx)}${tableHtml(rc, sc, i === 0, last)}<div class="sg">শ্রেণি শিক্ষকের স্বাক্ষর ও তারিখ</div></div>`;
      });
    });

    const missing = data.rows.filter(x => !x.r).length;
    setScreen(`<style id="csStyle">${CSS}</style>
      <div id="csBar" class="card no-print">
        <h2 style="margin-bottom:4px;">সম্মিলিত মার্কশিট প্রস্তুত</h2>
        <p class="muted" style="margin:0 0 8px;">${esc(cls)} • ${esc(examName)} • ${toBanglaNumeral(data.rows.length)} জন শিক্ষার্থী • ${toBanglaNumeral(data.subjects.length)}টি বিষয়${missing ? ' • <span style="color:#b45309;">' + toBanglaNumeral(missing) + ' জনের মার্কশিট নেই (ফাঁকা)</span>' : ''}</p>
        <button onclick="window.print()">🖨️ প্রিন্ট করুন</button>
        <button class="secondary" onclick="csOpen()" style="margin-top:8px;">ফিরে যান</button>
        <p class="muted" style="font-size:12px;margin:8px 0 0;">প্রিন্ট ডায়ালগে কাগজ A4 ও "Landscape" থাকবে। PDF করতে "Save as PDF" বাছুন।</p>
      </div>
      <div id="csPrint"><div class="csZoom" id="csZoom">${pages}</div></div>`);

    // ছোট স্ক্রিনে পাতা পর্দায় আঁটানো (প্রিন্টে প্রভাব নেই)
    const z = el('csZoom');
    if (z) {
      const avail = Math.max(280, (el('csPrint').parentElement || document.body).clientWidth - 8);
      const px = 297 * 3.7795;
      if (avail < px) {
        const s = avail / px;
        z.style.zoom = s;
      }
    }
  }
})();
