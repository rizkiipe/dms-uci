#!/usr/bin/env python3
"""Dijalankan workflow setelah `cap add android` + `cap sync`: versi, tanda tangan, tema Android."""
import os, re, pathlib
root = pathlib.Path('android')
ver = pathlib.Path('VERSION').read_text().strip()
ma, mi, pa = (int(x) for x in ver.split('.'))
code = ma * 10000 + mi * 100 + pa

g = root / 'app/build.gradle'
t = g.read_text()
t = re.sub(r'versionCode\s+\d+', f'versionCode {code}', t)
t = re.sub(r'versionName\s+"[^"]*"', f'versionName "{ver}"', t)
if os.environ.get('KS_PATH') and 'signingConfigs' not in t:
    sign = '''    signingConfigs {
        release {
            storeFile file(System.getenv("KS_PATH"))
            storePassword System.getenv("KS_PASS")
            keyAlias System.getenv("KEY_ALIAS")
            keyPassword System.getenv("KEY_PASS")
        }
    }
'''
    t = t.replace('    buildTypes {', sign + '    buildTypes {', 1)
    t = re.sub(r'(buildTypes\s*\{\s*release\s*\{)', r'\1\n            signingConfig signingConfigs.release', t, 1)
g.write_text(t)

s = root / 'app/src/main/res/values/strings.xml'
s.write_text(re.sub(r'(<string name="app_name">)[^<]*', r'\1DMS UCI', s.read_text()))
s2 = s.read_text()
s.write_text(re.sub(r'(<string name="title_activity_main">)[^<]*', r'\1DMS UCI', s2))

st = root / 'app/src/main/res/values/styles.xml'
x = st.read_text()
extra = '''        <item name="android:statusBarColor">#0b2a5e</item>
        <item name="android:navigationBarColor">#0d2459</item>
        <item name="android:windowOptOutEdgeToEdgeEnforcement">true</item>
'''
x = re.sub(r'(<style name="AppTheme\.NoActionBar"[^>]*>)', r'\1\n' + extra, x, 1)
st.write_text(x)
print('patched', ver, code)
