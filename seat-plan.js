/* ShikkhaOS — পরীক্ষা হলের আসন বিন্যাস (একাধিক শ্রেণি মিশিয়ে একই রুমে)
 *
 * index.html-এ admit-card.js এর নিচে, class-order.js এর আগে লোড হবে:
 *   <script defer src="admit-card.js"></script>
 *   <script defer src="seat-plan.js"></script>
 *
 * app.js ও অন্য কোনো ফাইল বদলাতে হয় না। নতুন Firestore rule-ও লাগে না
 * (সেটিংস এই ডিভাইসের localStorage-এ থাকে, আর বিন্যাস প্রতিবার শিক্ষার্থী তালিকা থেকে নিজে হিসাব হয়)।
 *
 * কাজ:
 *   ১) কক্ষ সেটআপ: কক্ষের নাম, বেঞ্চের সংখ্যা, প্রতি বেঞ্চে কতজন, এক সারিতে কয়টি বেঞ্চ
 *   ২) শ্রেণি বাছাই (একাধিক)
 *   ৩) স্বয়ংক্রিয় বিন্যাস: পাশের জন ও সামনের জন যেন একই শ্রেণির না হয় (রোল অনুযায়ী ক্রম)
 *   ৪) প্রিন্ট/PDF: প্রতি কক্ষের জন্য আলাদা পাতা + শেষে "নাম অনুযায়ী তালিকা"
 *   + নাম বা রোল লিখে খুঁজলে কোন কক্ষের কত নম্বর আসন তা দেখায়
 */
(function () {
  'use strict';

  if (typeof teacherTab !== 'function' || typeof db === 'undefined' || typeof setScreen !== 'function') {
    console.error('[seat-plan] app.js ও অন্য ফাইলের পরে seat-plan.js লোড করুন।');
    return;
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bn = n => String(n).replace(/\d/g, c => '০১২৩৪৫৬৭৮৯'[c]);
  const en = s => String(s).replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
  const el = id => document.getElementById(id);
  const num = (v, d, lo, hi) => { const n = parseInt(en(String(v == null ? '' : v)), 10); return isNaN(n) ? d : Math.min(hi, Math.max(lo, n)); };
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };

  const KEY = 'sp_cfg1';
  const COLORS = ['#dbeafe', '#dcfce7', '#fef3c7', '#fce7f3', '#e0e7ff', '#ffedd5', '#ccfbf1', '#f3e8ff'];
  let cfg = null;
  let P = null;          // সর্বশেষ হিসাব করা বিন্যাস
  let typeTimer = null;

  function defCfg() {
    return { exam: '', year: bn(new Date().getFullYear()), mix: true, classes: [], rooms: [{ name: 'কক্ষ ১', benches: 20, per: 2, cols: 4 }] };
  }
  function loadCfg() {
    let saved = null;
    try { saved = JSON.parse(ls.get(KEY, 'null')); } catch (e) { saved = null; }
    cfg = Object.assign(defCfg(), saved || {});
    if (!Array.isArray(cfg.classes)) cfg.classes = [];
    if (!Array.isArray(cfg.rooms) || !cfg.rooms.length) cfg.rooms = defCfg().rooms;
  }
  const saveCfg = () => ls.set(KEY, JSON.stringify(cfg));

  function madrasaBrand() {
    let name = '', logo = '';
    try {
      if (typeof appSettings === 'object' && appSettings) {
        name = appSettings.madrasaName || '';
        logo = appSettings.logo || appSettings.logoUrl || appSettings.logoDataUrl || appSettings.madrasaLogo || '';
      }
    } catch (e) { /* ignore */ }
    try {
      const h = document.querySelector('header');
      if (h && !logo) { const im = h.querySelector('img'); if (im) logo = im.getAttribute('src') || ''; }
    } catch (e) { /* ignore */ }
    if (!/^(data:image\/|https?:\/\/|[\w.\-\/]+$)/i.test(String(logo))) logo = '';
    return { name: String(name || '').slice(0, 80), logo: String(logo || '') };
  }

  // ================= ডিজাইন =================
  const old = el('spStyle');
  if (old) old.remove();
  const st = document.createElement('style');
  st.id = 'spStyle';
  st.textContent = `
.sp-ui details{margin:12px 0 4px;background:#f6f9f9;border-radius:14px;padding:10px 12px}
.sp-ui summary{font-weight:700;cursor:pointer}
.sp-hint{font-size:12.5px;color:#64748b;margin:6px 2px 0;line-height:1.55}
.sp-chk{display:flex;align-items:center;gap:10px;margin:6px 0 0;padding:8px 10px;border-radius:12px;background:#fff;font-weight:600;font-size:14px}
.sp-chk input{width:18px;height:18px;margin:0;flex:none}
.sp-chk small{margin-left:auto;color:#64748b;font-weight:500}
.sp-dot{width:12px;height:12px;border-radius:4px;flex:none;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
.sp-roomcfg{background:#f8fbfa;border:1px solid #dbe7e4;border-radius:14px;padding:10px;margin-top:10px}
.sp-grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sp-sum{margin:12px 2px 6px;font-weight:700;color:#0a3a35;line-height:1.6}
.sp-warn{margin:8px 0;padding:10px 12px;border-radius:12px;background:#fee2e2;color:#991b1b;font-size:13.5px;line-height:1.6}
.sp-find{margin-top:8px}
.sp-find p{margin:6px 0;padding:8px 10px;border-radius:10px;background:#e7f5f2;font-size:14px}

.sp-room{background:#fff;border:1px solid #dbe7e4;border-radius:18px;padding:14px;margin-top:14px;box-shadow:0 2px 12px rgba(15,118,110,.08);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sp-hd{text-align:center}
.sp-logo{width:46px;height:46px;border-radius:50%;object-fit:contain;display:block;margin:0 auto 4px}
.sp-mn{font-size:17px;font-weight:800;color:#0b5e57}
.sp-tt{font-size:15px;font-weight:800;color:#0f766e;margin-top:2px}
.sp-pill{display:inline-block;margin-top:4px;padding:2px 14px;border:1.5px solid #0f766e;border-radius:99px;font-size:12.5px;font-weight:700;color:#0b5e57}
.sp-rn{margin:10px 0 4px;text-align:center;font-size:24px;font-weight:800;color:#0a3a35}
.sp-cl{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:6px 0 10px}
.sp-cl span{padding:3px 10px;border-radius:99px;font-size:12px;font-weight:700;color:#12233f;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
.sp-bb{text-align:center;margin:0 auto 8px;max-width:60%;padding:4px 0;border-radius:8px;background:#334155;color:#fff;font-size:12px;font-weight:700;letter-spacing:.5px}
.sp-scroll{overflow-x:auto}
.sp-bg{display:grid;gap:8px}
.sp-bench{display:flex;gap:3px;padding:4px;border:1.5px solid #94a3b8;border-radius:10px;background:#f8fafc}
.sp-seat{flex:1;min-width:0;border-radius:7px;padding:3px 4px 4px;text-align:center;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);display:flex;flex-direction:column;gap:1px}
.sp-seat i{font-style:normal;font-size:10px;font-weight:800;color:#475569}
.sp-seat b{font-size:11.5px;line-height:1.3;font-weight:800;color:#12233f;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sp-seat small{font-size:10px;color:#334155;line-height:1.3}
.sp-seat.empty{background:#fff;box-shadow:inset 0 0 0 1px #e2e8f0}
.sp-seat.empty b{color:#cbd5e1}
.sp-foot{margin-top:10px;text-align:center;font-size:11.5px;color:#64748b}
.sp-idx table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
.sp-idx th{background:#0f766e;color:#fff;padding:6px;text-align:center}
.sp-idx td{padding:5px 6px;border-bottom:1px solid #dbe7e4;text-align:center}
.sp-idx tr:nth-child(even) td{background:#f4faf8}

#spPrintRoot{display:none}
@media print{
  body.sp-pm > :not(#spPrintRoot){display:none !important}
  body.sp-pm{background:#fff !important;background-image:none !important;padding:0 !important;margin:0 !important}
  body.sp-pm #spPrintRoot{display:block !important;margin:0;padding:0;background:#fff}
  body.sp-pm .sp-noprint{display:none !important}
  body.sp-pm .sp-room{margin:0;border:none;border-radius:0;box-shadow:none;padding:0;break-after:page;page-break-after:always}
  body.sp-pm .sp-room:last-child{break-after:auto;page-break-after:auto}
  body.sp-pm .sp-scroll{overflow:visible}
  body.sp-pm .sp-idx thead{display:table-header-group}
  body.sp-pm .sp-idx tr{break-inside:avoid;page-break-inside:avoid}
}`;
  document.head.appendChild(st);

  if (typeof teacherMoreTabs !== 'undefined' && !teacherMoreTabs.some(t => t.key === 'seatplan')) {
    const i = teacherMoreTabs.findIndex(t => t.key === 'admitcard');
    teacherMoreTabs.splice(i > -1 ? i + 1 : 0, 0, { key: 'seatplan', label: 'আসন বিন্যাস', icon: '\u{1FA91}' });
  }

  // ================= হিসাব =================
  function rollCmp(a, b) {
    const ra = a.roll == null ? '' : String(a.roll), rb = b.roll == null ? '' : String(b.roll);
    const na = Number(en(ra)), nb = Number(en(rb));
    if (ra !== '' && rb !== '' && !isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
    return ra.localeCompare(rb, 'bn') || String(a.name).localeCompare(String(b.name), 'bn');
  }

  function plan() {
    const all = typeof studentsCache !== 'undefined' ? studentsCache : [];
    const queues = cfg.classes.map(c => ({ c, list: all.filter(s => (s.className || '') === c).sort(rollCmp), p: 0 }));
    const totalStudents = queues.reduce((n, q) => n + q.list.length, 0);
    const rooms = cfg.rooms.map(r => {
      const per = num(r.per, 2, 1, 4), benches = num(r.benches, 0, 0, 300), cols = num(r.cols, 4, 1, 8);
      const grid = [];
      for (let b = 0; b < benches; b++) grid.push(new Array(per).fill(null));
      return { name: String(r.name || '').trim() || 'কক্ষ', per, cols, benches, grid };
    });
    const totalSeats = rooms.reduce((n, r) => n + r.benches * r.per, 0);
    const left = q => q.list.length - q.p;
    const clsOf = s => (s ? (s.className || '') : null);

    rooms.forEach(room => {
      for (let b = 0; b < room.benches; b++) {
        for (let k = 0; k < room.per; k++) {
          let cand = queues.filter(q => left(q) > 0);
          if (!cand.length) return;
          if (cfg.mix) {
            const lf = k > 0 ? room.grid[b][k - 1] : (b % room.cols > 0 ? room.grid[b - 1][room.per - 1] : null);
            const fr = b - room.cols >= 0 ? room.grid[b - room.cols][k] : null;
            const ok = cand.filter(q => q.c !== clsOf(lf) && q.c !== clsOf(fr));
            if (ok.length) cand = ok;
            cand.sort((a, c) => left(c) - left(a));
          }
          const q = cand[0];
          room.grid[b][k] = q.list[q.p++];
        }
      }
    });
    const unseated = [];
    queues.forEach(q => { for (let i = q.p; i < q.list.length; i++) unseated.push(q.list[i]); });
    const where = {};
    rooms.forEach(room => room.grid.forEach((bench, b) => bench.forEach((s, k) => {
      if (s) where[s.id] = { room: room.name, seat: b * room.per + k + 1 };
    })));
    return { rooms, unseated, totalStudents, totalSeats, where, queues };
  }

  // ================= দৃশ্য =================
  const colorOf = c => COLORS[Math.max(0, cfg.classes.indexOf(c)) % COLORS.length];
  const clsLabel = c => { const t = String(c || '').trim(); return t && !/শ্রেণি/.test(t) ? t + ' শ্রেণি' : t; };

  function headHtml(b) {
    const exam = [String(cfg.exam || '').trim(), String(cfg.year || '').trim()].filter(Boolean).join(' ');
    return `<div class="sp-hd">${b.logo ? `<img class="sp-logo" src="${esc(b.logo)}" alt="">` : ''}`
      + (b.name ? `<div class="sp-mn">${esc(b.name)}</div>` : '')
      + `<div class="sp-tt">পরীক্ষার আসন বিন্যাস</div>${exam ? `<div class="sp-pill">${esc(exam)}</div>` : ''}</div>`;
  }

  function roomHtml(room, b) {
    const stat = {};
    room.grid.forEach(bench => bench.forEach(s => {
      if (!s) return;
      const c = s.className || '';
      const r = Number(en(String(s.roll == null ? '' : s.roll)));
      const o = stat[c] || (stat[c] = { n: 0, lo: Infinity, hi: -Infinity });
      o.n++;
      if (!isNaN(r)) { o.lo = Math.min(o.lo, r); o.hi = Math.max(o.hi, r); }
    }));
    const chips = Object.keys(stat).map(c => {
      const o = stat[c];
      const rng = isFinite(o.lo) ? ' (রোল ' + bn(o.lo) + (o.hi !== o.lo ? '–' + bn(o.hi) : '') + ')' : '';
      return `<span style="background:${colorOf(c)}">${esc(clsLabel(c))}: ${bn(o.n)} জন${esc(rng)}</span>`;
    }).join('');
    const total = Object.keys(stat).reduce((n, c) => n + stat[c].n, 0);
    const benches = room.grid.map((bench, bi) => {
      const seats = bench.map((s, k) => {
        const no = bi * room.per + k + 1;
        if (!s) return `<div class="sp-seat empty"><i>${bn(no)}</i><b>—</b></div>`;
        return `<div class="sp-seat" style="background:${colorOf(s.className || '')}"><i>${bn(no)}</i><b>${esc(s.name)}</b><small>${esc(s.className || '')}${s.roll ? ' · রোল ' + esc(bn(s.roll)) : ''}</small></div>`;
      }).join('');
      return `<div class="sp-bench">${seats}</div>`;
    }).join('');
    const minW = Math.min(room.cols, room.benches || 1) * room.per * 74;
    return `<div class="sp-room">${headHtml(b)}
      <div class="sp-rn">${esc(room.name)}</div>
      <div class="sp-cl">${chips || '<span>কেউ নেই</span>'}</div>
      <div class="sp-bb">সামনে (বোর্ড)</div>
      <div class="sp-scroll"><div class="sp-bg" style="grid-template-columns:repeat(${room.cols},1fr);min-width:${minW}px">${benches}</div></div>
      <div class="sp-foot">এই কক্ষে মোট ${bn(total)} জন পরীক্ষার্থী</div></div>`;
  }

  function indexHtml(b) {
    const list = [];
    P.queues.forEach(q => q.list.forEach(s => list.push(s)));
    const rows = list.map(s => {
      const w = P.where[s.id];
      return `<tr><td>${esc(s.className || '')}</td><td>${s.roll ? esc(bn(s.roll)) : ''}</td><td style="text-align:left">${esc(s.name)}</td><td>${w ? esc(w.room) : '<b style="color:#b91c1c">আসন নেই</b>'}</td><td>${w ? bn(w.seat) : ''}</td></tr>`;
    }).join('');
    return `<div class="sp-room sp-idx">${headHtml(b)}<div class="sp-rn" style="font-size:18px">নাম অনুযায়ী তালিকা</div>
      <table><thead><tr><th>শ্রেণি</th><th>রোল</th><th>নাম</th><th>কক্ষ</th><th>আসন</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function paintResult() {
    const box = el('spResult');
    if (!box) return;
    P = plan();
    const sum = el('spSum'), btn = el('spPrintBtn'), warn = el('spWarn');
    const ready = P.totalStudents > 0 && P.totalSeats > 0;
    if (sum) {
      sum.textContent = !cfg.classes.length ? 'প্রথমে শ্রেণি বাছুন'
        : 'মোট পরীক্ষার্থী ' + bn(P.totalStudents) + ' জন, মোট আসন ' + bn(P.totalSeats) + 'টি';
    }
    if (warn) {
      warn.innerHTML = P.unseated.length
        ? `<div class="sp-warn">আসন কম পড়েছে! ${bn(P.unseated.length)} জনের আসন হয়নি। আরও বেঞ্চ বা কক্ষ যোগ করুন।</div>` : '';
    }
    if (btn) btn.disabled = !(ready && String(cfg.exam).trim());
    if (!ready) { box.innerHTML = ''; return; }
    const b = madrasaBrand();
    box.innerHTML = P.rooms.filter(r => r.benches > 0).map(r => roomHtml(r, b)).join('') + indexHtml(b);
  }

  function roomCfgHtml(r, i) {
    const f = (k, label, v, type) => `<div><label>${label}</label><input ${type === 'n' ? 'inputmode="numeric"' : ''} value="${esc(v)}" oninput="spRoom(${i},'${k}',this.value)"></div>`;
    return `<div class="sp-roomcfg">
      ${f('name', 'কক্ষের নাম', r.name)}
      <div class="sp-grid2">${f('benches', 'বেঞ্চের সংখ্যা', r.benches, 'n')}${f('per', 'প্রতি বেঞ্চে কতজন (১–৪)', r.per, 'n')}</div>
      ${f('cols', 'এক সারিতে কয়টি বেঞ্চ', r.cols, 'n')}
      ${cfg.rooms.length > 1 ? `<button class="small danger" style="margin-top:8px" onclick="spDelRoom(${i})">এই কক্ষ মুছুন</button>` : ''}
    </div>`;
  }

  function paintUi() {
    const ui = el('spUi');
    if (!ui) return;
    const classes = typeof getClassList === 'function' ? getClassList() : [];
    const all = typeof studentsCache !== 'undefined' ? studentsCache : [];
    cfg.classes = cfg.classes.filter(c => classes.indexOf(c) > -1);
    ui.innerHTML = `<h2>পরীক্ষার আসন বিন্যাস</h2>
      <label>পরীক্ষার নাম</label>
      <input value="${esc(cfg.exam)}" placeholder="যেমন: ৩য় সেমিস্টার পরীক্ষা" oninput="spCfg('exam',this.value)">
      <label>শিক্ষাবর্ষ</label>
      <input value="${esc(cfg.year)}" oninput="spCfg('year',this.value)">
      <label>কোন কোন শ্রেণি একসাথে বসবে</label>
      ${classes.map(c => `<label class="sp-chk"><input type="checkbox" ${cfg.classes.indexOf(c) > -1 ? 'checked' : ''} onchange="spTogClass(${classes.indexOf(c)})"><span class="sp-dot" style="background:${colorOf(c)}"></span><span>${esc(c)}</span><small>${bn(all.filter(s => (s.className || '') === c).length)} জন</small></label>`).join('') || '<p class="muted">কোনো শ্রেণি পাওয়া যায়নি</p>'}
      <label class="sp-chk" style="margin-top:10px"><input type="checkbox" ${cfg.mix ? 'checked' : ''} onchange="spCfg('mix',this.checked)"><span>শ্রেণি মিশিয়ে বসান (পাশে ও সামনে একই শ্রেণি নয়)</span></label>
      <h3 style="margin:14px 0 0">কক্ষ</h3>
      ${cfg.rooms.map(roomCfgHtml).join('')}
      <button class="secondary small" style="margin-top:10px" onclick="spAddRoom()">+ আরেকটি কক্ষ যোগ করুন</button>
      <p id="spSum" class="sp-sum"></p>
      <div id="spWarn"></div>
      <p class="sp-hint" style="margin:0 2px 10px">প্রিন্টের সময় কাগজ A4 লম্বালম্বি (Portrait) রাখবেন। প্রতি কক্ষের জন্য আলাদা পাতা হবে, শেষে নাম অনুযায়ী তালিকা।</p>
      <button id="spPrintBtn" onclick="spPrint()">প্রিন্ট / PDF করুন</button>
      <label style="margin-top:14px">কার আসন কোথায়? (নাম বা রোল লিখুন)</label>
      <input placeholder="খুঁজুন" oninput="spFind(this.value)">
      <div id="spFindOut" class="sp-find"></div>`;
  }

  function show() {
    loadCfg();
    setScreen('<div id="spWrap"><div class="card sp-ui sp-noprint" id="spUi">লোড হচ্ছে...</div><div id="spResult"></div></div>');
    let tries = 0;
    const go = () => {
      if (!el('spUi')) return;
      if ((typeof studentsCache === 'undefined' || !studentsCache.length) && tries++ < 20) { setTimeout(go, 400); return; }
      paintUi();
      paintResult();
    };
    go();
  }

  // ================= ক্রিয়া =================
  const later = () => { clearTimeout(typeTimer); typeTimer = setTimeout(paintResult, 300); };
  window.spCfg = (k, v) => { cfg[k] = (typeof v === 'boolean') ? v : String(v == null ? '' : v); saveCfg(); later(); };
  window.spRoom = (i, k, v) => { if (!cfg.rooms[i]) return; cfg.rooms[i][k] = v; saveCfg(); later(); };
  window.spAddRoom = () => {
    cfg.rooms.push({ name: 'কক্ষ ' + bn(cfg.rooms.length + 1), benches: 20, per: 2, cols: 4 });
    saveCfg(); paintUi(); paintResult();
  };
  window.spDelRoom = i => {
    if (cfg.rooms.length < 2 || !confirm('এই কক্ষ মুছতে চান?')) return;
    cfg.rooms.splice(i, 1); saveCfg(); paintUi(); paintResult();
  };
  window.spTogClass = i => {
    const classes = typeof getClassList === 'function' ? getClassList() : [];
    const c = classes[i];
    if (c === undefined) return;
    const at = cfg.classes.indexOf(c);
    if (at > -1) cfg.classes.splice(at, 1); else cfg.classes.push(c);
    saveCfg(); paintUi(); paintResult();
  };
  window.spFind = v => {
    const out = el('spFindOut');
    if (!out || !P) return;
    const q = String(v || '').trim().toLowerCase();
    if (!q) { out.innerHTML = ''; return; }
    const hits = [];
    P.queues.forEach(qq => qq.list.forEach(s => {
      const roll = String(s.roll == null ? '' : s.roll);
      if (String(s.name || '').toLowerCase().indexOf(q) > -1 || roll === q || bn(roll) === q) hits.push(s);
    }));
    out.innerHTML = hits.slice(0, 20).map(s => {
      const w = P.where[s.id];
      return `<p><b>${esc(s.name)}</b> (${esc(s.className || '')}${s.roll ? ', রোল ' + esc(bn(s.roll)) : ''}) → ${w ? esc(w.room) + ', আসন ' + bn(w.seat) : 'আসন নেই'}</p>`;
    }).join('') || '<p>কেউ পাওয়া যায়নি</p>';
  };

  window.spPrint = function () {
    const box = el('spResult');
    if (!box || !box.querySelector('.sp-room')) { alert('আগে শ্রেণি বাছুন ও কক্ষ ঠিক করুন।'); return; }
    if (!String(cfg.exam).trim()) { alert('প্রথমে পরীক্ষার নাম লিখুন।'); return; }
    if (P && P.unseated.length && !confirm(bn(P.unseated.length) + ' জনের আসন হয়নি। তবু প্রিন্ট করবেন?')) return;
    let root = el('spPrintRoot');
    if (root) root.remove();
    root = document.createElement('div');
    root.id = 'spPrintRoot';
    root.innerHTML = box.innerHTML;
    document.body.appendChild(root);
    document.body.classList.add('sp-pm');
    const pg = document.createElement('style');
    pg.textContent = '@page{size:A4 portrait;margin:8mm}';
    document.head.appendChild(pg);
    const done = () => {
      document.body.classList.remove('sp-pm');
      if (pg.parentNode) pg.parentNode.removeChild(pg);
      if (root.parentNode) root.parentNode.removeChild(root);
    };
    window.addEventListener('afterprint', done, { once: true });
    setTimeout(() => { try { window.print(); } catch (e) { done(); } }, 300);
  };

  const prevTab = window.teacherTab;
  window.teacherTab = function (tab) {
    if (tab === 'seatplan') {
      if (typeof window.stopTeacherDashboard === 'function') window.stopTeacherDashboard();
      if (typeof renderTeacherNav === 'function') renderTeacherNav('seatplan');
      show();
      return;
    }
    return prevTab.apply(this, arguments);
  };
})();
