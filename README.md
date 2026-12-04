# DMS UCI — APK Android (Capacitor) + web yang selalu sama

Satu sumber: folder `www/` (index.html dkk). Push ke `main` → GitHub Actions membangun **APK** dan men-deploy **web** dari folder yang sama, jadi APK dan web app otomatis satu versi.

## Yang baru di paket ini
- **Menu samping (side menu)**: ☰ di kiri atas atau geser dari tepi kiri. 8 halaman (Ringkasan, Downtime, Problem & Action, Edit downtime, Grafik, Update database, Log aktivitas, Catatan perhitungan) — tidak lagi memanjang ke bawah. Di layar lebar (laptop) menu tampil permanen di kiri.
- Filter (week, mesin, tampilan, tema) dan login ada di tombol ⚙️ kanan atas.
- Tombol Back Android: tutup menu/filter/jendela → kembali ke Ringkasan → keluar.
- **Simpan & bagikan file native**: gambar laporan, PDF, CSV → lembar Bagikan Android (WhatsApp, Drive, Simpan ke File).
- **Login Google native** (popup tidak jalan di WebView).
- Versi aplikasi tampil di bawah menu.

## Langkah awal (sekali saja)
1. Buat repo GitHub baru, upload isi folder ini. **Salin juga** file web lain (`firebase-config.js`, `dbsync.js`, `dms-logo.svg`, `dms-apple-touch-icon.png`, `manifest.webmanifest`, dll.) ke `www/`, lalu hapus `LETAKKAN-FILE-LAIN-DI-SINI.txt`.
2. Settings → Pages → Source: **GitHub Actions**.
3. Buat keystore (sekali, simpan baik-baik; hilang = APK tak bisa di-update):
   `keytool -genkeypair -v -keystore dms.keystore -alias dms -keyalg RSA -keysize 2048 -validity 10000`
   lalu `base64 -w0 dms.keystore`. Settings → Secrets → Actions, isi: `ANDROID_KEYSTORE_B64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` (=dms), `KEY_PASSWORD`.
4. **Login Google native** — Firebase Console → Project settings → tambah app Android `com.uci.dms`, isi SHA-1 dari keystore (`keytool -list -v -keystore dms.keystore`), pastikan Google sign-in aktif di Authentication, unduh `google-services.json`, lalu secret `GOOGLE_SERVICES_JSON_B64` = `base64 -w0 google-services.json`.
5. (Opsional) Samakan alamat web dengan Firebase Hosting yang sudah ada: secret `FIREBASE_SERVICE_ACCOUNT` (JSON service account) + Variable `FIREBASE_PROJECT_ID`. Tanpa ini web tetap di GitHub Pages.
6. Actions → *Build APK & Deploy web* → Run workflow. APK ada di tab **Releases**.

## Setiap update
Ubah file di `www/`, **naikkan `VERSION`** (mis. 1.0.1), tambah bagian "Perubahan x.y.z" di bawah, push. Versi yang sama ditolak workflow karena APK tidak bisa dipasang sebagai update.

## Perubahan 1.0.0
- Rilis pertama: bungkus Capacitor, menu samping, simpan/bagikan native, login Google native, ikon & splash UCI.
