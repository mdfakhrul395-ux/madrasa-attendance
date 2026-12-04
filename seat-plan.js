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
 *   ১) কক্ষ সেটআপ: নাম, বেঞ্চের সংখ্যা, প্রতি বেঞ্চে কতজন, এক সারিতে কয়টি বেঞ্চ,
 *      এবং কক্ষে কারা বসবে (সবাই / শুধু ছাত্রী / শুধু ছাত্র)
 *   ২) শ্রেণি বাছাই (একাধিক) + তালিকা থেকে যে কাউকে বাদ দেওয়া যায়
 *   ৩) স্বয়ংক্রিয় বিন্যাস: পাশের জন ও সামনের জন যেন একই শ্রেণির না হয় (রোল অনুযায়ী ক্রম)
 *   ৪) প্রিন্ট/PDF: (ক) আসন চার্ট (প্রতি কক্ষ আলাদা পাতা + নাম অনুযায়ী তালিকা)
 *                    (খ) টেবিল স্লিপ: প্রতিটি আসনের জন্য আলাদা কার্ড (৯৫×৫৫ মিমি, A4-তে ১০টি), কেটে টেবিলে বসানোর জন্য
 *   + নাম বা রোল লিখে খুঁজলে কোন কক্ষের কত নম্বর আসন তা দেখায়
 *
 * ছাত্রী/ছাত্র আলাদা করার নিয়ম: শ্রেণির নামে "বালিকা" বা "ছাত্রী" থাকলে সেটি ছাত্রী-শ্রেণি, বাকি সব ছাত্র-শ্রেণি।
 * এর বাইরে কাউকে আলাদা করতে চাইলে "শিক্ষার্থী বাছাই" থেকে তাকে বাদ দিন।
 */
(function () {
  'use strict';

  if (typeof teacherTab !== 'function' || typeof db === 'undefined' || typeof setScreen !== 'function') {
    console.error('[seat-plan] app.js ও অন্য ফাইলের পরে seat-plan.js লোড করুন।');
    return;
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const jsq = s => esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n\u2028\u2029]/g, ' '));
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
  const ACCENT = ['#2563eb', '#16a34a', '#d97706', '#db2777', '#4f46e5', '#ea580c', '#0d9488', '#9333ea'];
  const WHO = { all: 'সবাই', girl: 'শুধু ছাত্রী', boy: 'শুধু ছাত্র' };
  let cfg = null;
  let P = null;          // সর্বশেষ হিসাব করা বিন্যাস
  let typeTimer = null;
  let stuOpen = false;

  const genderOf = c => (/বালিকা|ছাত্রী|মেয়ে|girl/i.test(String(c || '')) ? 'girl' : 'boy');

  function defCfg() {
    return { exam: '', year: bn(new Date().getFullYear()), mix: true, classes: [], off: [], rooms: [{ name: 'কক্ষ ১', benches: 20, per: 2, cols: 4, who: 'all' }] };
  }
  function loadCfg() {
    let saved = null;
    try { saved = JSON.parse(ls.get(KEY, 'null')); } catch (e) { saved = null; }
    cfg = Object.assign(defCfg(), saved || {});
    if (!Array.isArray(cfg.classes)) cfg.classes = [];
    if (!Array.isArray(cfg.off)) cfg.off = [];
    if (!Array.isArray(cfg.rooms) || !cfg.rooms.length) cfg.rooms = defCfg().rooms;
    cfg.rooms.forEach(r => { if (!WHO[r.who]) r.who = 'all'; });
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
  const PAT = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 40 40'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='.14'%3E%3Crect x='8' y='8' width='24' height='24'/%3E%3Crect x='8' y='8' width='24' height='24' transform='rotate(45 20 20)'/%3E%3C/g%3E%3C/svg%3E\")";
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
.sp-stulist{max-height:360px;overflow:auto;margin-top:8px}
.sp-clshd{display:flex;align-items:center;gap:6px;margin-top:12px;font-weight:800;color:#0a3a35}
.sp-clshd span{flex:1}
.sp-clshd button{width:auto;margin:0}
.sp-btns{display:grid;gap:8px;margin-top:6px}
.sp-btns button{margin:0}

.sp-room{background:#fff;border:1px solid #dbe7e4;border-radius:18px;padding:14px;margin-top:14px;box-shadow:0 2px 12px rgba(15,118,110,.08);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sp-hd{text-align:center}
.sp-logo{width:46px;height:46px;border-radius:50%;object-fit:contain;display:block;margin:0 auto 4px}
.sp-mn{font-size:17px;font-weight:800;color:#0b5e57}
.sp-tt{font-size:15px;font-weight:800;color:#0f766e;margin-top:2px}
.sp-pill{display:inline-block;margin-top:4px;padding:2px 14px;border:1.5px solid #0f766e;border-radius:99px;font-size:12.5px;font-weight:700;color:#0b5e57}
.sp-rn{margin:10px 0 4px;text-align:center;font-size:24px;font-weight:800;color:#0a3a35}
.sp-who{display:inline-block;margin-left:8px;padding:1px 10px;border-radius:99px;background:#fce7f3;color:#9d174d;font-size:13px;vertical-align:middle}
.sp-who.boy{background:#dbeafe;color:#1e40af}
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

/* ---------- টেবিল স্লিপ ---------- */
.sp-slips{display:flex;flex-wrap:wrap;gap:12px;margin-top:10px}
.sp-cell{box-sizing:border-box}
.sp-slip{box-sizing:border-box;width:359px;height:208px;flex:none;zoom:var(--z,1);display:flex;flex-direction:column;overflow:hidden;border-radius:14px;border:2.5px solid var(--ac,#0f766e);background:linear-gradient(#fffdf6,#fffdf6);color:#12233f;line-height:1.3;-webkit-print-color-adjust:exact;print-color-adjust:exact;box-shadow:0 8px 20px -12px rgba(11,94,87,.6)}
.sp-sh{flex:none;height:46px;display:flex;align-items:center;gap:8px;padding:0 10px;color:#fff;background:${PAT},linear-gradient(100deg,#0b5e57,#0f766e 60%,#14917f)}
.sp-sh img{width:34px;height:34px;border-radius:50%;background:#fff;object-fit:contain;padding:2px;box-sizing:border-box;flex:none}
.sp-shn{flex:1;min-width:0;text-align:center}
.sp-shn .sp-fit{font-size:17px;font-weight:800}
.sp-shn small{display:block;font-size:11px;font-weight:600;color:#d3f1ea;line-height:1.2}
.sp-sb{flex:1;min-height:0;display:flex;align-items:center;gap:12px;padding:6px 12px}
.sp-sn{flex:none;width:78px;height:84px;border-radius:18px;background:var(--bg,#e8f4f1);box-shadow:inset 0 0 0 2.5px var(--ac,#0f766e);display:flex;flex-direction:column;align-items:center;justify-content:center}
.sp-sn small{font-size:12px;font-weight:800;color:#475569}
.sp-sn b{font-size:38px;line-height:1.05;font-weight:800;color:#0b5e57}
.sp-si{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sp-sname .sp-fit{font-size:23px;font-weight:800;color:#12233f}
.sp-sc{font-size:14.5px;font-weight:800;color:#0f766e;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-sc span{color:#64748b;font-weight:700}
.sp-sr{align-self:flex-start;margin-top:3px;padding:2px 12px;border-radius:99px;background:var(--bg,#e8f4f1);box-shadow:inset 0 0 0 1px var(--ac,#0f766e);font-size:13px;font-weight:800;color:#0b5e57}
.sp-sf{flex:none;height:24px;display:flex;align-items:center;justify-content:center;background:var(--bg,#e8f4f1);border-top:1.5px solid var(--ac,#0f766e);font-size:12px;font-weight:800;color:#0b5e57}
.sp-fit{display:block;width:100%;overflow:hidden;white-space:nowrap}
.sp-measure{position:absolute;left:-10000px;top:0;width:190mm}
.sp-measure .sp-slip{width:346px;height:200px;zoom:1 !important}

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
  body.sp-pm .sp-bg{min-width:0 !important;gap:3.5mm}
  body.sp-pm .sp-bench{padding:1.6mm;gap:1.2mm;border-radius:3mm;border-width:0.4mm}
  body.sp-pm .sp-seat{padding:2.2mm 0.8mm 2.4mm;gap:0.8mm;border-radius:2mm;justify-content:center}
  body.sp-pm .sp-seat i{font-size:7pt}
  body.sp-pm .sp-seat b{-webkit-line-clamp:3}
  body.sp-pm .sp-sz-sm .sp-seat b{font-size:8.5pt}
  body.sp-pm .sp-sz-sm .sp-seat small{font-size:6.8pt}
  body.sp-pm .sp-sz-mid .sp-seat b{font-size:10.5pt}
  body.sp-pm .sp-sz-mid .sp-seat small{font-size:8pt}
  body.sp-pm .sp-sz-big .sp-seat b{font-size:13pt}
  body.sp-pm .sp-sz-big .sp-seat small{font-size:9.5pt}
  body.sp-pm .sp-sz-big .sp-seat i{font-size:9pt}
  body.sp-pm .sp-room .sp-rn{font-size:26pt}
  body.sp-pm .sp-room .sp-cl span{font-size:10pt}
  body.sp-pm .sp-room .sp-bb{font-size:10pt;padding:1.5mm 0}
  body.sp-pm .sp-sheet{display:grid;grid-template-columns:repeat(2,95mm);justify-content:center;align-content:start;break-after:page;page-break-after:always}
  body.sp-pm .sp-sheet:last-child{break-after:auto;page-break-after:auto}
  body.sp-pm .sp-cell{width:95mm;height:55mm;padding:1.5mm;border:0.3mm dashed #94a3b8;break-inside:avoid;page-break-inside:avoid}
  body.sp-pm .sp-slip{width:100%;height:100%;zoom:1 !important;box-shadow:none}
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
  const allStudents = () => (typeof studentsCache !== 'undefined' ? studentsCache : []);

  function plan() {
    const all = allStudents();
    const off = new Set(cfg.off);
    const queues = cfg.classes.map(c => ({
      c, g: genderOf(c), p: 0,
      list: all.filter(s => (s.className || '') === c && !off.has(s.id)).sort(rollCmp)
    }));
    const totalStudents = queues.reduce((n, q) => n + q.list.length, 0);
    const rooms = cfg.rooms.map(r => {
      const per = num(r.per, 2, 1, 4), benches = num(r.benches, 0, 0, 300), cols = num(r.cols, 4, 1, 8);
      const grid = [];
      for (let b = 0; b < benches; b++) grid.push(new Array(per).fill(null));
      return { name: String(r.name || '').trim() || 'কক্ষ', per, cols, benches, who: r.who || 'all', grid };
    });
    const totalSeats = rooms.reduce((n, r) => n + r.benches * r.per, 0);
    const left = q => q.list.length - q.p;
    const clsOf = s => (s ? (s.className || '') : null);

    rooms.forEach(room => {
      for (let b = 0; b < room.benches; b++) {
        for (let k = 0; k < room.per; k++) {
          let cand = queues.filter(q => left(q) > 0 && (room.who === 'all' || q.g === room.who));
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
    const slips = [];
    rooms.forEach(room => room.grid.forEach((bench, b) => bench.forEach((s, k) => {
      if (s) { where[s.id] = { room: room.name, seat: b * room.per + k + 1 }; slips.push({ s, room: room.name, seat: b * room.per + k + 1 }); }
    })));
    rooms.forEach(room => { room.count = room.grid.reduce((n, bench) => n + bench.filter(Boolean).length, 0); });
    return { rooms, unseated, totalStudents, totalSeats, where, queues, slips };
  }

  // ================= দৃশ্য =================
  const ci = c => Math.max(0, cfg.classes.indexOf(c));
  const colorOf = c => COLORS[ci(c) % COLORS.length];
  const accOf = c => ACCENT[ci(c) % ACCENT.length];
  const clsLabel = c => { const t = String(c || '').trim(); return t && !/শ্রেণি/.test(t) ? t + ' শ্রেণি' : t; };
  const examText = () => [String(cfg.exam || '').trim(), String(cfg.year || '').trim()].filter(Boolean).join(' ');

  function headHtml(b) {
    const exam = examText();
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
    const total = room.count;
    const benches = room.grid.map((bench, bi) => {
      const seats = bench.map((s, k) => {
        const no = bi * room.per + k + 1;
        if (!s) return `<div class="sp-seat empty"><i>${bn(no)}</i><b>—</b></div>`;
        return `<div class="sp-seat" style="background:${colorOf(s.className || '')}"><i>${bn(no)}</i><b>${esc(s.name)}</b><small>${esc(s.className || '')}${s.roll ? ' · রোল ' + esc(bn(s.roll)) : ''}</small></div>`;
      }).join('');
      return `<div class="sp-bench">${seats}</div>`;
    }).join('');
    const minW = Math.min(room.cols, room.benches || 1) * room.per * 74;
    const whoTag = room.who !== 'all' ? `<span class="sp-who ${room.who}">${room.who === 'girl' ? 'ছাত্রী' : 'ছাত্র'}</span>` : '';
    const across = Math.min(room.cols, room.benches || 1) * room.per;
    const sz = across <= 6 ? 'big' : across <= 10 ? 'mid' : 'sm';
    return `<div class="sp-room sp-sz-${sz}" data-across="${across}">${headHtml(b)}
      <div class="sp-rn">${esc(room.name)}${whoTag}</div>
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

  // একটি টেবিল স্লিপ (প্রতিটি আসনের জন্য)
  function slipHtml(x, b) {
    const s = x.s, c = s.className || '';
    const exam = examText();
    return `<div class="sp-cell"><div class="sp-slip" style="--ac:${accOf(c)};--bg:${colorOf(c)}">
      <div class="sp-sh">${b.logo ? `<img src="${esc(b.logo)}" alt="">` : ''}<div class="sp-shn"><span class="sp-fit" data-fit="10" style="font-size:17px">${esc(b.name || 'পরীক্ষার আসন')}</span><span class="sp-fit" data-fit="8" style="font-size:12.5px;font-weight:700;color:#d3f1ea">${esc(exam || 'পরীক্ষার আসন')}</span></div></div>
      <div class="sp-sb">
        <div class="sp-sn"><small>আসন</small><b>${bn(x.seat)}</b></div>
        <div class="sp-si">
          <div class="sp-sname"><span class="sp-fit" data-fit="12" style="font-size:23px">${esc(s.name)}</span></div>
          <div class="sp-sc"><span>শ্রেণি:</span> ${esc(c)}</div>${s.roll ? `<div class="sp-sc"><span>রোল:</span> ${esc(bn(s.roll))}</div>` : ''}
          <div class="sp-sr">${esc(x.room)}</div>
        </div>
      </div>
      <div class="sp-sf">পরীক্ষার আসন</div>
    </div></div>`;
  }

  function slipPagesHtml(b) {
    let html = '';
    for (let i = 0; i < P.slips.length; i += 10) {
      html += '<div class="sp-sheet">' + P.slips.slice(i, i + 10).map(x => slipHtml(x, b)).join('') + '</div>';
    }
    return html;
  }

  function fitText(scope) {
    (scope || document).querySelectorAll('[data-fit]').forEach(e => {
      let fs = parseFloat(e.style.fontSize) || 14;
      const min = Number(e.getAttribute('data-fit')) || 9;
      let guard = 0;
      while (e.scrollWidth > e.clientWidth + 1 && fs > min && guard++ < 40) { fs -= 0.5; e.style.fontSize = fs + 'px'; }
    });
  }
  function fitZoom() {
    const prev = el('spSlipPrev');
    if (prev) prev.style.setProperty('--z', String(Math.min(1, (prev.clientWidth || 359) / 359)));
  }

  function paintResult() {
    const box = el('spResult');
    if (!box) return;
    P = plan();
    const sum = el('spSum'), warn = el('spWarn');
    const ready = P.totalStudents > 0 && P.totalSeats > 0;
    if (sum) {
      sum.textContent = !cfg.classes.length ? 'প্রথমে শ্রেণি বাছুন'
        : 'মোট পরীক্ষার্থী ' + bn(P.totalStudents) + ' জন, মোট আসন ' + bn(P.totalSeats) + 'টি';
    }
    if (warn) {
      warn.innerHTML = P.unseated.length
        ? `<div class="sp-warn">${bn(P.unseated.length)} জনের আসন হয়নি। আরও বেঞ্চ বা কক্ষ যোগ করুন, অথবা কক্ষের "কারা বসবে" ঠিক আছে কিনা দেখুন।</div>` : '';
    }
    const okBtn = ready && String(cfg.exam).trim();
    ['spPrintBtn', 'spSlipBtn'].forEach(id => { const b = el(id); if (b) b.disabled = !okBtn; });
    const prev = el('spSlipPrev');
    if (!ready) { box.innerHTML = ''; if (prev) prev.innerHTML = ''; return; }
    const b = madrasaBrand();
    box.innerHTML = P.rooms.filter(r => r.count > 0).map(r => roomHtml(r, b)).join('') + indexHtml(b);
    if (prev) {
      prev.innerHTML = P.slips.length
        ? `<h3 style="margin:16px 2px 0">টেবিল স্লিপের নমুনা</h3><p class="sp-hint">প্রিন্টে সব আসনের জন্য আলাদা স্লিপ হবে (A4-তে ১০টি)। কেটে টেবিলে বসান।</p><div class="sp-slips">${P.slips.slice(0, 2).map(x => slipHtml(x, b)).join('')}</div>` : '';
      fitZoom();
      fitText(prev);
    }
  }

  function roomCfgHtml(r, i) {
    const f = (k, label, v, type) => `<div><label>${label}</label><input ${type === 'n' ? 'inputmode="numeric"' : ''} value="${esc(v)}" oninput="spRoom(${i},'${k}',this.value)"></div>`;
    return `<div class="sp-roomcfg">
      ${f('name', 'কক্ষের নাম', r.name)}
      <div class="sp-grid2">${f('benches', 'বেঞ্চের সংখ্যা', r.benches, 'n')}${f('per', 'প্রতি বেঞ্চে কতজন (১–৪)', r.per, 'n')}</div>
      ${f('cols', 'এক সারিতে কয়টি বেঞ্চ', r.cols, 'n')}
      <label>এই কক্ষে কারা বসবে</label>
      <select onchange="spRoom(${i},'who',this.value)">${Object.keys(WHO).map(k => `<option value="${k}"${(r.who || 'all') === k ? ' selected' : ''}>${WHO[k]}</option>`).join('')}</select>
      ${cfg.rooms.length > 1 ? `<button class="small danger" style="margin-top:8px" onclick="spDelRoom(${i})">এই কক্ষ মুছুন</button>` : ''}
    </div>`;
  }

  function stuSumText() {
    const all = allStudents();
    const n = all.filter(s => cfg.classes.indexOf(s.className || '') > -1).length;
    const picked = all.filter(s => cfg.classes.indexOf(s.className || '') > -1 && cfg.off.indexOf(s.id) < 0).length;
    return 'শিক্ষার্থী বাছাই / বাদ দিন (' + bn(picked) + '/' + bn(n) + ')';
  }

  function stuListHtml() {
    if (!cfg.classes.length) return '<p class="sp-hint">আগে উপরে শ্রেণি বাছুন।</p>';
    const all = allStudents();
    return cfg.classes.map((c, i) => {
      const list = all.filter(s => (s.className || '') === c).sort(rollCmp);
      return `<div class="sp-clshd"><span>${esc(c)}</span><button class="secondary small" onclick="spClassAll(${i},true)">সবাই</button><button class="secondary small" onclick="spClassAll(${i},false)">কেউ না</button></div>`
        + list.map(s => `<label class="sp-chk sp-stu" data-n="${esc((s.name || '') + ' ' + (s.roll == null ? '' : s.roll) + ' ' + bn(s.roll == null ? '' : s.roll)).toLowerCase()}"><input type="checkbox" ${cfg.off.indexOf(s.id) > -1 ? '' : 'checked'} onchange="spTogStu('${jsq(s.id)}')"><span>${esc(s.name)}</span><small>${s.roll ? 'রোল ' + esc(bn(s.roll)) : ''}</small></label>`).join('');
    }).join('');
  }

  function paintUi() {
    const ui = el('spUi');
    if (!ui) return;
    const classes = typeof getClassList === 'function' ? getClassList() : [];
    const all = allStudents();
    cfg.classes = cfg.classes.filter(c => classes.indexOf(c) > -1);
    ui.innerHTML = `<h2>পরীক্ষার আসন বিন্যাস</h2>
      <label>পরীক্ষার নাম</label>
      <input value="${esc(cfg.exam)}" placeholder="যেমন: ৩য় সেমিস্টার পরীক্ষা" oninput="spCfg('exam',this.value)">
      <label>শিক্ষাবর্ষ</label>
      <input value="${esc(cfg.year)}" oninput="spCfg('year',this.value)">
      <label>কোন কোন শ্রেণি একসাথে বসবে</label>
      ${classes.map((c, i) => `<label class="sp-chk"><input type="checkbox" ${cfg.classes.indexOf(c) > -1 ? 'checked' : ''} onchange="spTogClass(${i})"><span class="sp-dot" style="background:${colorOf(c)}"></span><span>${esc(c)}</span><small>${bn(all.filter(s => (s.className || '') === c).length)} জন</small></label>`).join('') || '<p class="muted">কোনো শ্রেণি পাওয়া যায়নি</p>'}
      <details${stuOpen ? ' open' : ''} ontoggle="spSetOpen(this.open)">
        <summary id="spStuSum">${stuSumText()}</summary>
        <p class="sp-hint">যাকে বসাতে চান না, তার টিক তুলে দিন (যেমন ছাত্র বা ছাত্রী আলাদা রাখতে)। অথবা নিচের "কক্ষ" অংশে কক্ষ অনুযায়ী ছাত্রী/ছাত্র ঠিক করুন।</p>
        <input placeholder="নাম বা রোল লিখে খুঁজুন" oninput="spStuFilter(this.value)">
        <div class="sp-stulist" id="spStuList">${stuListHtml()}</div>
        <button class="secondary small" style="margin-top:8px" onclick="spResetOff()">সবাইকে আবার যোগ করুন</button>
      </details>
      <label class="sp-chk" style="margin-top:10px"><input type="checkbox" ${cfg.mix ? 'checked' : ''} onchange="spCfg('mix',this.checked)"><span>শ্রেণি মিশিয়ে বসান (পাশে ও সামনে একই শ্রেণি নয়)</span></label>
      <h3 style="margin:14px 0 0">কক্ষ</h3>
      ${cfg.rooms.map(roomCfgHtml).join('')}
      <button class="secondary small" style="margin-top:10px" onclick="spAddRoom()">+ আরেকটি কক্ষ যোগ করুন</button>
      <p id="spSum" class="sp-sum"></p>
      <div id="spWarn"></div>
      <div class="sp-btns">
        <button id="spSlipBtn" onclick="spPrint('slips')">টেবিল স্লিপ প্রিন্ট করুন (প্রতি আসনে একটি)</button>
        <button id="spPrintBtn" class="secondary" onclick="spPrint('chart')">আসন চার্ট প্রিন্ট / PDF করুন</button>
      </div>
      <p class="sp-hint" style="margin:8px 2px 0">প্রিন্টের সময় Paper size অবশ্যই A4 বাছুন (Letter নয়), স্কেল ১০০% রাখবেন। এক সারিতে অনেক আসন থাকলে চার্ট নিজে থেকেই আড়াআড়ি (Landscape) হবে।</p>
      <label style="margin-top:14px">কার আসন কোথায়? (নাম বা রোল লিখুন)</label>
      <input placeholder="খুঁজুন" oninput="spFind(this.value)">
      <div id="spFindOut" class="sp-find"></div>`;
  }

  function show() {
    loadCfg();
    setScreen('<div id="spWrap"><div class="card sp-ui sp-noprint" id="spUi">লোড হচ্ছে...</div><div class="sp-noprint" id="spSlipPrev"></div><div id="spResult"></div></div>');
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
  const repaintAll = () => { saveCfg(); paintUi(); paintResult(); };
  window.spCfg = (k, v) => { cfg[k] = (typeof v === 'boolean') ? v : String(v == null ? '' : v); saveCfg(); later(); };
  window.spRoom = (i, k, v) => { if (!cfg.rooms[i]) return; cfg.rooms[i][k] = v; saveCfg(); later(); };
  window.spSetOpen = o => { stuOpen = !!o; };
  window.spAddRoom = () => {
    cfg.rooms.push({ name: 'কক্ষ ' + bn(cfg.rooms.length + 1), benches: 20, per: 2, cols: 4, who: 'all' });
    repaintAll();
  };
  window.spDelRoom = i => {
    if (cfg.rooms.length < 2 || !confirm('এই কক্ষ মুছতে চান?')) return;
    cfg.rooms.splice(i, 1); repaintAll();
  };
  window.spTogClass = i => {
    const classes = typeof getClassList === 'function' ? getClassList() : [];
    const c = classes[i];
    if (c === undefined) return;
    const at = cfg.classes.indexOf(c);
    if (at > -1) cfg.classes.splice(at, 1); else cfg.classes.push(c);
    repaintAll();
  };
  window.spTogStu = id => {
    const at = cfg.off.indexOf(id);
    if (at > -1) cfg.off.splice(at, 1); else cfg.off.push(id);
    saveCfg();
    const sm = el('spStuSum');
    if (sm) sm.textContent = stuSumText();
    paintResult();
  };
  window.spClassAll = (i, on) => {
    const c = cfg.classes[i];
    if (c === undefined) return;
    const ids = allStudents().filter(s => (s.className || '') === c).map(s => s.id);
    cfg.off = cfg.off.filter(x => ids.indexOf(x) < 0);
    if (!on) cfg.off = cfg.off.concat(ids);
    repaintAll();
  };
  window.spResetOff = () => { cfg.off = []; repaintAll(); };
  window.spStuFilter = v => {
    const q = String(v || '').trim().toLowerCase();
    document.querySelectorAll('#spStuList .sp-stu').forEach(r => {
      r.style.display = !q || r.getAttribute('data-n').indexOf(q) > -1 ? '' : 'none';
    });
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

  window.spPrint = function (kind) {
    const box = el('spResult');
    if (!box || !P || !P.slips.length) { alert('আগে শ্রেণি বাছুন ও কক্ষ ঠিক করুন।'); return; }
    if (!String(cfg.exam).trim()) { alert('প্রথমে পরীক্ষার নাম লিখুন।'); return; }
    if (P.unseated.length && !confirm(bn(P.unseated.length) + ' জনের আসন হয়নি। তবু প্রিন্ট করবেন?')) return;
    let root = el('spPrintRoot');
    if (root) root.remove();
    root = document.createElement('div');
    root.id = 'spPrintRoot';
    if (kind === 'slips') {
      root.innerHTML = slipPagesHtml(madrasaBrand());
      // মাপ ঠিক করতে সাময়িকভাবে পর্দার বাইরে দেখানো হয়
      const m = document.createElement('div');
      m.className = 'sp-measure';
      m.innerHTML = root.innerHTML;
      document.body.appendChild(m);
      fitText(m);
      root.innerHTML = m.innerHTML;
      m.remove();
    } else {
      root.innerHTML = box.innerHTML;
    }
    document.body.appendChild(root);
    document.body.classList.add('sp-pm');
    const pg = document.createElement('style');
    let wide = false;
    if (kind !== 'slips') root.querySelectorAll('.sp-room[data-across]').forEach(r => { if (Number(r.getAttribute('data-across')) > 8) wide = true; });
    pg.textContent = '@page{size:A4 ' + (wide ? 'landscape' : 'portrait') + ';margin:8mm}';
    document.head.appendChild(pg);
    const done = () => {
      document.body.classList.remove('sp-pm');
      if (pg.parentNode) pg.parentNode.removeChild(pg);
      if (root.parentNode) root.parentNode.removeChild(root);
    };
    window.addEventListener('afterprint', done, { once: true });
    setTimeout(() => { try { window.print(); } catch (e) { done(); } }, 300);
  };
  window.addEventListener('resize', fitZoom);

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
