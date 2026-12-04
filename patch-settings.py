#!/usr/bin/env python3
"""Patch index.html: panel Pengaturan (login di Akun) untuk menu samping DMS.
Pakai: python3 patch-settings.py www/index.html
Gagal (exit 1) bila ada bagian yang tidak ditemukan; file tidak diubah sama sekali.
"""
import sys, io

path = sys.argv[1] if len(sys.argv) > 1 else "www/index.html"
s = io.open(path, encoding="utf-8").read()

if "id = 'snAcc'" in s or "snSec" in s:
    print("Sudah ter-patch, tidak ada yang diubah.")
    sys.exit(0)

def rep(old, new, label):
    global s
    n = s.count(old)
    if n != 1:
        print("GAGAL: bagian '%s' ditemukan %d kali (harus 1)." % (label, n))
        sys.exit(1)
    s = s.replace(old, new)

# 1. CSS panel
rep("body.sn.sn-filter header{display:block;position:sticky;top:56px;z-index:55;max-height:calc(100dvh - 56px);overflow:auto;padding:12px 14px;box-shadow:0 8px 18px rgba(0,0,0,.35)}",
"""body.sn.sn-filter header{display:block;position:fixed;left:0;right:0;top:calc(56px + env(safe-area-inset-top,0px));z-index:95;max-height:calc(100dvh - 72px - env(safe-area-inset-top,0px));overflow:auto;padding:14px;border-radius:0 0 18px 18px;background:var(--surf);color:var(--text);border-bottom:1px solid var(--line);box-shadow:0 14px 34px rgba(0,0,0,.5)}
body.sn-filter #snSc{opacity:1;pointer-events:auto}
body.sn header .hd{display:flex;flex-direction:column;align-items:stretch;gap:12px;max-width:720px;margin:0 auto}
.snSec{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--surf2)}
.snSec>h3{margin:0 0 8px;font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--brand)}
.snAccNote{font-size:12px;color:var(--mut);margin:0 0 8px}
#snAcc #authBox{display:flex;flex-wrap:wrap;gap:8px;align-items:center;width:100%}
#snAcc #authBox button{min-height:40px;padding:8px 14px;border-radius:10px}
#snAcc #authBox .au-u{font-weight:700;word-break:break-all}
#snDone{width:100%;min-height:44px}
.snHint{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--mut);margin:0 0 10px}
.snHint button{font-size:12px;padding:5px 10px}
.snHint[hidden]{display:none}
.cm-ov{z-index:200}""", "css panel")

rep(" body.sn.sn-filter header{top:56px}", " body.sn.sn-filter header{left:280px}", "css desktop")

# 2. JS
rep("sc.onclick = function () { openDr(false); };",
    "sc.onclick = function () { openDr(false); b.classList.remove('sn-filter'); };", "klik latar")
rep("<i>⚙️</i>Filter &amp; akun</button>", "<i>⚙️</i>Pengaturan &amp; login</button>", "label menu")

fn = r"""  function settingsUi() {
    var hd = $('header .hd'), ctl = $('header .ctl'), ab = $('#authBox');
    if (!hd || !ctl || $('#snAcc')) return;
    var acc = document.createElement('section'); acc.className = 'snSec'; acc.id = 'snAcc';
    acc.innerHTML = '<h3>👤 Akun</h3><div class="snAccNote">Login Google diperlukan untuk menambah/mengubah Problem &amp; Action dan edit downtime.</div>';
    if (ab) acc.appendChild(ab);
    var flt = document.createElement('section'); flt.className = 'snSec';
    flt.innerHTML = '<h3>🎛️ Filter &amp; tampilan</h3>';
    hd.insertBefore(acc, hd.firstChild);
    hd.insertBefore(flt, ctl); flt.appendChild(ctl);
    var done = document.createElement('button'); done.id = 'snDone'; done.type = 'button'; done.className = 'pri'; done.textContent = 'Selesai';
    done.onclick = function () { document.body.classList.remove('sn-filter'); };
    hd.appendChild(done);
    var hints = [];
    ['cmtSec', 'dtSec'].forEach(function (id) {
      var s = document.getElementById(id), h2 = s && s.querySelector('h2'); if (!h2) return;
      var p = document.createElement('div'); p.className = 'snHint';
      p.innerHTML = '<span>Mengisi/mengubah catatan perlu login.</span><button type="button">🔐 Buka Pengaturan &amp; login</button>';
      p.querySelector('button').onclick = function () {
        document.body.classList.add('sn-filter'); document.body.classList.remove('sn-open');
        var a = document.getElementById('snAcc'); if (a) a.scrollIntoView({ block: 'start' });
      };
      h2.insertAdjacentElement('afterend', p); hints.push(p);
    });
    // sembunyikan pintasan login bila sudah login
    var ab2 = document.getElementById('authBox');
    function sync() { var on = !!(ab2 && ab2.querySelector('.au-u')); hints.forEach(function (h) { h.hidden = on; }); }
    if (ab2) new MutationObserver(sync).observe(ab2, { childList: true, subtree: true });
    sync();
  }

"""
rep("  function nativeBridge() {", fn + "  function nativeBridge() {", "fungsi settingsUi")
rep("build(); collect();", "build(); settingsUi(); collect();", "init")

io.open(path, "w", encoding="utf-8").write(s)
print("Selesai: %s ter-patch." % path)
