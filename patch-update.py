#!/usr/bin/env python3
"""Patch index.html: pengecek pembaruan APK (hanya aktif di aplikasi Android).
Pakai: python3 patch-update.py www/index.html OWNER/REPO
"""
import sys, io

path = sys.argv[1] if len(sys.argv) > 1 else "www/index.html"
repo = sys.argv[2] if len(sys.argv) > 2 else ""
if "/" not in repo:
    print("GAGAL: berikan repo, mis. OWNER/REPO"); sys.exit(1)
s = io.open(path, encoding="utf-8").read()
if "dmsUpdate" in s:
    print("Pengecek pembaruan sudah terpasang."); sys.exit(0)
if s.count("</body></html>") != 1:
    print("GAGAL: penutup </body></html> tidak ditemukan tepat satu kali."); sys.exit(1)

block = r"""<style>
#dmsUpd{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:9997;background:#15357a;color:#fff;border:1px solid rgba(125,211,252,.5);border-radius:14px;padding:12px 14px;box-shadow:0 8px 28px rgba(0,0,0,.5);display:flex;gap:10px;align-items:center;flex-wrap:wrap;font:14px/1.35 system-ui,sans-serif}
#dmsUpd[hidden]{display:none}#dmsUpd span{flex:1 1 180px}
#dmsUpd a,#dmsUpd button{font:inherit;font-weight:700;padding:8px 14px;border-radius:10px;border:0;cursor:pointer;text-decoration:none}
#dmsUpd a{background:#7dd3fc;color:#0a1633}#dmsUpd button{background:rgba(255,255,255,.14);color:#fff}
</style>
<script>
/* dmsUpdate: cek versi APK terhadap web terbaru (hanya di aplikasi Android) */
(function () {
  'use strict';
  var REPO = '__REPO__', Cap = window.Capacitor;
  if (!(Cap && Cap.isNativePlatform && Cap.isNativePlatform())) return;
  var P = REPO.split('/'), PAGES = 'https://' + P[0].toLowerCase() + '.github.io/' + P[1] + '/version.js';
  var REL = 'https://github.com/' + REPO + '/releases/latest', SK = 'dms_upd_skip';
  function ver(t) { var m = /(\d+)\.(\d+)\.(\d+)/.exec(t || ''); return m ? [+m[1], +m[2], +m[3]] : null; }
  function newer(a, b) { for (var i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; }
  function str(v) { return v.join('.'); }
  function latest() {
    return fetch(PAGES + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.text(); })
      .then(function (t) { var v = ver(t); if (!v) throw 0; return v; })
      .catch(function () {
        return fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { cache: 'no-store' })
          .then(function (r) { return r.json(); }).then(function (j) { return ver(j.tag_name); });
      });
  }
  function banner(html, link) {
    var b = document.getElementById('dmsUpd');
    if (!b) { b = document.createElement('div'); b.id = 'dmsUpd'; document.body.appendChild(b); }
    b.innerHTML = '<span>' + html + '</span>' + (link ? '<a href="' + REL + '" target="_blank" rel="noopener">Unduh</a>' : '') + '<button type="button">' + (link ? 'Nanti' : 'Tutup') + '</button>';
    b.querySelector('button').onclick = function () { b.hidden = true; if (link) { try { localStorage.setItem(SK, link); } catch (e) {} } };
    b.hidden = false;
  }
  function check(manual) {
    var cur = ver(window.APP_VERSION);
    if (!cur) { if (manual) banner('Versi aplikasi tidak terbaca.'); return; }
    latest().then(function (v) {
      if (!v) throw 0;
      if (newer(v, cur)) {
        var s = ''; try { s = localStorage.getItem(SK) || ''; } catch (e) {}
        if (manual || s !== str(v)) banner('Versi baru <b>' + str(v) + '</b> tersedia (terpasang ' + str(cur) + '). Unduh APK, lalu ketuk file-nya untuk memperbarui.', str(v));
      } else if (manual) banner('Aplikasi sudah versi terbaru (' + str(cur) + ').');
    }).catch(function () { if (manual) banner('Tidak bisa memeriksa pembaruan. Cek koneksi internet.'); });
  }
  function addBtn() {
    var ft = document.getElementById('snFt'), ver_ = document.getElementById('snVer');
    if (!ft || document.getElementById('snUpd')) return;
    var b = document.createElement('button'); b.className = 'snI'; b.id = 'snUpd'; b.type = 'button';
    b.innerHTML = '<i>⬆️</i>Cek pembaruan';
    b.onclick = function () { var d = document.body; d.classList.remove('sn-open'); check(true); };
    ft.insertBefore(b, ver_);
  }
  function start() {
    setTimeout(addBtn, 300); setTimeout(function () { check(false); }, 3000);
    try { var A = Cap.Plugins && Cap.Plugins.App; if (A && A.addListener) A.addListener('appStateChange', function (st) { if (st && st.isActive) check(false); }); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
</script>
""".replace("__REPO__", repo)

s = s.replace("</body></html>", block + "</body></html>")
io.open(path, "w", encoding="utf-8").write(s)
print("Selesai: pengecek pembaruan terpasang untuk", repo)
