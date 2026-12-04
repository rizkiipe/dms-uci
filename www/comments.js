/* Comment & Action untuk unplanned downtime — Firebase Auth + Firestore
   Struktur data:
   dt_items/{mesin}_{yyyy-mm-dd}_{TCODE}            -> ringkasan item (status, jumlah catatan, catatan terakhir)
   dt_items/{...}/entries/{auto-id}                  -> log catatan (tidak bisa diubah; hapus = soft-delete, wajib password, diverifikasi Firestore Rules)

   Log aktivitas (siapa mengisi / menghapus) dibaca dari dt_items/{id}/entries (isi: byName, at, deletedBy, deletedAt).
   Password log = password hapus: diverifikasi Firestore Rules lewat pembuatan dokumen delete_requests/{id-acak}
   (rule adminPw() yang sama dengan hapus catatan). Dokumen ini tidak bisa dibaca/dihapus klien.
*/
(function () {
  'use strict';
  var FB_VER = '10.14.1';
  var CDN = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';
  var cfg = window.FIREBASE_CONFIG || (typeof firebaseConfig !== 'undefined' ? firebaseConfig : {});
  var configured = !!(cfg.apiKey && cfg.projectId && !/ISI_|YOUR_|XXXX/i.test(cfg.apiKey + cfg.projectId));

  var ST = { open: ['Open', 'bad'], progress: ['On progress', 'warn'], closed: ['Closed', 'ok'] };
  var HARI3 = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  var F = null, user = null, authReady = false, ctx = null;
  var items = new Map(), subMc = null, unsubItems = null, unsubEntries = null;
  var cur = null, pending = null, lastErr = null, filter = 'all';
  var entriesList = [], showDeleted = false, delTarget = null;
  var lg = { open: false, rows: [], loading: false, err: '', scope: 'mc', act: 'all', who: '', span: 'all', q: '', limit: 50, mc: null, at: null, timer: null };

  var q = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var iso = function (d) { return new Date((d - 25569) * 864e5).toISOString().slice(0, 10); };
  var fmtD = function (d) {
    var t = new Date((d - 25569) * 864e5);
    return HARI3[t.getUTCDay()] + ', ' + t.toLocaleDateString('id-ID', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
  };
  var fmtTs = function (t) {
    return t ? t.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '…';
  };
  var fmtDue = function (s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return s || '';
    return new Date(Date.UTC(+m[1], m[2] - 1, +m[3])).toLocaleDateString('id-ID', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
  };
  var ago = function (t) {
    if (!t) return '';
    var s = Math.max(0, (Date.now() - t.getTime()) / 1000);
    if (s < 60) return 'baru saja';
    if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
    if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
    if (s < 86400 * 30) return Math.floor(s / 86400) + ' hari lalu';
    return fmtTs(t);
  };
  var keyOf = function (mc, d, c) { return mc + '_' + iso(d) + '_' + c; };
  var nameOf = function (u) { return (u && (u.displayName || (u.email || '').split('@')[0])) || 'user'; };
  var stChip = function (s) { return ST[s] ? '<span class="cs ' + ST[s][1] + '">' + ST[s][0] + '</span>' : ''; };
  var ts = function (v) { return v && v.toDate ? v.toDate() : null; };

  /* Satu catatan = 1 Problem + 1 Action, disimpan dalam satu field `text` dengan pemisah SEP
     (struktur Firestore tidak berubah). Catatan lama (comment saja / action saja) tetap terbaca. */
  var SEP = '\n➜\n';
  var clip = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  function parseNote(text, type) {
    text = String(text == null ? '' : text);
    var i = text.indexOf(SEP);
    if (i >= 0) return { p: text.slice(0, i), a: text.slice(i + SEP.length) };
    return type === 'action' ? { p: '', a: text } : { p: text, a: '' };
  }
  function packNote(p, a) { return p + SEP + a; }
  function compactText(text, type) {   // untuk ringkasan (lastText, maks 200 karakter)
    var n = parseNote(text, type);
    return n.p && n.a ? clip(n.p, 98) + SEP + clip(n.a, 98) : clip(n.p || n.a, 200);
  }
  function noteHtml(n) {
    var br = function (t) { return esc(t).replace(/\n/g, '<br>'); };
    return (n.p ? '<div class="cmx-p"><i>⚠️</i><span>' + br(n.p) + '</span></div>' : '') +
      (n.p && n.a ? '<div class="cmx-ar" aria-hidden="true">↓</div>' : '') +
      (n.a ? '<div class="cmx-a"><i>🛠️</i><span>' + br(n.a) + '</span></div>' : '');
  }
  function plainNote(n) { return (n.p ? n.p : '') + (n.p && n.a ? ' ➜ ' : '') + (n.a ? n.a : ''); }

  function injectCss() {
    if (document.getElementById('cmx-style')) return;
    var st = document.createElement('style'); st.id = 'cmx-style';
    st.textContent =
      '.cmx-sum{text-align:left;white-space:normal;overflow-wrap:anywhere;line-height:1.3;font-size:11.5px;max-width:190px;margin-top:6px}' +
      '.cmx-sum>div{display:block}' +
      '.cmx-p,.cmx-a{display:flex!important;gap:5px;align-items:flex-start;border-radius:7px;padding:4px 6px}' +
      '.cmx-p{background:rgba(251,113,133,.12);border-left:3px solid #fb7185}' +
      '.cmx-a{background:rgba(52,211,153,.12);border-left:3px solid #34d399}' +
      '.cmx-p i,.cmx-a i{font-style:normal;flex:none}' +
      '.cmx-p span,.cmx-a span{min-width:0}' +
      '.cmx-sum.cl .cmx-p span,.cmx-sum.cl .cmx-a span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}' +
      '.cmx-ar{display:block;width:100%;text-align:center;color:#7dd3fc;font-weight:800;font-size:15px;line-height:1;padding:3px 0}' +
      '.cmx-ft{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:5px}' +
      'td.cm .cb{display:block;white-space:normal;text-align:left}' +
      '.cm-last{white-space:normal;text-align:left;min-width:240px;max-width:460px}' +
      '.cm-rp{white-space:normal;text-align:left;min-width:170px;max-width:300px;font-size:12.5px}' +
      '.cm-rp div{margin:0 0 4px;line-height:1.35}.cm-rp small,.cm-rpbox small{opacity:.7;white-space:nowrap}.cm-rp .cm-more{opacity:.7;font-size:11.5px}' +
      '.cm-rpbox{margin:8px 0 2px;padding:8px 10px;border-left:3px solid #38bdf8;border-radius:8px;background:rgba(56,189,248,.08);font-size:12.5px;white-space:normal}' +
      '.cm-rpbox b{display:block;margin-bottom:4px;color:#7dd3fc;font-size:12px}.cm-rpbox div{margin:0 0 3px}' +
      '.cm-last .cmx-sum{max-width:none;font-size:12.5px;margin-top:0}' +
      '.cm-last small{display:block;margin-top:4px}' +
      '.cm-f textarea{width:100%;box-sizing:border-box;font:inherit;color:inherit;background:rgba(255,255,255,.06);border:1px solid rgba(148,163,184,.3);border-radius:10px;padding:10px 12px;resize:vertical}' +
      '.cmx-fl{display:block}.cmx-fl>b{display:block;margin-bottom:4px}' +
      '.cmx-form-ar{font-size:20px;margin:-2px 0}' +
      '.cm-e .cmx-sum{max-width:none;font-size:13.5px;margin-top:6px}' +
      '.lg-lock{max-width:380px}.lg-lock p{margin:0 0 8px;font-size:13px;opacity:.85}' +
      '.lg-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-bottom:10px}' +
      '.lg-bar label{display:flex;flex-direction:column;gap:3px;font-size:11px;opacity:.9}' +
      '.lg-bar input[type=search]{min-width:150px}.lg-sp{flex:1}' +
      '#logBody table td,#logBody table th{text-align:left;vertical-align:top}' +
      '.lg-t{white-space:nowrap}.lg-w small{display:block;opacity:.65;font-size:11px;white-space:nowrap}' +
      '.lg-n{min-width:260px;white-space:normal}.lg-n .cmx-sum{max-width:none;margin-top:0;font-size:12.5px}' +
      '.lg-h{margin:12px 0 6px;font-size:13px;color:#7dd3fc}.lg-rek{max-width:640px}.lg-rek table{min-width:0!important;width:100%}' +
      '.lg-more{margin-top:10px}.lg-note{font-size:12px;opacity:.85;margin:6px 0 10px}' +
      '.cmx-btns{margin-left:auto;display:inline-flex;gap:6px}.cmx-btns .cm-del{margin-left:0}' +
      '.cm-edit:hover{background:rgba(56,189,248,.18)!important;border-color:#38bdf8!important;color:inherit!important}' +
      '.cm-guest{margin:0 0 12px;padding:10px 12px;border-radius:10px;background:rgba(125,211,252,.1);border:1px solid rgba(125,211,252,.3);font-size:13px}' +
      '.cmx-editbar{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px;padding:8px 10px;border-radius:10px;background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.4);font-size:12.5px}' +
      '.cmx-eh{margin-top:6px;font-size:12px}.cmx-eh summary{cursor:pointer;opacity:.85}.cmx-ev{margin-top:6px;padding:6px 8px;border-left:2px solid rgba(148,163,184,.5);opacity:.9}' +
      '.cmx-ev .cmx-sum{max-width:none;margin-top:4px}';
    document.head.appendChild(st);
  }

  /* ---------- Firebase ---------- */
  function init() {
    injectCss(); paintAuth(); paint();
    if (!configured) return;
    Promise.all([
      import(CDN + 'firebase-app.js'),
      import(CDN + 'firebase-firestore.js'),
      import(CDN + 'firebase-auth.js')
    ]).then(function (m) {
      var app = m[0].initializeApp(cfg);
      F = { S: m[1], Au: m[2], db: m[1].getFirestore(app), auth: m[2].getAuth(app) };
      F.auth.languageCode = 'id';
      window.dispatchEvent(new Event('fb-ready'));
      F.Au.onAuthStateChanged(F.auth, function (u) {
        user = u; authReady = true; lastErr = null;
        resub(); paintAuth(); paint();
        if (u) closeLogin();
        else cancelEdit();
        applyModalAuth();
      });
    }).catch(function (e) { lastErr = e; console.error(e); authReady = true; paintAuth(); paint(); });
  }

  function resub() {
    if (unsubItems) { unsubItems(); unsubItems = null; }
    items = new Map(); subMc = null;
    if (!F || !ctx) return;
    subMc = ctx.mc;
    var S = F.S;
    unsubItems = S.onSnapshot(
      S.query(S.collection(F.db, 'dt_items'), S.where('mc', '==', ctx.mc)),
      function (snap) {
        items = new Map();
        snap.forEach(function (d) {
          var o = d.data({ serverTimestamps: 'estimate' }); o.id = d.id; items.set(d.id, o);
        });
        lastErr = null; paint();
        if (lg.open && lg.scope === 'mc' && lg.mc !== subMc && !lg.loading) loadLog();
      },
      function (e) { lastErr = e; console.error(e); paint(); }
    );
  }

  /* ---------- Dipanggil oleh dashboard ---------- */
  function update(c) {
    ctx = c;
    if (F && subMc !== c.mc) resub();
    paint();
  }

  /* ---------- Render ---------- */
  function badge(it) {
    if (!it || !it.entryCount) return '';
    var n = parseNote(it.lastText, it.lastType);
    return '<div class="cmx-sum cl" title="' + esc(plainNote(n)) + '">' + noteHtml(n) +
      '<div class="cmx-ft"><span class="cb-n">📝 ' + it.entryCount + '</span>' + stChip(it.status) + '</div></div>';
  }

  function paint() { paintBadges(); paintSection(); paintLog(); }

  function paintBadges() {
    if (!ctx) return;
    document.querySelectorAll('td.cm').forEach(function (td) {
      var b = td.querySelector('.cb');
      if (b) b.innerHTML = badge(items.get(keyOf(ctx.mc, +td.dataset.d, td.dataset.c)));
    });
  }

  function events() {
    var ev = [];
    if (!ctx) return ev;
    ctx.days.forEach(function (x) {
      x.by.forEach(function (v, i) {
        var c = ctx.TC[i];
        if (v > 0 && !ctx.EX.has(c)) ev.push({ d: x.d, c: c, m: v, r: ctx.notes ? ctx.notes(x.d, c) : [] });
      });
    });
    ev.sort(function (a, b) { return a.d - b.d || b.m - a.m; });
    return ev;
  }

  /* Laporan SPV = kolom Problem di RawData (hanya ditampilkan, tidak diubah dari sini) */
  function spvList(e, max) {
    var r = e.r || [];
    if (!r.length) return '<span class="cm-none">—</span>';
    var out = r.slice(0, max).map(function (x) { return '<div title="' + esc(x.t) + '">• ' + esc(x.t) + ' <small>(' + Math.round(x.m) + ' mnt)</small></div>'; }).join('');
    if (r.length > max) out += '<div class="cm-more" title="' + esc(r.slice(max).map(function (x) { return x.t; }).join(' | ')) + '">+' + (r.length - max) + ' laporan lain</div>';
    return out;
  }
  function spvBox(d, c) {
    var r = ctx && ctx.notes ? ctx.notes(d, c) : [];
    if (!r.length) return '';
    return '<div class="cm-rpbox"><b>📋 Laporan SPV (RawData)</b>' + r.map(function (x) { return '<div>• ' + esc(x.t) + ' <small>(' + Math.round(x.m) + ' mnt)</small></div>'; }).join('') + '</div>';
  }

  function paintSection() {
    var box = q('#cmtBody'), sum = q('#cmtSum');
    if (!box) return;
    if (!configured) {
      sum.innerHTML = '';
      box.innerHTML = '<div class="cm-empty">⚠️ Firebase belum dikonfigurasi. Isi <code>public/firebase-config.js</code> lalu deploy ulang (lihat README).</div>';
      return;
    }
    if (!authReady) { box.innerHTML = '<div class="cm-empty">Menghubungkan ke Firebase…</div>'; return; }
    if (!F) { sum.innerHTML = ''; box.innerHTML = '<div class="cm-empty cm-err">Firebase gagal dimuat (cek koneksi internet / firebase-config.js).</div>'; return; }
    if (lastErr) {
      var denied = lastErr.code === 'permission-denied';
      sum.innerHTML = '';
      box.innerHTML = denied && !user
        ? '<div class="cm-empty">Firestore Rules belum mengizinkan baca tanpa login. Masuk untuk melihat, atau izinkan baca publik di Rules. <button class="pri" data-act="login">🔐 Masuk</button></div>'
        : '<div class="cm-empty cm-err">Gagal memuat data: ' + esc(lastErr.code || lastErr.message || lastErr) + '</div>';
      return;
    }
    if (!ctx) return;
    var ev = events().map(function (e) { e.it = items.get(keyOf(ctx.mc, e.d, e.c)); return e; });
    var n = { all: ev.length, none: 0, open: 0, progress: 0, closed: 0 };
    ev.forEach(function (e) {
      if (!e.it || !e.it.entryCount) n.none++;
      else if (ST[e.it.status]) n[e.it.status]++;
    });
    sum.innerHTML =
      '<span class="chip"><b>' + n.all + '</b> kejadian</span>' +
      '<span class="chip"><b>' + n.none + '</b> belum ada catatan</span>' +
      '<span class="chip"><b>' + n.open + '</b> open</span>' +
      '<span class="chip"><b>' + n.progress + '</b> on progress</span>' +
      '<span class="chip"><b>' + n.closed + '</b> closed</span>';
    var rows = ev.filter(function (e) {
      if (filter === 'all') return true;
      if (filter === 'none') return !e.it || !e.it.entryCount;
      return e.it && e.it.status === filter;
    });
    var guest = user ? '' : '<div class="lg-note">👀 Mode lihat saja. <button class="pri" data-act="login">🔐 Masuk</button> untuk menambah atau mengubah problem &amp; action.</div>';
    if (!rows.length) { box.innerHTML = guest + '<div class="cm-empty">Tidak ada data untuk filter ini.</div>'; return; }
    box.innerHTML = guest + '<table class="cm-tbl"><thead><tr><th>Tanggal</th><th>TCODE</th><th>Menit</th><th>Laporan SPV</th><th>Status</th><th>Problem ➜ Action terakhir</th><th></th></tr></thead><tbody>' +
      rows.map(function (e) {
        var it = e.it, has = it && it.entryCount;
        var last = has
          ? '<div class="cmx-sum" title="' + esc(plainNote(parseNote(it.lastText, it.lastType))) + '">' + noteHtml(parseNote(it.lastText, it.lastType)) + '</div><small>' + esc(it.lastBy) + ' · ' + ago(ts(it.lastAt)) + '</small>'
          : '<span class="cm-none">—</span>';
        return '<tr><td>' + esc(fmtD(e.d)) + '</td><td><b>' + esc(e.c) + '</b></td><td>' + Math.round(e.m).toLocaleString('id-ID') + '</td>' +
          '<td class="cm-rp">' + spvList(e, 3) + '</td>' +
          '<td>' + (has ? (stChip(it.status) || '<span class="cm-none">–</span>') : '<span class="cm-none">–</span>') + '</td>' +
          '<td class="cm-last">' + last + '</td>' +
          '<td><button class="cm-open" data-d="' + e.d + '" data-c="' + esc(e.c) + '" data-m="' + Math.round(e.m) + '">' + (has ? '📝 ' + it.entryCount : '＋ Tambah') + '</button></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function paintAuth() {
    var b = q('#authBox');
    if (!b) return;
    if (!configured) { b.innerHTML = '<span class="au-warn" title="Isi public/firebase-config.js">⚠️ Firebase belum dikonfigurasi</span>'; return; }
    if (!authReady) { b.innerHTML = ''; return; }
    if (!F) { b.innerHTML = '<span class="au-warn">⚠️ Firebase gagal dimuat</span>'; return; }
    b.innerHTML = user
      ? '<span class="au-u" title="' + esc(user.email || '') + '">👤 ' + esc(nameOf(user)) + '</span><button data-act="logout">Keluar</button>'
      : '<button class="pri" data-act="login">🔐 Masuk</button>';
  }

  /* ---------- Modal login ---------- */
  function openLogin(msg) {
    var m = q('#cmLogin');
    if (!m) {
      m = document.createElement('div');
      m.id = 'cmLogin'; m.className = 'cm-ov'; m.hidden = true;
      m.innerHTML =
        '<div class="cm-box cm-sm" role="dialog" aria-modal="true" aria-label="Masuk">' +
        '<div class="cm-h"><div class="cm-t">Masuk</div><button type="button" data-act="closeLogin" aria-label="Tutup">✕</button></div>' +
        '<form id="cmLoginForm" class="cm-f">' +
        '<label>Email<input id="lgEmail" type="email" autocomplete="username" required></label>' +
        '<label>Password<input id="lgPw" type="password" autocomplete="current-password" required></label>' +
        '<div id="lgMsg" class="cm-msg"></div>' +
        '<button class="pri" type="submit" id="lgGo">Masuk</button>' +
        '<button type="button" data-act="google">Masuk dengan Google</button>' +
        '</form></div>';
      document.body.appendChild(m);
      q('#cmLoginForm').addEventListener('submit', doLogin);
    }
    q('#cmLogin #lgMsg').textContent = msg || '';
    document.body.appendChild(m);
    m.hidden = false;
    setTimeout(function () { q('#lgEmail').focus(); }, 30);
  }
  function closeLogin() { var m = q('#cmLogin'); if (m) m.hidden = true; }
  function authMsg(e) {
    var c = (e && e.code) || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'Email atau password salah.';
    if (/too-many-requests/.test(c)) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
    if (/popup-closed|cancelled-popup/.test(c)) return 'Jendela login ditutup.';
    if (/popup-blocked/.test(c)) return 'Popup diblokir browser. Izinkan popup lalu coba lagi.';
    if (/operation-not-allowed/.test(c)) return 'Metode login ini belum diaktifkan di Firebase Authentication.';
    if (/unauthorized-domain/.test(c)) return 'Domain ini belum terdaftar di Authentication → Settings → Authorized domains.';
    return (e && e.message) || 'Gagal masuk.';
  }
  function doLogin(ev) {
    ev.preventDefault();
    var b = q('#cmLogin #lgGo'); b.disabled = true; q('#cmLogin #lgMsg').textContent = '';
    F.Au.signInWithEmailAndPassword(F.auth, q('#lgEmail').value.trim(), q('#lgPw').value)
      .catch(function (e) { q('#cmLogin #lgMsg').textContent = authMsg(e); })
      .then(function () { b.disabled = false; });
  }
  function doGoogle() {
    q('#cmLogin #lgMsg').textContent = '';
    var C = window.Capacitor, FA = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.FirebaseAuthentication;
    if (FA) { /* aplikasi Android: login Google native (popup tidak jalan di WebView) */
      FA.signInWithGoogle({ skipNativeAuth: true }).then(function (r) {
        var t = r && r.credential && r.credential.idToken;
        if (!t) throw new Error('Token Google kosong.');
        return F.Au.signInWithCredential(F.auth, F.Au.GoogleAuthProvider.credential(t));
      }).catch(function (e) { if (!/cancel/i.test(String((e && e.message) || e))) q('#cmLogin #lgMsg').textContent = authMsg(e); });
      return;
    }
    F.Au.signInWithPopup(F.auth, new F.Au.GoogleAuthProvider())
      .catch(function (e) { q('#cmLogin #lgMsg').textContent = authMsg(e); });
  }

  /* ---------- Modal item (riwayat + form) ---------- */
  function buildModal() {
    var m = q('#cmModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'cmModal'; m.className = 'cm-ov'; m.hidden = true;
    m.innerHTML =
      '<div class="cm-box" role="dialog" aria-modal="true" aria-labelledby="cmTitle">' +
      '<div class="cm-h"><div><div class="cm-t" id="cmTitle"></div><div class="cm-s" id="cmSub"></div></div><button type="button" data-act="closeItem" aria-label="Tutup">✕</button></div>' +
      '<div id="cmGuest" class="cm-guest" hidden>👀 Mode lihat saja. <button class="pri" type="button" data-act="login">🔐 Masuk</button> untuk menambah atau mengubah problem &amp; action.</div>' +
      '<form id="cmForm" class="cm-f">' +
      '<div id="cmEditBar" class="cmx-editbar" hidden><span id="cmEditTxt"></span><button type="button" data-act="cancelEdit">Batal ubah</button></div>' +
      '<label class="cmx-fl"><b>⚠️ Problem</b><textarea id="cmProb" rows="3" maxlength="700" placeholder="Apa masalahnya? Tulis penyebab / temuan di lapangan…"></textarea></label>' +
      '<div class="cmx-ar cmx-form-ar" aria-hidden="true">↓</div>' +
      '<label class="cmx-fl"><b>🛠️ Action</b><textarea id="cmAct" rows="3" maxlength="700" placeholder="Tindakan apa yang dilakukan / akan dilakukan?"></textarea></label>' +
      '<div class="cm-row" id="cmActRow"><label>PIC<input id="cmPic" maxlength="60" placeholder="Nama penanggung jawab"></label><label>Target selesai<input id="cmDue" type="date"></label></div>' +
      '<label>Status<select id="cmSt"><option value="">Tidak diubah</option><option value="open">Open</option><option value="progress">On progress</option><option value="closed">Closed</option></select></label>' +
      '<div id="cmMsg" class="cm-msg"></div>' +
      '<button class="pri" type="submit" id="cmSend">Kirim</button>' +
      '</form>' +
      '<div class="cm-hist"><h3>Riwayat <span id="cmCnt"></span></h3><div id="cmList"></div></div></div>';
    document.body.appendChild(m);
    q('#cmForm').addEventListener('submit', submit);
    return m;
  }

  var editTarget = null;
  function applyModalAuth() {
    var m = q('#cmModal');
    if (!m || m.hidden) return;
    q('#cmGuest').hidden = !!user;
    q('#cmForm').hidden = !user;
    renderEntries(entriesList);
  }
  function cancelEdit() {
    editTarget = null;
    var bar = q('#cmEditBar');
    if (!bar) return;
    bar.hidden = true;
    q('#cmSend').textContent = 'Kirim';
    q('#cmProb').value = ''; q('#cmAct').value = ''; q('#cmPic').value = ''; q('#cmDue').value = '';
    q('#cmSt').value = defStatus(); q('#cmMsg').textContent = ''; q('#cmMsg').className = 'cm-msg';
  }
  function startEdit(id) {
    if (!user) { openLogin('Masuk untuk mengubah problem &amp; action.'); return; }
    var e = entriesList.filter(function (x) { return x.id === id; })[0];
    if (!e || e.deleted) return;
    var n = parseNote(e.text, e.type);
    editTarget = id;
    q('#cmProb').value = n.p; q('#cmAct').value = n.a; q('#cmPic').value = e.pic || ''; q('#cmDue').value = e.due || '';
    q('#cmSt').value = e.status || '';
    q('#cmEditTxt').textContent = '✏️ Mengubah catatan ' + (e.byName || '') + ' · ' + fmtTs(ts(e.at));
    q('#cmEditBar').hidden = false;
    q('#cmSend').textContent = 'Simpan perubahan';
    q('#cmMsg').textContent = ''; q('#cmMsg').className = 'cm-msg';
    var box = q('#cmModal .cm-box'); if (box) box.scrollTop = 0;
    setTimeout(function () { q('#cmProb').focus(); }, 30);
  }

  function defStatus() {   // item baru -> Open; item yang sudah punya status -> tidak diubah
    return (cur && (items.get(cur.id) || {}).status) ? '' : 'open';
  }

  function openItem(d, c, m) {
    if (!configured) { alert('Firebase belum dikonfigurasi. Isi public/firebase-config.js (lihat README).'); return; }
    if (!ctx) return;
    cur = { d: d, c: c, m: m, mc: ctx.mc, id: keyOf(ctx.mc, d, c) };
    entriesList = []; showDeleted = false; editTarget = null;
    var el = buildModal();
    q('#cmTitle').textContent = 'Mesin ' + cur.mc + ' · ' + c;
    q('#cmSub').innerHTML = esc(fmtD(d) + ' · ' + Number(m).toLocaleString('id-ID') + ' menit unplanned downtime') + spvBox(d, c);
    q('#cmProb').value = ''; q('#cmAct').value = ''; q('#cmPic').value = ''; q('#cmDue').value = ''; q('#cmSt').value = defStatus(); q('#cmMsg').textContent = '';
    q('#cmList').innerHTML = '<div class="cm-empty">Memuat riwayat…</div>'; q('#cmCnt').textContent = '';
    q('#cmEditBar').hidden = true; q('#cmSend').textContent = 'Kirim';
    el.hidden = false; document.body.classList.add('cm-lock');
    q('#cmGuest').hidden = !!user; q('#cmForm').hidden = !user;
    if (unsubEntries) unsubEntries();
    var S = F.S;
    unsubEntries = S.onSnapshot(
      S.query(S.collection(F.db, 'dt_items', cur.id, 'entries'), S.orderBy('at', 'desc')),
      function (snap) {
        var arr = [];
        snap.forEach(function (x) { var o = x.data({ serverTimestamps: 'estimate' }); o.id = x.id; arr.push(o); });
        renderEntries(arr);
      },
      function (e) { q('#cmList').innerHTML = '<div class="cm-empty cm-err">Gagal memuat riwayat: ' + esc(e.code || e.message) + '</div>'; }
    );
    if (user) setTimeout(function () { q('#cmProb').focus(); }, 30);
  }

  function closeItem() {
    var m = q('#cmModal'); if (m) m.hidden = true;
    closeDel();
    document.body.classList.remove('cm-lock');
    if (unsubEntries) { unsubEntries(); unsubEntries = null; }
    editTarget = null; cur = null;
  }

  function editHistory(e) {
    var arr = (e.edits || []).slice().sort(function (x, y) { return (y.at || 0) - (x.at || 0); });
    if (!arr.length) return '';
    var last = arr[0];
    return '<details class="cmx-eh"><summary>✏️ Diubah ' + arr.length + '× · terakhir oleh <b>' + esc(last.by) + '</b> · ' + esc(fmtTs(new Date(last.at))) + '</summary>' +
      arr.map(function (r) {
        var before = parseNote(r.pText, 'action');
        return '<div class="cmx-ev"><div class="meta">Diubah oleh <b>' + esc(r.by) + '</b> · ' + esc(fmtTs(new Date(r.at))) + ' — versi sebelumnya:</div>' +
          '<div class="cmx-sum">' + noteHtml(before) + '</div>' +
          (r.pPic ? '<div class="meta">PIC: <b>' + esc(r.pPic) + '</b>' + (r.pDue ? ' · Target: <b>' + esc(fmtDue(r.pDue)) + '</b>' : '') + '</div>' : '') + '</div>';
      }).join('') + '</details>';
  }

  function entryCard(e) {
    var t = ts(e.at), n = parseNote(e.text, e.type), gone = !!e.deleted;
    var tag = n.p && n.a ? '⚠️ Problem ➜ 🛠️ Action' : (n.a ? '🛠️ Action' : '⚠️ Problem');
    var btns = (gone || !user) ? '' :
      '<span class="cmx-btns"><button type="button" class="cm-del cm-edit" data-act="editEntry" data-id="' + esc(e.id) + '" title="Ubah" aria-label="Ubah catatan">✏️</button>' +
      '<button type="button" class="cm-del" data-act="delEntry" data-id="' + esc(e.id) + '" title="Hapus (perlu password)" aria-label="Hapus catatan">🗑️</button></span>';
    return '<article class="cm-e ' + (n.a ? 'act' : 'cmt') + (gone ? ' gone' : '') + '">' +
      '<div class="eh"><span class="tag">' + tag + '</span>' + (gone ? '<span class="cs bad">Dihapus</span>' : stChip(e.status)) +
      '<span class="who">' + esc(e.byName) + '</span><time title="' + esc(fmtTs(t)) + '">' + esc(fmtTs(t)) + '</time>' + btns + '</div>' +
      '<div class="cmx-sum">' + noteHtml(n) + '</div>' +
      (e.pic ? '<div class="meta">PIC: <b>' + esc(e.pic) + '</b>' + (e.due ? ' · Target: <b>' + esc(fmtDue(e.due)) + '</b>' : '') + '</div>' : '') +
      editHistory(e) +
      (gone ? '<div class="meta">Dihapus oleh <b>' + esc(e.deletedBy) + '</b> · ' + esc(fmtTs(ts(e.deletedAt))) + '</div>' : '') +
      '</article>';
  }

  function renderEntries(arr) {
    entriesList = arr;
    var act = arr.filter(function (e) { return !e.deleted; }), gone = arr.filter(function (e) { return e.deleted; });
    q('#cmCnt').textContent = act.length ? '(' + act.length + ')' : '';
    var html = act.length ? act.map(entryCard).join('') : '<div class="cm-empty">Belum ada catatan. Jadilah yang pertama menambahkan.</div>';
    if (gone.length) {
      html += '<button type="button" class="cm-tg" data-act="toggleDel">' + (showDeleted ? 'Sembunyikan' : 'Tampilkan') + ' catatan terhapus (' + gone.length + ')</button>';
      if (showDeleted) html += gone.map(entryCard).join('');
    }
    q('#cmList').innerHTML = html;
  }

  /* ---------- Hapus catatan (soft-delete, wajib password) ---------- */
  function openDel(id) {
    var e = entriesList.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    delTarget = id;
    var m = q('#cmDel');
    if (!m) {
      m = document.createElement('div');
      m.id = 'cmDel'; m.className = 'cm-ov'; m.hidden = true;
      m.innerHTML =
        '<div class="cm-box cm-sm" role="dialog" aria-modal="true" aria-label="Hapus catatan">' +
        '<div class="cm-h"><div class="cm-t">Hapus catatan?</div><button type="button" data-act="closeDel" aria-label="Tutup">✕</button></div>' +
        '<div id="dlSnip" class="cm-snip"></div>' +
        '<form id="cmDelForm" class="cm-f">' +
        '<label>Password hapus<input id="dlPw" type="password" autocomplete="off" required></label>' +
        '<div id="dlMsg" class="cm-msg"></div>' +
        '<button type="submit" id="dlGo" class="cm-danger">Hapus</button>' +
        '<button type="button" data-act="closeDel">Batal</button>' +
        '</form></div>';
      document.body.appendChild(m);
      q('#cmDelForm').addEventListener('submit', doDelete);
    }
    q('#dlSnip').textContent = plainNote(parseNote(e.text, e.type));
    q('#dlPw').value = ''; q('#dlMsg').textContent = ''; q('#dlMsg').className = 'cm-msg';
    m.hidden = false;
    setTimeout(function () { q('#dlPw').focus(); }, 30);
  }
  function closeDel() { var m = q('#cmDel'); if (m) m.hidden = true; delTarget = null; }

  function doDelete(ev) {
    ev.preventDefault();
    if (!F || !user || !cur || !delTarget) return;
    var pw = q('#dlPw').value, msg = q('#dlMsg'), btn = q('#dlGo');
    if (!pw) { msg.className = 'cm-msg m-err'; msg.textContent = 'Masukkan password.'; return; }
    btn.disabled = true; msg.className = 'cm-msg'; msg.textContent = '';
    var S = F.S, id = delTarget;
    var rest = entriesList.filter(function (x) { return !x.deleted && x.id !== id; });
    var last = rest[0] || null, stx = '';
    for (var i = 0; i < rest.length; i++) { if (rest[i].status) { stx = rest[i].status; break; } }
    var b = S.writeBatch(F.db);
    // Password diverifikasi oleh Firestore Rules (tidak ada di kode browser)
    b.set(S.doc(F.db, 'delete_requests', id), { pw: pw, uid: user.uid, at: S.serverTimestamp() });
    b.update(S.doc(F.db, 'dt_items', cur.id, 'entries', id), {
      deleted: true, deletedBy: nameOf(user), deletedByUid: user.uid, deletedAt: S.serverTimestamp()
    });
    b.set(S.doc(F.db, 'dt_items', cur.id), {
      entryCount: S.increment(-1), status: stx,
      lastText: last ? compactText(last.text, last.type) : '', lastType: last ? last.type : '',
      lastBy: last ? last.byName : '', lastAt: last ? (last.at || null) : null
    }, { merge: true });
    b.commit().then(function () { closeDel(); })
      .catch(function (e) {
        console.error(e);
        msg.className = 'cm-msg m-err';
        msg.textContent = e.code === 'permission-denied' ? 'Password salah.' : 'Gagal menghapus: ' + (e.code || e.message);
      }).then(function () { btn.disabled = false; });
  }

  /* ---------- Ubah catatan (login wajib; versi lama + siapa & kapan tersimpan di field `edits`) ---------- */
  function doEdit(text, pic, due, st) {
    var msg = q('#cmMsg'), btn = q('#cmSend');
    var e = entriesList.filter(function (x) { return x.id === editTarget; })[0];
    if (!e || e.deleted) { msg.className = 'cm-msg m-err'; msg.textContent = 'Catatan tidak ditemukan / sudah dihapus.'; return; }
    if (text === e.text && pic === (e.pic || '') && due === (e.due || '') && st === (e.status || '')) {
      msg.className = 'cm-msg m-err'; msg.textContent = 'Tidak ada perubahan.'; return;
    }
    btn.disabled = true; msg.className = 'cm-msg'; msg.textContent = '';
    var S = F.S, by = nameOf(user), id = editTarget;
    var rec = {
      by: by, email: user.email || '', uid: user.uid, at: Date.now(),
      text: text, pic: pic, due: due, st: st,
      pText: e.text || '', pPic: e.pic || '', pDue: e.due || '', pSt: e.status || ''
    };
    var entryRef = S.doc(F.db, 'dt_items', cur.id, 'entries', id), itemRef = S.doc(F.db, 'dt_items', cur.id);
    var now = entriesList.filter(function (x) { return !x.deleted; }).map(function (x) {
      return x.id === id ? Object.assign({}, x, { text: text, type: 'action', status: st }) : x;
    });
    var stx = '';
    for (var i = 0; i < now.length; i++) { if (now[i].status) { stx = now[i].status; break; } }
    // Langkah 1: ubah catatan. Langkah 2: perbarui ringkasan di tabel (dipisah supaya jelas mana yang ditolak Rules)
    S.updateDoc(entryRef, {
      type: 'action', text: text, pic: pic, due: due, status: st,
      editedBy: by, editedByUid: user.uid, editedAt: S.serverTimestamp(),
      editCount: S.increment(1), edits: S.arrayUnion(rec)
    }).then(function () {
      return S.setDoc(itemRef, {
        status: stx, lastText: now[0] ? compactText(now[0].text, now[0].type) : '', lastType: now[0] ? now[0].type : ''
      }, { merge: true }).then(function () { return null; }, function (er2) { console.error(er2); return er2; });
    }).then(function (sumErr) {
      cancelEdit();
      if (sumErr) {
        msg.className = 'cm-msg m-err';
        msg.textContent = 'Catatan tersimpan, tetapi ringkasan di tabel belum ter-update (' + (sumErr.code || sumErr.message) + ' pada dt_items). Cek rule tulis dt_items.';
      } else { msg.className = 'cm-msg m-ok'; msg.textContent = '✓ Perubahan tersimpan.'; }
    }).catch(function (er) {
      console.error(er);
      msg.className = 'cm-msg m-err';
      msg.textContent = er.code === 'permission-denied'
        ? 'Ditolak Firestore: rule UPDATE pada dt_items/…/entries belum aktif atau tidak cocok (pastikan sudah di-Publish, dan field yang diubah ada di daftar hasOnly).'
        : 'Gagal menyimpan perubahan: ' + (er.code || er.message);
    }).then(function () { btn.disabled = false; });
  }

  function submit(ev) {
    ev.preventDefault();
    if (!F || !user || !cur) return;
    var prob = q('#cmProb').value.trim(), act = q('#cmAct').value.trim();
    var pic = q('#cmPic').value.trim(), due = q('#cmDue').value, st = q('#cmSt').value;
    var msg = q('#cmMsg');
    if (prob.length < 2) { msg.className = 'cm-msg m-err'; msg.textContent = 'Isi Problem terlebih dahulu.'; return; }
    if (act.length < 2) { msg.className = 'cm-msg m-err'; msg.textContent = 'Isi Action terlebih dahulu.'; return; }
    if (!pic) { msg.className = 'cm-msg m-err'; msg.textContent = 'Isi PIC untuk action.'; return; }
    var text = packNote(prob, act), type = 'action';
    if (editTarget) { doEdit(text, pic, due, st); return; }
    var btn = q('#cmSend'); btn.disabled = true; msg.className = 'cm-msg'; msg.textContent = '';
    var S = F.S, ref = S.doc(F.db, 'dt_items', cur.id), er = S.doc(S.collection(ref, 'entries'));
    var by = nameOf(user);
    var entry = {
      type: type, text: text, pic: pic, due: due,
      status: st, uid: user.uid, byName: by, byEmail: user.email || '', at: S.serverTimestamp()
    };
    var item = {
      mc: cur.mc, date: iso(cur.d), tcode: cur.c, minutes: cur.m,
      entryCount: S.increment(1), lastText: compactText(text, type), lastType: type, lastBy: by, lastAt: S.serverTimestamp()
    };
    if (st) item.status = st;
    var b = S.writeBatch(F.db);
    b.set(ref, item, { merge: true });
    b.set(er, entry);
    b.commit().then(function () {
      q('#cmProb').value = ''; q('#cmAct').value = ''; q('#cmPic').value = ''; q('#cmDue').value = '';
      q('#cmSt').value = defStatus();
      msg.className = 'cm-msg m-ok'; msg.textContent = '✓ Tersimpan.';
    }).catch(function (e) {
      console.error(e);
      msg.className = 'cm-msg m-err';
      msg.textContent = e.code === 'permission-denied' ? 'Tidak punya izin menyimpan (cek Firestore Rules / akun).' : 'Gagal menyimpan: ' + (e.code || e.message);
    }).then(function () { btn.disabled = false; });
  }

  /* ---------- Event delegation ---------- */

  /* ---------- Log aktivitas (siapa mengisi / menghapus) — wajib password ---------- */
  function logKind() {
    if (!configured) return 'nc';
    if (!authReady) return 'wait';
    if (!F) return 'err';
    if (!user) return 'nu';
    return lg.open ? 'open' : 'locked';
  }
  function paintLog() {
    var box = q('#logBody');
    if (!box) return;
    if (!user && lg.open) lockLog(true);
    var k = logKind();
    if (box.dataset.k !== k) {
      box.dataset.k = k;
      if (k === 'nc') box.innerHTML = '<div class="cm-empty">⚠️ Firebase belum dikonfigurasi.</div>';
      else if (k === 'wait') box.innerHTML = '<div class="cm-empty">Menghubungkan ke Firebase…</div>';
      else if (k === 'err') box.innerHTML = '<div class="cm-empty cm-err">Firebase gagal dimuat.</div>';
      else if (k === 'nu') box.innerHTML = '<div class="cm-empty">Masuk terlebih dahulu untuk membuka log. <button class="pri" data-act="login">🔐 Masuk</button></div>';
      else if (k === 'locked') {
        box.innerHTML = '<form id="lgForm" class="cm-f lg-lock"><p>🔒 Log aktivitas dilindungi password (sama dengan password hapus problem / action).</p>' +
          '<label>Password<input id="lgPwIn" type="password" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>' +
          '<label class="lg-show"><input type="checkbox" id="lgShow"> Tampilkan password</label>' +
          '<div id="lkMsg" class="cm-msg"></div><button class="pri" type="submit" id="lkGo">🔓 Buka log</button></form>';
      } else {
        box.innerHTML =
          '<div class="lg-bar">' +
          '<label>Cakupan<select id="lgScope"><option value="mc">Mesin ini</option><option value="all">Semua mesin</option></select></label>' +
          '<label>Aksi<select id="lgAct"><option value="all">Semua</option><option value="add">Diisi</option><option value="edit">Diubah</option><option value="del">Dihapus</option></select></label>' +
          '<label>Orang<select id="lgWho"><option value="">Semua</option></select></label>' +
          '<label>Rentang<select id="lgSpan"><option value="all">Semua waktu</option><option value="7">7 hari terakhir</option><option value="30">30 hari terakhir</option></select></label>' +
          '<label>Cari<input id="lgQ" type="search" placeholder="nama / TCODE / isi…"></label>' +
          '<span class="lg-sp"></span>' +
          '<button type="button" data-act="logRefresh">↻ Muat ulang</button>' +
          '<button type="button" data-act="logXls">⬇ Excel</button>' +
          '<button type="button" data-act="logLock">🔒 Kunci</button></div>' +
          '<div id="lgSum" class="chips"></div><div id="lgRek"></div><div id="lgTbl" class="sc"></div>';
        q('#lgScope').value = lg.scope; q('#lgAct').value = lg.act; q('#lgSpan').value = lg.span; q('#lgQ').value = lg.q;
      }
    }
    if (k === 'open') paintLogRows();
  }

  function armIdle() {
    clearTimeout(lg.timer);
    lg.timer = setTimeout(function () { lockLog(); }, 10 * 60 * 1000);
  }
  function lockLog(silent) {
    clearTimeout(lg.timer);
    lg.open = false; lg.rows = []; lg.loading = false; lg.err = ''; lg.who = ''; lg.q = ''; lg.limit = 50; lg.mc = null;
    if (!silent) paintLog();
  }

  function unlockLog() {
    if (!F || !user) return;
    var pw = q('#lgPwIn').value, msg = q('#lkMsg'), btn = q('#lkGo');
    if (!pw) { msg.className = 'cm-msg m-err'; msg.textContent = 'Masukkan password.'; return; }
    btn.disabled = true; msg.className = 'cm-msg'; msg.textContent = '';
    var S = F.S, ref = S.doc(S.collection(F.db, 'delete_requests'));   // id acak; hanya bisa dibuat bila password benar
    // Password diverifikasi oleh Firestore Rules (adminPw), tidak ada di kode browser
    S.setDoc(ref, { pw: pw, uid: user.uid, at: S.serverTimestamp() }).then(function () {
      lg.open = true; lg.rows = []; lg.err = '';
      armIdle(); paintLog(); loadLog();
    }).catch(function (e) {
      console.error(e);
      msg.className = 'cm-msg m-err';
      msg.textContent = e.code === 'permission-denied'
        ? 'Password salah.'
        : 'Gagal membuka log: ' + (e.code || e.message);
    }).then(function () { btn.disabled = false; });
  }

  function addLogRows(rows, it, eid, e) {
    var parts = String(it.id || '').split('_');
    var n = parseNote(e.text, e.type);
    var base = {
      mc: it.mc != null ? it.mc : parts[0], date: it.date || parts[1] || '', tcode: it.tcode || parts.slice(2).join('_'),
      min: it.minutes, p: n.p, a: n.a, pic: e.pic || '', due: e.due || '', st: e.status || ''
    };
    rows.push(Object.assign({}, base, { act: 'add', t: ts(e.at), by: e.byName || '?', email: e.byEmail || '' }));
    (e.edits || []).forEach(function (r) {
      var nn = parseNote(r.text, 'action');
      rows.push(Object.assign({}, base, { act: 'edit', t: new Date(r.at), by: r.by || '?', email: r.email || '', p: nn.p, a: nn.a, pic: r.pic || '', due: r.due || '', st: r.st || '' }));
    });
    if (e.deleted) rows.push(Object.assign({}, base, { act: 'del', t: ts(e.deletedAt), by: e.deletedBy || '?', email: '' }));
  }

  function loadLog() {
    if (!F || !user || !lg.open) return;
    var S = F.S, scope = lg.scope;
    lg.loading = true; lg.err = ''; lg.rows = []; lg.mc = ctx ? ctx.mc : null;
    paintLogRows();
    var itemsP = scope === 'all'
      ? S.getDocs(S.collection(F.db, 'dt_items')).then(function (sn) { var a = []; sn.forEach(function (d) { var o = d.data(); o.id = d.id; a.push(o); }); return a; })
      : Promise.resolve(Array.from(items.values()));
    itemsP.then(function (list) {
      var rows = [], i = 0;
      function worker() {
        if (i >= list.length) return Promise.resolve();
        var it = list[i++];
        return S.getDocs(S.collection(F.db, 'dt_items', it.id, 'entries')).then(function (sn) {
          sn.forEach(function (x) { addLogRows(rows, it, x.id, x.data({ serverTimestamps: 'estimate' })); });
        }).then(worker);
      }
      var ws = []; for (var k = 0; k < 6; k++) ws.push(worker());
      return Promise.all(ws).then(function () { return rows; });
    }).then(function (rows) {
      rows.sort(function (a, b) { return (b.t ? b.t.getTime() : 0) - (a.t ? a.t.getTime() : 0); });
      lg.rows = rows; lg.at = new Date(); lg.loading = false;
      if (lg.open) paintLogRows();
    }).catch(function (e) {
      console.error(e);
      lg.loading = false; lg.err = e.code || e.message || String(e);
      if (lg.open) paintLogRows();
    });
  }

  function logSpanOk(r) {
    if (lg.span === 'all') return true;
    return !!(r.t && Date.now() - r.t.getTime() <= (+lg.span) * 864e5);
  }
  function logFiltered() {
    var qq = lg.q.trim().toLowerCase();
    return lg.rows.filter(function (r) {
      if (lg.act !== 'all' && r.act !== lg.act) return false;
      if (lg.who && r.by !== lg.who) return false;
      if (!logSpanOk(r)) return false;
      if (qq && (r.by + ' ' + r.email + ' ' + r.tcode + ' ' + r.p + ' ' + r.a + ' ' + r.pic).toLowerCase().indexOf(qq) < 0) return false;
      return true;
    });
  }

  function paintLogRows() {
    var tb = q('#lgTbl'), sm = q('#lgSum'), rk = q('#lgRek');
    if (!tb) return;
    if (lg.loading) { sm.innerHTML = ''; rk.innerHTML = ''; tb.innerHTML = '<div class="cm-empty">Memuat log…</div>'; return; }
    if (lg.err) {
      sm.innerHTML = ''; rk.innerHTML = '';
      tb.innerHTML = '<div class="cm-empty cm-err">Gagal memuat log: ' + esc(lg.err) + '</div>'; return;
    }
    // daftar orang
    var names = {}, i;
    lg.rows.forEach(function (r) { names[r.by] = 1; });
    var sel = q('#lgWho'), list = Object.keys(names).sort();
    if (lg.who && !names[lg.who]) lg.who = '';
    sel.innerHTML = '<option value="">Semua</option>' + list.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
    sel.value = lg.who;

    var rows = logFiltered();
    var nAdd = 0, nEdit = 0, nDel = 0;
    rows.forEach(function (r) { if (r.act === 'add') nAdd++; else if (r.act === 'edit') nEdit++; else nDel++; });
    sm.innerHTML =
      '<span class="chip"><b>' + nAdd + '</b> diisi</span><span class="chip"><b>' + nEdit + '</b> diubah</span><span class="chip"><b>' + nDel + '</b> dihapus</span>' +
      '<span class="chip"><b>' + rows.length + '</b> aktivitas</span>' +
      '<span class="chip">' + (lg.scope === 'all' ? 'Semua mesin' : 'Mesin ' + esc(lg.mc)) + '</span>' +
      (lg.at ? '<span class="chip">dimuat ' + esc(fmtTs(lg.at)) + '</span>' : '');

    // rekap per orang (mengikuti rentang & pencarian, tidak mengikuti filter aksi/orang)
    var rec = {};
    lg.rows.forEach(function (r) {
      if (!logSpanOk(r)) return;
      var o = rec[r.by] || (rec[r.by] = { add: 0, edit: 0, del: 0, last: null });
      if (r.act === 'add') o.add++; else if (r.act === 'edit') o.edit++; else o.del++;
      if (r.t && (!o.last || r.t > o.last)) o.last = r.t;
    });
    var rn = Object.keys(rec).sort(function (a, b) { return (rec[b].add + rec[b].edit + rec[b].del) - (rec[a].add + rec[a].edit + rec[a].del); });
    rk.innerHTML = rn.length
      ? '<div class="lg-h">Rekap per orang</div><div class="sc lg-rek"><table class="cm-tbl"><thead><tr><th>Nama</th><th>Mengisi</th><th>Mengubah</th><th>Menghapus</th><th>Terakhir aktif</th></tr></thead><tbody>' +
        rn.map(function (n) { var o = rec[n]; return '<tr><td><b>' + esc(n) + '</b></td><td>' + o.add + '</td><td>' + o.edit + '</td><td>' + o.del + '</td><td>' + esc(fmtTs(o.last)) + '</td></tr>'; }).join('') +
        '</tbody></table></div><div class="lg-h">Riwayat aktivitas</div>'
      : '';

    if (!rows.length) { tb.innerHTML = '<div class="cm-empty">Belum ada aktivitas untuk filter ini.</div>'; return; }
    var shown = rows.slice(0, lg.limit);
    tb.innerHTML = '<table class="cm-tbl"><thead><tr><th>Waktu</th><th>Aksi</th><th>Oleh</th><th>Mesin</th><th>Kejadian</th><th>Problem ➜ Action</th><th>PIC</th></tr></thead><tbody>' +
      shown.map(function (r) {
        return '<tr class="lg-' + r.act + '"><td class="lg-t">' + esc(fmtTs(r.t)) + '</td>' +
          '<td><span class="cs ' + (r.act === 'del' ? 'bad' : r.act === 'edit' ? 'warn' : 'ok') + '">' + (r.act === 'add' ? '✍️ Diisi' : r.act === 'edit' ? '✏️ Diubah' : '🗑️ Dihapus') + '</span></td>' +
          '<td class="lg-w"><b>' + esc(r.by) + '</b>' + (r.email ? '<small>' + esc(r.email) + '</small>' : '') + '</td>' +
          '<td>' + esc(r.mc) + '</td>' +
          '<td class="lg-t">' + esc(fmtDue(r.date)) + ' · <b>' + esc(r.tcode) + '</b>' + (r.min ? ' · ' + Math.round(r.min) + ' mnt' : '') + '</td>' +
          '<td class="lg-n"><div class="cmx-sum">' + noteHtml({ p: r.p, a: r.a }) + '</div></td>' +
          '<td>' + esc(r.pic || '—') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (rows.length > shown.length ? '<button type="button" class="lg-more" data-act="logMore">Tampilkan lebih banyak (' + (rows.length - shown.length) + ' lagi)</button>' : '');
  }

  function exportLog() {
    var rows = logFiltered();
    if (!rows.length) return;
    var data = rows.map(function (r) {
      return {
        'Waktu': fmtTs(r.t), 'Aksi': r.act === 'add' ? 'Diisi' : r.act === 'edit' ? 'Diubah' : 'Dihapus', 'Oleh': r.by, 'Email': r.email,
        'Mesin': r.mc, 'Tanggal kejadian': r.date, 'TCODE': r.tcode, 'Menit': r.min == null ? '' : Math.round(r.min),
        'Problem': r.p, 'Action': r.a, 'PIC': r.pic, 'Target selesai': r.due, 'Status': r.st
      };
    });
    var d = new Date(), stamp = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    if (window.XLSX) {
      var ws = XLSX.utils.json_to_sheet(data), wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Log');
      XLSX.writeFile(wb, 'log-problem-action-' + stamp + '.xlsx');
    } else {
      var cols = Object.keys(data[0]);
      var csv = [cols.join(',')].concat(data.map(function (o) {
        return cols.map(function (c) { return '"' + String(o[c] == null ? '' : o[c]).replace(/"/g, '""') + '"'; }).join(',');
      })).join('\n');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
      a.download = 'log-problem-action-' + stamp + '.csv'; a.click();
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    var cell = t.closest && t.closest('td.cm');
    if (cell) { openItem(+cell.dataset.d, cell.dataset.c, +cell.dataset.m); return; }
    var op = t.closest && t.closest('button.cm-open');
    if (op) { openItem(+op.dataset.d, op.dataset.c, +op.dataset.m); return; }
    var a = t.closest && t.closest('[data-act]');
    if (a) {
      var act = a.dataset.act;
      if (act === 'login') openLogin();
      else if (act === 'logout') F.Au.signOut(F.auth);
      else if (act === 'closeLogin') { pending = null; closeLogin(); }
      else if (act === 'closeItem') closeItem();
      else if (act === 'closeDel') closeDel();
      else if (act === 'delEntry') { if (user) openDel(a.dataset.id); else openLogin('Masuk untuk menghapus problem &amp; action.'); }
      else if (act === 'editEntry') startEdit(a.dataset.id);
      else if (act === 'cancelEdit') cancelEdit();
      else if (act === 'toggleDel') { showDeleted = !showDeleted; renderEntries(entriesList); }
      else if (act === 'google') doGoogle();
      else if (act === 'logLock') lockLog();
      else if (act === 'logRefresh') { armIdle(); loadLog(); }
      else if (act === 'logMore') { lg.limit += 50; armIdle(); paintLogRows(); }
      else if (act === 'logXls') { armIdle(); exportLog(); }
      return;
    }
    if (t.classList && t.classList.contains('cm-ov')) {
      if (t.id === 'cmModal') closeItem(); else if (t.id === 'cmDel') closeDel(); else { pending = null; closeLogin(); }
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var l = q('#cmLogin'), m = q('#cmModal'), dm = q('#cmDel');
    if (dm && !dm.hidden) closeDel();
    else if (l && !l.hidden) { pending = null; closeLogin(); }
    else if (m && !m.hidden) closeItem();
  });
  document.addEventListener('change', function (e) {
    var id = e.target && e.target.id;
    if (id === 'cmFilter') { filter = e.target.value; paintSection(); }
    else if (id === 'lgScope') { lg.scope = e.target.value; lg.who = ''; armIdle(); loadLog(); }
    else if (id === 'lgAct') { lg.act = e.target.value; lg.limit = 50; armIdle(); paintLogRows(); }
    else if (id === 'lgWho') { lg.who = e.target.value; lg.limit = 50; armIdle(); paintLogRows(); }
    else if (id === 'lgSpan') { lg.span = e.target.value; lg.limit = 50; armIdle(); paintLogRows(); }
  });
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'lgQ') { lg.q = e.target.value; lg.limit = 50; armIdle(); paintLogRows(); }
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'lgShow') { var i = q('#lgPwIn'); if (i) i.type = e.target.checked ? 'text' : 'password'; }
  });
  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'lgForm') { e.preventDefault(); unlockLog(); }
  });

  /* Data untuk laporan: problem ➜ action tiap (hari, TCODE). Hasil null = tidak bisa dimuat. */
  function reportData(list) {
    if (!F || !ctx || lastErr) return Promise.resolve(null);
    var S = F.S, out = {}, i = 0;
    var todo = list.filter(function (x) { var it = items.get(keyOf(ctx.mc, x.d, x.c)); return it && it.entryCount > 0; });
    function worker() {
      if (i >= todo.length) return Promise.resolve();
      var x = todo[i++], id = keyOf(ctx.mc, x.d, x.c), it = items.get(id);
      return S.getDocs(S.collection(F.db, 'dt_items', id, 'entries')).then(function (sn) {
        var arr = [];
        sn.forEach(function (d) {
          var e = d.data({ serverTimestamps: 'estimate' });
          if (e.deleted) return;
          var n = parseNote(e.text, e.type), t = ts(e.at);
          arr.push({ p: n.p, a: n.a, pic: e.pic || '', due: e.due || '', st: e.status || '', by: e.byName || '', at: t ? t.getTime() : 0 });
        });
        arr.sort(function (a, b) { return b.at - a.at; });
        out[x.d + '|' + x.c] = { st: it.status || '', list: arr };
      }).then(worker);
    }
    var ws = []; for (var k = 0; k < 5; k++) ws.push(worker());
    return Promise.all(ws).then(function () { return out; }).catch(function (e) { console.warn(e); return null; });
  }

  /* Seperti reportData, tetapi untuk mesin mana pun (tidak bergantung pada mesin yang sedang dipilih di dashboard).
     Dipakai "Generate laporan" mode sterilizer: tiap mesin diambil problem ➜ action-nya sendiri. null = gagal dimuat. */
  function reportFor(mc, list) {
    if (!F) return Promise.resolve(null);
    if (!list || !list.length) return Promise.resolve({});
    var S = F.S, out = {}, i = 0;
    return S.getDocs(S.query(S.collection(F.db, 'dt_items'), S.where('mc', '==', mc))).then(function (sn) {
      var m = {};
      sn.forEach(function (d) { var o = d.data(); o.id = d.id; m[d.id] = o; });
      var todo = list.filter(function (x) { var it = m[keyOf(mc, x.d, x.c)]; return it && it.entryCount > 0; });
      function worker() {
        if (i >= todo.length) return Promise.resolve();
        var x = todo[i++], id = keyOf(mc, x.d, x.c), it = m[id];
        return S.getDocs(S.collection(F.db, 'dt_items', id, 'entries')).then(function (es) {
          var arr = [];
          es.forEach(function (d) {
            var e = d.data({ serverTimestamps: 'estimate' });
            if (e.deleted) return;
            var n = parseNote(e.text, e.type), t = ts(e.at);
            arr.push({ p: n.p, a: n.a, pic: e.pic || '', due: e.due || '', st: e.status || '', by: e.byName || '', at: t ? t.getTime() : 0 });
          });
          arr.sort(function (a, b) { return b.at - a.at; });
          out[x.d + '|' + x.c] = { st: it.status || '', list: arr };
        }).then(worker);
      }
      var ws = []; for (var k = 0; k < 5; k++) ws.push(worker());
      return Promise.all(ws).then(function () { return out; });
    }).catch(function (e) { console.warn(e); return null; });
  }

  window.CMT = { update: update, report: reportData, reportFor: reportFor, fb: function () { return { F: F, user: user }; }, login: function () { openLogin(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();