/* Sinkronisasi data downtime bersama (Firestore).
   db_imports/{id}                -> meta unggahan (mode, rentang tanggal, siapa, kapan, jumlah chunk)
   db_imports/{id}/chunks/{nnn}   -> isi baris (JSON per chunk, kolom-kolom)
   upload_requests/{id}           -> dokumen password (dibuat 1 batch dgn unggahan; diverifikasi Firestore Rules)
   Unggahan bersifat immutable. Dashboard menerapkannya berurutan di atas data awal (data.js).
   Mode "reset" = membatalkan semua unggahan sebelumnya. */
(function () {
  'use strict';
  var CH = 3000;                       // baris per chunk
  var F = null, metas = [], busy = false;
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var MODE = { range: 'Ganti rentang tanggal', all: 'Ganti seluruh database', reset: 'Reset ke data awal' };

  function idbp(mode, key, val) {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('dpulse-cache', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('imp'); };
      r.onerror = function () { rej(r.error); };
      r.onsuccess = function () {
        var os = r.result.transaction('imp', mode === 'get' ? 'readonly' : 'readwrite').objectStore('imp');
        var q = mode === 'get' ? os.get(key) : os.put(val, key);
        q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); };
      };
    });
  }

  async function chunkStrings(m) {
    if (!m.chunks) return [];
    var cached = await idbp('get', 'imp:' + m.id).catch(function () { return null; });
    if (Array.isArray(cached) && cached.length === m.chunks) return cached;
    var S = F.S;
    var snap = await S.getDocs(S.query(S.collection(F.db, 'db_imports', m.id, 'chunks'), S.orderBy('n')));
    var tmp = [];
    snap.forEach(function (d) { var x = d.data(); if (x.n < m.chunks) tmp[x.n] = x.data; });
    var out = [];
    for (var i = 0; i < m.chunks; i++) {
      if (typeof tmp[i] !== 'string') throw new Error('Unggahan ' + m.id + ' tidak lengkap');
      out.push(tmp[i]);
    }
    idbp('put', 'imp:' + m.id, out).catch(function () {});
    return out;
  }

  function toRows(strs) {
    var rows = [];
    strs.forEach(function (s) {
      var c = JSON.parse(s);
      for (var i = 0; i < c.t1.length; i++) rows.push({ mc: c.mc[i], wk: c.wk[i], t1: c.t1[i], ar: c.ar[i], d1: c.d1[i], t2: c.t2[i], d2: c.d2[i] });
    });
    return rows;
  }

  function toChunks(rows) {
    var out = [], r3 = function (x) { return Math.round(x * 1000) / 1000; };
    for (var i = 0; i < rows.length; i += CH) {
      var part = rows.slice(i, i + CH);
      out.push(JSON.stringify({
        mc: part.map(function (r) { return r.mc; }), wk: part.map(function (r) { return r.wk; }),
        t1: part.map(function (r) { return r.t1; }), ar: part.map(function (r) { return r.ar; }),
        d1: part.map(function (r) { return r1(r.d1); }), t2: part.map(function (r) { return r.t2; }),
        d2: part.map(function (r) { return r1(r.d2); })
      }));
    }
    function r1(x) { return r3(x || 0); }
    return out;
  }

  async function loadShared() {
    var S = F.S;
    var snap = await S.getDocs(S.query(S.collection(F.db, 'db_imports'), S.orderBy('createdAt', 'asc')));
    metas = [];
    snap.forEach(function (d) { var o = d.data({ serverTimestamps: 'estimate' }); o.id = d.id; metas.push(o); });
    var start = 0;
    metas.forEach(function (m, i) { if (m.mode === 'reset') start = i + 1; });
    metas.forEach(function (m, i) { m.active = i >= start && m.mode !== 'reset'; });
    var list = [];
    for (var i = 0; i < metas.length; i++) {
      var m = metas[i];
      if (m.active) list.push({ mode: m.mode, rows: toRows(await chunkStrings(m)) });
    }
    renderHist();
    return list;
  }

  function renderHist() {
    var el = $('#impHist'); if (!el) return;
    if (!metas.length) { el.innerHTML = '<div class="note">Belum ada unggahan. Dashboard memakai data awal.</div>'; return; }
    var fmt = function (v) { var d = v && v.toDate ? v.toDate() : null; return d ? d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '…'; };
    el.innerHTML = '<table class="cm-tbl"><thead><tr><th>Waktu</th><th>Oleh</th><th>Mode</th><th>Rentang data</th><th>Baris</th><th>Status</th></tr></thead><tbody>' +
      metas.slice().reverse().map(function (m) {
        var rg = m.mode === 'reset' ? '—' : (typeof dl === 'function' ? dl(m.lo) + ' – ' + dl(m.hi) : m.lo + ' – ' + m.hi) + (m.wkLo ? ' (W' + m.wkLo + '–' + m.wkHi + ')' : '');
        var st = m.mode === 'reset' ? '<span class="cs warn">Reset</span>' : m.active ? '<span class="cs ok">Aktif</span>' : '<span class="cs bad">Tidak aktif</span>';
        return '<tr><td>' + esc(fmt(m.createdAt)) + '</td><td>' + esc(m.byName) + '</td><td>' + esc(MODE[m.mode] || m.mode) + (m.fileName ? '<br><small style="color:var(--mut)">' + esc(m.fileName) + '</small>' : '') + '</td><td>' + esc(rg) + '</td><td>' + (m.rowCount || 0).toLocaleString('id-ID') + '</td><td>' + st + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function askPw(title, html, err) {
    return new Promise(function (res, rej) {
      var old = $('#cmUp'); if (old) old.remove();
      var m = document.createElement('div');
      m.id = 'cmUp'; m.className = 'cm-ov';
      m.innerHTML = '<div class="cm-box cm-sm" role="dialog" aria-modal="true"><div class="cm-h"><div class="cm-t">' + esc(title) + '</div></div>' +
        '<div class="cm-snip">' + html + '</div>' +
        '<form class="cm-f"><label>Password<input id="upPw" type="password" autocomplete="off" required></label>' +
        '<div class="cm-msg m-err">' + esc(err || '') + '</div>' +
        '<button class="pri" type="submit">Lanjutkan</button><button type="button" id="upNo">Batal</button></form></div>';
      document.body.appendChild(m);
      var done = function (v, e) { m.remove(); if (e) rej(e); else res(v); };
      m.querySelector('form').onsubmit = function (ev) { ev.preventDefault(); var v = m.querySelector('#upPw').value; if (v) done(v); };
      m.querySelector('#upNo').onclick = function () { done(null, new Error('Dibatalkan.')); };
      m.addEventListener('mousedown', function (ev) { if (ev.target === m) done(null, new Error('Dibatalkan.')); });
      m.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') done(null, new Error('Dibatalkan.')); });
      setTimeout(function () { var i = m.querySelector('#upPw'); if (i) i.focus(); }, 30);
    });
  }

  async function publish(mode, rows, fileName) {
    if (busy) throw new Error('Masih memproses unggahan sebelumnya.');
    var cm = window.CMT && window.CMT.fb ? window.CMT.fb() : null;
    if (!cm || !cm.F) throw new Error('Firebase belum siap / belum dikonfigurasi, data tidak bisa dibagikan.');
    F = cm.F;
    if (!cm.user) { window.CMT.login(); throw new Error('Masuk (login) dulu, lalu unggah ulang file.'); }
    var user = cm.user, S = F.S;
    var strs = toChunks(rows);
    var t = rows.map(function (r) { return r.t1; }), w = rows.map(function (r) { return r.wk; });
    var lo = t.length ? Math.min.apply(null, t) : 0, hi = t.length ? Math.max.apply(null, t) : 0;
    var wkLo = w.length ? Math.min.apply(null, w) : 0, wkHi = w.length ? Math.max.apply(null, w) : 0;
    var title = mode === 'reset' ? 'Reset data?' : 'Unggah data?';
    var html = mode === 'reset'
      ? 'Semua unggahan sebelumnya dibatalkan dan <b>semua pengguna</b> kembali ke data awal.'
      : 'Mengunggah <b>' + rows.length.toLocaleString('id-ID') + '</b> baris (' + (typeof dl === 'function' ? dl(lo) + ' – ' + dl(hi) : '') + ', week ' + wkLo + '–' + wkHi + '). Mode: <b>' + esc(MODE[mode]) + '</b>. Berlaku untuk <b>semua pengguna</b>.';
    var err = '';
    busy = true;
    try {
      for (;;) {
        var pw = await askPw(title, html, err);
        var out = $('#imsg'); if (out) out.textContent = 'Mengunggah ke Firebase…';
        try {
          var id = S.doc(S.collection(F.db, 'db_imports')).id, b = S.writeBatch(F.db);
          b.set(S.doc(F.db, 'upload_requests', id), { pw: pw, uid: user.uid, at: S.serverTimestamp() });
          b.set(S.doc(F.db, 'db_imports', id), {
            mode: mode, rowCount: rows.length, chunks: strs.length, lo: lo, hi: hi, wkLo: wkLo, wkHi: wkHi,
            fileName: fileName || '', uid: user.uid, byName: user.displayName || (user.email || '').split('@')[0] || 'user',
            byEmail: user.email || '', createdAt: S.serverTimestamp()
          });
          strs.forEach(function (s, i) { b.set(S.doc(F.db, 'db_imports', id, 'chunks', String(i).padStart(3, '0')), { n: i, data: s }); });
          await b.commit();
          break;
        } catch (e) {
          if (e && e.code === 'permission-denied') { err = 'Password salah (atau Firestore Rules belum ter-deploy).'; continue; }
          throw e;
        }
      }
      var list = await loadShared();
      window.applyShared(list);
    } finally { busy = false; }
  }

  function reset() { return publish('reset', [], ''); }

  window.SYNC = { publish: publish, reset: reset };

  function start() {
    var cm = window.CMT && window.CMT.fb ? window.CMT.fb() : null;
    if (!cm || !cm.F) return;
    F = cm.F;
    loadShared().then(function (list) {
      if (list.length) window.applyShared(list);
    }).catch(function (e) {
      console.error(e);
      var o = $('#imsg'); if (o) o.insertAdjacentHTML('beforeend', '<br><span class="t-bad">Gagal memuat data bersama dari Firebase (' + esc(e.code || e.message) + '); memakai data awal.</span>');
    });
  }
  window.addEventListener('fb-ready', start);
})();
