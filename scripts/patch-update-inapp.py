#!/usr/bin/env python3
"""Ubah banner pembaruan di index.html: tombol 'Perbarui sekarang' mengunduh & memasang APK dari dalam aplikasi.
Pakai: python3 scripts/patch-update-inapp.py www/index.html   (jalankan SEBELUM `npx cap sync`)
Prasyarat: blok pengecek pembaruan (dmsUpdate) sudah ada di index.html.
"""
import io, sys
path = sys.argv[1] if len(sys.argv) > 1 else "www/index.html"
s = io.open(path, encoding="utf-8").read()
if "dmsUpdT" in s:
    print("Pembaruan dalam aplikasi sudah terpasang."); sys.exit(0)
a, b = "  function banner(html, link) {", "  function check(manual) {"
if s.count("dmsUpdate") < 1 or s.count(a) != 1 or s.count(b) != 1:
    print("GAGAL: blok pengecek pembaruan (dmsUpdate) tidak ditemukan/berbeda. Terapkan patch-update.py lebih dulu."); sys.exit(1)
i, j = s.index(a), s.index(b)
new = r"""  var AI = (Cap.isPluginAvailable && Cap.isPluginAvailable('ApkInstaller')) ? Cap.Plugins.ApkInstaller : null, progHooked = false;
  function apkUrl() {
    return fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('GitHub API ' + r.status); return r.json(); })
      .then(function (j) {
        var f = (j.assets || []).filter(function (x) { return /\.apk$/i.test(x.name); })[0];
        if (!f) throw new Error('File APK belum ada di release.');
        return f.browser_download_url;
      });
  }
  function setT(t) { var e = document.getElementById('dmsUpdT'); if (e) e.innerHTML = t; }
  function install(go) {
    go.disabled = true; setT('Menyiapkan unduhan…');
    if (!progHooked && AI.addListener) { progHooked = true; AI.addListener('progress', function (e) { setT('Mengunduh pembaruan… ' + e.percent + '%'); }); }
    apkUrl().then(function (u) { return AI.downloadAndInstall({ url: u }); })
      .then(function () { go.disabled = false; setT('Unduhan selesai. Ketuk <b>Install</b> pada layar yang muncul.'); })
      .catch(function (e) {
        go.disabled = false;
        if (e && (e.code === 'NEED_PERMISSION' || /NEED_PERMISSION/.test(e.message || ''))) {
          setT('Izinkan aplikasi ini memasang pembaruan di layar yang terbuka, lalu kembali dan ketuk <b>Perbarui sekarang</b> lagi.');
          try { AI.openSettings(); } catch (x) {}
        } else setT('Gagal memperbarui: ' + ((e && e.message) || e));
      });
  }
  function banner(html, link) {
    var b = document.getElementById('dmsUpd');
    if (!b) { b = document.createElement('div'); b.id = 'dmsUpd'; document.body.appendChild(b); }
    b.innerHTML = '<span id="dmsUpdT">' + html + '</span>' +
      (link && AI ? '<button type="button" class="upd-go" style="background:#7dd3fc;color:#0a1633">Perbarui sekarang</button>'
        : link ? '<a href="' + REL + '" target="_blank" rel="noopener">Unduh</a>' : '') +
      '<button type="button" class="upd-x">' + (link ? 'Nanti' : 'Tutup') + '</button>';
    b.querySelector('.upd-x').onclick = function () { b.hidden = true; if (link) { try { localStorage.setItem(SK, link); } catch (e) {} } };
    var go = b.querySelector('.upd-go'); if (go) go.onclick = function () { install(go); };
    b.hidden = false;
  }
"""
s = s[:i] + new + s[j:]
old = "Unduh APK, lalu ketuk file-nya untuk memperbarui."
if s.count(old) == 1: s = s.replace(old, "Ketuk <b>Perbarui sekarang</b> untuk memasangnya.")
io.open(path, "w", encoding="utf-8").write(s)
print("Selesai: pembaruan dalam aplikasi terpasang.")
