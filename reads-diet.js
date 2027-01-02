/* ShikkhaOS — রিড ও রাইট কমানোর দ্বিতীয় স্তর (reads-diet.js)
 *
 * index.html-এ reads-cut.js এর পরে লোড করুন (tracker-guard.js অবশ্যই usage-tracker.js এর আগে):
 *   <script defer src="tracker-guard.js"></script>   <!-- usage-tracker.js এর আগে -->
 *   <script defer src="reads-diet.js"></script>      <!-- reads-cut.js এর পরে -->
 * আগের কোনো ফাইল বদলাতে হয় না। বন্ধ করতে index.html থেকে reads-diet.js এর লাইন মুছে দিন
 * (বা ফোনে localStorage-এ readsDietOff = 1)।
 *
 * কী কী করে:
 * ১) শিক্ষার্থীর ফোন: একবার লগইন করার পর পরের বার থেকে পুরো মাদরাসার শিক্ষার্থী তালিকা না পড়ে শুধু নিজের ডকুমেন্ট পড়ে
 *    (আগে প্রতিবার অ্যাপ খুললে ২০০ জনের তালিকা পড়ত)। নাম-বাছাইয়ের পাতা খুললে পুরো তালিকা আবার আনে।
 * ২) শিক্ষকের হোম: মেধাতালিকার জন্য ওই পরীক্ষার সব মার্কশিট প্রতিবার পড়ার বদলে ২ ঘণ্টা ফোনে জমা রাখে;
 *    "এ মাসের বেতন" ২০ মিনিট জমা (লাইভ লিসেনারের বদলে একবার পড়া)।
 * ৩) আগের দিনগুলোর হাজিরা (হোমের ৭ দিনের চার্ট, মাসিক সারাংশ): ৩ দিনের আগের ৭ দিন, ২ দিন আগের ২৪ ঘণ্টা,
 *    গতকালের ১ ঘণ্টা ফোনে জমা রাখে (ছোট আকারে, যাতে ৮০০ শিক্ষার্থীতেও ফোনের জায়গা না ফুরায়)।
 * ৪) শিক্ষার্থীর নোটিশ ও ডায়েরি: সর্বশেষ ২০টি (আগে ৫০টি)।
 * ৫) ব্যবহার-গণনা (usage-tracker.js) নিজের লেখাকেই গুনে প্রতি ৩০ সেকেন্ডে আবার লিখছিল (চক্র); সেই অপ্রয়োজনীয় লেখা বন্ধ।
 * ৬) সুপার অ্যাডমিনের 📊 পাতায় "এই ফোনে কোন কালেকশন থেকে কত রিড" তালিকা যোগ (ক্যাশ বাদে), কোথায় বেশি রিড যাচ্ছে বোঝার জন্য।
 *
 * নতুন তথ্য লেখা হলে সংশ্লিষ্ট জমা তথ্য সাথে সাথে মুছে যায়; হোমের ↻ বাটনেও মুছে যায়।
 */
(function () {
  'use strict';
  try { if (localStorage.getItem('readsDietOff') === '1') return; } catch (e) { /* ignore */ }
  if (window.__readsDiet) return;
  if (typeof db === 'undefined' || typeof firebase === 'undefined' || !firebase.firestore) {
    console.error('[reads-diet] app.js ও reads-cut.js এর পরে লোড করুন');
    return;
  }
  window.__readsDiet = true;

  const F = firebase.firestore;
  const pad2 = n => String(n).padStart(2, '0');
  const localYmd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const todayStr = () => localYmd(new Date());
  const daysAgoStr = n => { const d = new Date(); d.setDate(d.getDate() - n); return localYmd(d); };
  const isRole = r => { try { return typeof role !== 'undefined' && role === r; } catch (e) { return false; } };
  const curM = () => { try { return typeof madrasaId !== 'undefined' ? madrasaId : null; } catch (e) { return null; } };

  // ---------- ফোনের জমা (localStorage) সহায়ক ----------
  function cget(key, ttl) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const e = JSON.parse(raw);
      if (!e || !Array.isArray(e.docs) || Date.now() - e.t > ttl) { localStorage.removeItem(key); return null; }
      return e;
    } catch (err) { return null; }
  }
  function cput(key, docs) {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), docs })); } catch (err) { /* জায়গা ফুরালে জমা ছাড়াই চলবে */ }
  }
  function clearKeys(prefix) {
    try {
      const del = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(prefix) === 0) del.push(k); }
      del.forEach(k => localStorage.removeItem(k));
    } catch (err) { /* ignore */ }
  }
  function trimOld(prefix, keep) {
    try {
      const ks = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(prefix) === 0) ks.push(k); }
      if (ks.length > keep) ks.sort().slice(0, ks.length - keep).forEach(k => localStorage.removeItem(k));
    } catch (err) { /* ignore */ }
  }
  function fakeSnap(e) {
    const docs = e.docs.map(x => ({ id: x.id, exists: true, ref: null, data: () => x.d, get: f => x.d[f] }));
    return { docs, empty: docs.length === 0, size: docs.length, forEach: fn => docs.forEach(fn), docChanges: () => [], metadata: { fromCache: true, hasPendingWrites: false } };
  }

  // =====================================================================
  // ১) শিক্ষার্থীর ফোন: শুধু নিজের ডকুমেন্ট
  // =====================================================================
  const origListen = window.listenStudents;
  if (typeof origListen === 'function') {
    window.listenStudents = function () {
      try {
        if (isRole('student') && typeof myStudentId !== 'undefined' && myStudentId) {
          if (typeof studentsUnsub !== 'undefined' && studentsUnsub) { studentsUnsub(); studentsUnsub = null; }
          studentsUnsub = db.collection('students').doc(myStudentId).onSnapshot(function (doc) {
            studentsCache = doc.exists ? [Object.assign({ id: doc.id }, doc.data())] : [];
            if (typeof setSync === 'function') setSync(true);
            if (isRole('student') && typeof startDiaryUnreadListener === 'function') startDiaryUnreadListener();
          }, function (err) {
            // কোনো সমস্যা হলে আগের নিয়মে (পুরো তালিকা) ফিরে যাওয়া, যাতে সেবা না থামে
            console.warn('[reads-diet] নিজের ডকুমেন্ট পড়া যায়নি, পুরো তালিকায় ফিরছি', err && err.code);
            try { if (studentsUnsub) { studentsUnsub(); studentsUnsub = null; } } catch (e) { /* ignore */ }
            origListen.apply(window, []);
          });
          return;
        }
      } catch (e) {
        console.error('[reads-diet] শিক্ষার্থী লিসেনার', e);
      }
      return origListen.apply(this, arguments);
    };
  }

  // নাম-বাছাইয়ের পাতা খুললে পুরো তালিকা দরকার (তালিকায় শুধু নিজের নাম থাকলে আবার পুরোটা আনা)
  const origPicker = window.showStudentPicker;
  if (typeof origPicker === 'function' && typeof origListen === 'function') {
    window.showStudentPicker = function () {
      try {
        if (!Array.isArray(studentsCache) || studentsCache.length <= 1) origListen.apply(window, []);
      } catch (e) { /* ignore */ }
      return origPicker.apply(this, arguments);
    };
  }

  // =====================================================================
  // ২-৪) জমা রাখা ও সীমা (results / attendance / notices / diary)
  // =====================================================================
  const MERIT_TTL = 2 * 3600 * 1000;      // মেধাতালিকা: ২ ঘণ্টা (নতুন মার্কশিট সংরক্ষণ হলে বা ↻ চাপলে সাথে সাথে মুছে যায়)
  const FEESM_TTL = 20 * 60 * 1000;       // হোমের "এ মাসের বেতন": ২০ মিনিট
  const H = 3600 * 1000;
  // আগের দিনের হাজিরা কতক্ষণ জমা থাকবে: ৩ দিনের আগের = ৭ দিন, ২ দিন আগের = ২৪ ঘণ্টা, গতকাল = ১ ঘণ্টা
  const oldAttTtl = ds => (ds <= daysAgoStr(3) ? 7 * 24 * H : ds <= daysAgoStr(2) ? 24 * H : 1 * H);
  const prevCollection = db.collection.bind(db);
  const WATCH = { results: 1, attendance: 1, notices: 1, diary: 1, fees_monthly: 1 };
  const isW = (o, f) => o && o[0] === 'where' && o[1][0] === f && o[1][1] === '==';
  const isO = (o, f, dir) => o && o[0] === 'orderBy' && o[1][0] === f && (!dir || o[1][1] === dir);

  function build(name, ops) {
    let q = prevCollection(name);
    ops.forEach(o => { q = q[o[0]].apply(q, o[1]); });
    return q;
  }

  function limitedOps(name, ops) {
    if (!isRole('student')) return null;
    if (name === 'notices' && ops.length === 2 && isW(ops[0], 'madrasaId') && isO(ops[1], 'createdAt', 'desc')) return ops.concat([['limit', [20]]]);
    if (name === 'diary' && ops.length === 3 && isW(ops[0], 'madrasaId') && isW(ops[1], 'className') && isO(ops[2], 'createdAt', 'desc')) return ops.concat([['limit', [20]]]);
    return null;
  }

  function runGet(name, ops, args) {
    try {
      if (args.length === 0) {
        // শিক্ষকের হোম: মেধাতালিকার জন্য ওই পরীক্ষার সব মার্কশিট
        if (name === 'results' && ops.length === 2 && isW(ops[0], 'madrasaId') && isW(ops[1], 'examName') &&
            document.getElementById('dashboardScreen')) {
          const key = 'rd:merit:' + ops[0][1][2] + '|' + ops[1][1][2];
          const hit = cget(key, MERIT_TTL);
          if (hit) return Promise.resolve(fakeSnap(hit));
          const q = build(name, ops);
          return q.get().then(snap => {
            cput(key, snap.docs.map(d => {
              const x = d.data();
              return { id: d.id, d: { studentId: x.studentId, academicYear: x.academicYear || '', examName: x.examName, meritRank: x.meritRank || null,
                subjects: Array.isArray(x.subjects) ? x.subjects.map(s => ({ name: s.name, full: s.full, obtained: s.obtained })) : [] } };
            }));
            trimOld('rd:merit:', 6);
            return snap;
          });
        }
        // শিক্ষক: গতকাল বা তার আগের কোনো দিনের পুরো হাজিরা (হোমের সাপ্তাহিক চার্ট, মাসিক সারাংশ)
        if (name === 'attendance' && ops.length === 2 && isW(ops[0], 'madrasaId') && isW(ops[1], 'date') && isRole('teacher') &&
            typeof ops[1][1][2] === 'string' && ops[1][1][2] <= daysAgoStr(1) && !document.getElementById('tlWrap')) {
          const ds = ops[1][1][2];
          const key = 'rd:att:' + ops[0][1][2] + '|' + ds;
          const hit = cget(key, oldAttTtl(ds));
          if (hit) return Promise.resolve(fakeSnap(hit));
          const q = build(name, ops);
          return q.get().then(snap => {
            // ছোট আকারে জমা (ঘর ও নম্বর, বাকি তথ্য শুধু থাকলে)
            cput(key, snap.docs.map(d => {
              const x = d.data();
              const o = { studentId: x.studentId, status: x.status, date: x.date, madrasaId: x.madrasaId };
              if (x.timeLeftHome) o.timeLeftHome = x.timeLeftHome;
              if (x.reason) o.reason = x.reason;
              return { id: d.id, d: o };
            }));
            trimOld('rd:att:', 14);
            return snap;
          });
        }
      }
    } catch (e) { console.warn('[reads-diet] জমা ব্যর্থ, সাধারণ পথে', e); }
    const q2 = build(name, ops);
    return q2.get.apply(q2, args);
  }

  function runSnap(name, ops, args) {
    try {
      // শিক্ষকের হোম: "এ মাসের বেতন" — লাইভ লিসেনারের বদলে ২০ মিনিটের জমা (↻ বা বেতন লিখলে সাথে সাথে নতুন)
      if (name === 'fees_monthly' && ops.length === 2 && isW(ops[0], 'madrasaId') && isW(ops[1], 'month') && isRole('teacher') &&
          typeof args[0] === 'function' && document.getElementById('dashboardScreen')) {
        const next = args[0], errCb = typeof args[1] === 'function' ? args[1] : null;
        const key = 'rd:feesm:' + ops[0][1][2] + '|' + ops[1][1][2];
        let live = true;
        const deliver = snap => { if (live) { try { next(snap); } catch (e) { console.error(e); } } };
        const hit = cget(key, FEESM_TTL);
        if (hit) { setTimeout(() => deliver(fakeSnap(hit)), 0); }
        else {
          build(name, ops).get().then(snap => {
            cput(key, snap.docs.map(d => { const x = d.data(); return { id: d.id, d: { studentId: x.studentId, status: x.status, amount: x.amount, month: x.month } }; }));
            deliver(snap);
          }).catch(err => { if (live && errCb) errCb(err); });
        }
        return function () { live = false; };
      }
    } catch (e) { console.warn('[reads-diet] বেতনের জমা ব্যর্থ, সাধারণ পথে', e); }
    let use = ops;
    try { use = limitedOps(name, ops) || ops; } catch (e) { use = ops; }
    const q = build(name, use);
    return q.onSnapshot.apply(q, args);
  }

  function chain(name, ops) {
    return new Proxy({}, {
      get(_, prop) {
        if (prop === 'where' || prop === 'orderBy' || prop === 'limit') {
          return function () { return chain(name, ops.concat([[prop, Array.prototype.slice.call(arguments)]])); };
        }
        if (prop === 'get') return function () { return runGet(name, ops, Array.prototype.slice.call(arguments)); };
        if (prop === 'onSnapshot') return function () { return runSnap(name, ops, Array.prototype.slice.call(arguments)); };
        const q = build(name, ops);
        const v = q[prop];
        return typeof v === 'function' ? v.bind(q) : v;
      }
    });
  }

  db.collection = function (name) {
    const col = prevCollection(name);
    if (!WATCH[name]) return col;
    try {
      return new Proxy(col, {
        get(target, prop) {
          if (prop === 'where' || prop === 'orderBy' || prop === 'limit') {
            return function () { return chain(name, [[prop, Array.prototype.slice.call(arguments)]]); };
          }
          const v = target[prop];
          return typeof v === 'function' ? v.bind(target) : v;
        }
      });
    } catch (e) { return col; }
  };

  // ---------- লেখা হলে জমা তথ্য মোছা ----------
  function invalidate(path) {
    if (typeof path !== 'string') return;
    if (path.indexOf('results') === 0) clearKeys('rd:merit:');
    if (path.indexOf('attendance') === 0) clearKeys('rd:att:');
    if (path.indexOf('fees_monthly') === 0) clearKeys('rd:feesm:');
  }
  try {
    const DR = F.DocumentReference.prototype, WB = F.WriteBatch.prototype, CR = F.CollectionReference.prototype;
    const afterSettle = (p, path) => { if (p && typeof p.then === 'function') p.then(() => invalidate(path), () => invalidate(path)); return p; };
    ['set', 'update', 'delete'].forEach(m => {
      const o = DR[m];
      DR[m] = function () { const path = this && this.path; invalidate(path); return afterSettle(o.apply(this, arguments), path); };
      const b = WB[m];
      WB[m] = function (ref) {
        if (ref && ref.path) { (this.__rdPaths = this.__rdPaths || []).push(ref.path); invalidate(ref.path); }
        return b.apply(this, arguments);
      };
    });
    const oc = WB.commit;
    WB.commit = function () {
      const paths = this.__rdPaths; this.__rdPaths = null;
      const p = oc.apply(this, arguments);
      if (paths && p && typeof p.then === 'function') p.then(() => paths.forEach(invalidate), () => paths.forEach(invalidate));
      return p;
    };
    const oa = CR.add;
    if (typeof oa === 'function') CR.add = function () { const path = this && this.path; invalidate(path); return afterSettle(oa.apply(this, arguments), path); };
  } catch (e) { console.warn('[reads-diet] লেখার হুক বসানো যায়নি', e); clearKeys('rd:merit:'); clearKeys('rd:att:'); clearKeys('rd:feesm:'); }

  const prevRefresh = window.dashRefresh;
  window.dashRefresh = function () {
    clearKeys('rd:merit:'); clearKeys('rd:att:'); clearKeys('rd:feesm:');
    if (typeof prevRefresh === 'function') return prevRefresh.apply(this, arguments);
  };

  // =====================================================================
  // ৫) usage-tracker এর নিজের লেখা (usage_stats) গণনার বাইরে
  // =====================================================================
  try {
    const DR2 = F.DocumentReference.prototype;
    const prevSet = DR2.set;
    DR2.set = function () {
      try {
        const p = this && this.path;
        if (typeof p === 'string' && p.indexOf('usage_stats') === 0 && typeof window.__rawDocSet === 'function') {
          return window.__rawDocSet.apply(this, arguments);
        }
      } catch (e) { /* সাধারণ পথে */ }
      return prevSet.apply(this, arguments);
    };
  } catch (e) { console.warn('[reads-diet] usage_stats বাইপাস বসানো যায়নি', e); }

  // =====================================================================
  // ৬) "এই ফোনে কোন কালেকশন থেকে কত রিড" (ক্যাশ/অফলাইন বাদে)
  // =====================================================================
  let byDay = todayStr();
  let by = {};
  try { by = JSON.parse(localStorage.getItem('rd:by:' + byDay) || '{}') || {}; } catch (e) { by = {}; }
  let dirty = false;
  function rec(col, n) {
    if (!n) return;
    if (byDay !== todayStr()) { byDay = todayStr(); by = {}; }
    by[col] = (by[col] || 0) + n;
    dirty = true;
  }
  setInterval(function () {
    if (!dirty) return;
    dirty = false;
    try { localStorage.setItem('rd:by:' + byDay, JSON.stringify(by)); trimOld('rd:by:', 3); } catch (e) { /* ignore */ }
  }, 4000);

  function qCol(q) {
    try {
      const d = q._delegate, p = d && d._query && d._query.path;
      const s = p && (p.canonicalString ? p.canonicalString() : String(p));
      if (s) return String(s).split('/')[0];
    } catch (e) { /* ignore */ }
    return 'অন্যান্য';
  }
  try {
    const QP = F.Query.prototype, DRP = F.DocumentReference.prototype;
    const og = QP.get;
    QP.get = function () {
      const col = qCol(this);
      return og.apply(this, arguments).then(function (snap) {
        try { if (!(snap.metadata && snap.metadata.fromCache)) rec(col, snap.size || 0); } catch (e) { /* ignore */ }
        return snap;
      });
    };
    const os = QP.onSnapshot;
    QP.onSnapshot = function () {
      const args = Array.prototype.slice.call(arguments);
      const col = qCol(this);
      for (let i = 0; i < args.length; i++) {
        if (typeof args[i] === 'function') {
          const cb = args[i];
          args[i] = function (snap) {
            try { if (!(snap.metadata && snap.metadata.fromCache)) rec(col, (snap.docChanges ? snap.docChanges().length : 0) || 0); } catch (e) { /* ignore */ }
            return cb.apply(this, arguments);
          };
          break;
        }
      }
      return os.apply(this, args);
    };
    const dg = DRP.get;
    DRP.get = function () {
      const col = (this.parent && this.parent.id) || 'অন্যান্য';
      return dg.apply(this, arguments).then(function (snap) {
        try { if (!(snap.metadata && snap.metadata.fromCache)) rec(col, 1); } catch (e) { /* ignore */ }
        return snap;
      });
    };
    const ds = DRP.onSnapshot;
    DRP.onSnapshot = function () {
      const args = Array.prototype.slice.call(arguments);
      const col = (this.parent && this.parent.id) || 'অন্যান্য';
      for (let i = 0; i < args.length; i++) {
        if (typeof args[i] === 'function') {
          const cb = args[i];
          args[i] = function (snap) {
            try { if (!(snap.metadata && snap.metadata.fromCache)) rec(col, 1); } catch (e) { /* ignore */ }
            return cb.apply(this, arguments);
          };
          break;
        }
      }
      return ds.apply(this, args);
    };
  } catch (e) { console.warn('[reads-diet] কালেকশন-ভিত্তিক গণনা বসানো যায়নি', e); }

  function paintBreakdown() {
    const bars = document.getElementById('usageTrackerBars');
    if (!bars) return;
    let box = document.getElementById('rdBreakdown');
    if (!box) {
      box = document.createElement('div');
      box.id = 'rdBreakdown';
      box.style.cssText = 'margin-top:14px;padding-top:10px;border-top:1px solid #e5e7eb;font-size:12.5px;';
      bars.parentNode.insertBefore(box, bars.nextSibling);
    }
    const keys = Object.keys(by).sort((a, b) => by[b] - by[a]).slice(0, 10);
    const total = Object.keys(by).reduce((s, k) => s + by[k], 0);
    box.innerHTML = '<div style="font-weight:bold;margin-bottom:6px;">এই ফোনে আজ কোথা থেকে কত রিড <span style="font-weight:normal;color:#666;">(মোট ' + total.toLocaleString() + ')</span></div>' +
      (keys.length ? keys.map(k => '<div style="display:flex;justify-content:space-between;padding:2px 0;"><span>' + String(k).replace(/[<>&]/g, '') + '</span><b>' + by[k].toLocaleString() + '</b></div>').join('')
        : '<div style="color:#666;">এখনো কোনো রিড গোনা হয়নি</div>') +
      '<div style="color:#666;margin-top:6px;line-height:1.5;">শুধু এই ফোনের হিসাব; ফোনের জমা (ক্যাশ) থেকে পাওয়া তথ্য গোনা হয় না। কোন পাতা খুললে কোথায় বাড়ে দেখতে ওই পাতা খুলে 📊 আবার দেখুন।</div>';
  }
  setInterval(paintBreakdown, 2000);
})();
