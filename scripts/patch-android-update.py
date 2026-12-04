#!/usr/bin/env python3
"""Dijalankan di CI SETELAH `npx cap add android`/`cap sync` (dan scripts/patch-android.py).
Menambah plugin native ApkInstaller (unduh APK + buka installer Android).
Idempotent. Gagal (exit 1) bila struktur proyek tidak sesuai harapan.
"""
import glob, io, os, re, sys

A = "android/app/src/main"
def rd(p): return io.open(p, encoding="utf-8").read()
def wr(p, t):
    os.makedirs(os.path.dirname(p), exist_ok=True); io.open(p, "w", encoding="utf-8").write(t)
def die(m): print("GAGAL:", m); sys.exit(1)

# ---- MainActivity ----
ma = glob.glob(A + "/java/**/MainActivity.java", recursive=True)
if len(ma) != 1: die("MainActivity.java tidak ditemukan tepat satu kali: %s" % ma)
ma = ma[0]; src = rd(ma)
m = re.search(r"^\s*package\s+([\w.]+)\s*;", src, re.M)
if not m: die("package MainActivity tidak terbaca")
pkg = m.group(1)

JAVA = r"""package __PKG__;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstallerPlugin extends Plugin {

    private boolean allowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O
            || getContext().getPackageManager().canRequestPackageInstalls();
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        r.put("value", allowed());
        call.resolve(r);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void downloadAndInstall(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://github.com/")) {
            call.reject("URL pembaruan tidak valid.");
            return;
        }
        if (!allowed()) {
            call.reject("NEED_PERMISSION", "NEED_PERMISSION");
            return;
        }
        new Thread(new Runnable() {
            public void run() { doDownload(call, url); }
        }).start();
    }

    private void doDownload(PluginCall call, String url) {
        HttpURLConnection c = null;
        try {
            File dir = new File(getContext().getCacheDir(), "update");
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, "dms-update.apk");
            if (f.exists()) f.delete();
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "DMS-UCI-Updater");
            int code = c.getResponseCode();
            if (code != 200) { call.reject("Unduhan gagal (HTTP " + code + ")."); return; }
            long total = c.getContentLengthLong();
            InputStream in = c.getInputStream();
            FileOutputStream out = new FileOutputStream(f);
            byte[] buf = new byte[65536];
            long done = 0; int last = -1; int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
                done += n;
                if (total > 0) {
                    int p = (int) (done * 100 / total);
                    if (p != last) {
                        last = p;
                        JSObject o = new JSObject();
                        o.put("percent", p);
                        notifyListeners("progress", o);
                    }
                }
            }
            out.close(); in.close();
            if (f.length() < 1024 * 1024 || (total > 0 && f.length() != total)) {
                f.delete();
                call.reject("File unduhan tidak lengkap. Coba lagi.");
                return;
            }
            Context ctx = getContext();
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Gagal memperbarui: " + e.getMessage());
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
""".replace("__PKG__", pkg)
wr(os.path.dirname(ma) + "/ApkInstallerPlugin.java", JAVA)

if "ApkInstallerPlugin" not in src:
    if re.search(r"super\.onCreate\(", src):
        src = re.sub(r"(\n[ \t]*)super\.onCreate\(", r"\1registerPlugin(ApkInstallerPlugin.class);\1super.onCreate(", src, count=1)
    else:
        pat = re.compile(r"public class MainActivity extends BridgeActivity\s*\{\s*\}")
        if not pat.search(src): die("bentuk MainActivity tidak dikenali; daftarkan registerPlugin(ApkInstallerPlugin.class) manual di onCreate")
        body = ("public class MainActivity extends BridgeActivity {\n"
                "    @Override\n    public void onCreate(Bundle savedInstanceState) {\n"
                "        registerPlugin(ApkInstallerPlugin.class);\n"
                "        super.onCreate(savedInstanceState);\n    }\n}")
        src = pat.sub(body, src, count=1)
        if "import android.os.Bundle;" not in src:
            src = re.sub(r"(package\s+[\w.]+\s*;\s*\n)", r"\1\nimport android.os.Bundle;\n", src, count=1)
    wr(ma, src)

# ---- AndroidManifest ----
mf = A + "/AndroidManifest.xml"; t = rd(mf)
if "REQUEST_INSTALL_PACKAGES" not in t:
    t = t.replace("</manifest>", '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n</manifest>', 1)
if "androidx.core.content.FileProvider" not in t:
    prov = ('        <provider android:name="androidx.core.content.FileProvider" android:authorities="${applicationId}.fileprovider" '
            'android:exported="false" android:grantUriPermissions="true">\n'
            '            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />\n'
            '        </provider>\n')
    if "</application>" not in t: die("</application> tidak ada di manifest")
    t = t.replace("</application>", prov + "    </application>", 1)
wr(mf, t)

# ---- file_paths.xml ----
fp = A + "/res/xml/file_paths.xml"
if os.path.exists(fp):
    x = rd(fp)
    if "<cache-path" not in x:
        x = x.replace("</paths>", '    <cache-path name="dms_update" path="." />\n</paths>', 1); wr(fp, x)
else:
    wr(fp, '<?xml version="1.0" encoding="utf-8"?>\n<paths xmlns:android="http://schemas.android.com/apk/res/android">\n    <cache-path name="dms_update" path="." />\n</paths>\n')

print("OK: plugin ApkInstaller terpasang (package %s)." % pkg)
