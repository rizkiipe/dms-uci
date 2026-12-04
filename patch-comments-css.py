#!/usr/bin/env python3
"""Patch index.html: gaya cadangan untuk jendela login / Problem & Action (jika comments.css tidak termuat).
Pakai: python3 patch-comments-css.py www/index.html
"""
import sys, io
path = sys.argv[1] if len(sys.argv) > 1 else "www/index.html"
s = io.open(path, encoding="utf-8").read()
if 'id="cmFix"' in s:
    print("Gaya cadangan sudah terpasang."); sys.exit(0)
anchor = '<link rel="stylesheet" href="comments.css"></head>'
if s.count(anchor) != 1:
    print("GAGAL: tautan comments.css tidak ditemukan tepat satu kali."); sys.exit(1)

css = r"""<style id="cmFix">
/* Gaya cadangan jendela comments.js (diletakkan SEBELUM comments.css; bila file itu termuat, miliknya yang menang) */
.cm-ov{position:fixed;inset:0;z-index:200;display:flex;align-items:flex-end;justify-content:center;background:rgba(5,10,25,.66);overflow:auto;-webkit-overflow-scrolling:touch}
.cm-ov[hidden]{display:none!important}
.cm-box{width:100%;max-width:600px;max-height:92dvh;overflow:auto;background:var(--surf);color:var(--text);border:1px solid var(--line);border-radius:18px 18px 0 0;padding:16px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(0,0,0,.45)}
.cm-box.cm-sm{max-width:440px}
@media(min-width:700px){.cm-ov{align-items:center;padding:20px}.cm-box{border-radius:18px;padding-bottom:18px;max-height:90dvh}}
.cm-h{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin:0 0 12px}
.cm-t{font-size:17px;font-weight:700;line-height:1.25}.cm-s{font-size:12.5px;color:var(--mut);margin-top:3px}
.cm-h>button{flex:none;width:38px;height:38px;padding:0;border-radius:50%;font-size:16px;line-height:1}
.cm-f{display:flex;flex-direction:column;gap:12px}
.cm-f label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--mut)}
.cm-f input,.cm-f select,.cm-f textarea{width:100%;font-size:16px;min-height:44px}
.cm-f textarea{min-height:84px}
.cm-f button{min-height:44px;width:100%}
.cm-f .lg-show{flex-direction:row;align-items:center;gap:8px}.cm-f .lg-show input{width:auto;min-height:0}
.cm-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media(max-width:440px){.cm-row{grid-template-columns:1fr}}
.cm-msg{min-height:18px;font-size:13px}.m-err{color:var(--bad)}.m-ok{color:var(--ok)}
.cm-hist h3{font-size:13px;margin:18px 0 8px;color:var(--brand);text-transform:uppercase;letter-spacing:.05em}
.cm-e{border:1px solid var(--line);border-radius:12px;padding:10px;margin:0 0 10px;background:var(--surf2)}
.cm-e.gone{opacity:.55}
.cm-e .eh{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:12px;color:var(--mut)}
.cm-e .tag,.cm-e .who{font-weight:700;color:var(--text)}
.cm-e .meta{font-size:12px;color:var(--mut);margin-top:6px}
.cm-empty{padding:14px;text-align:center;color:var(--mut);font-size:13px}.cm-err{color:var(--bad)}
.cm-snip{background:var(--surf2);border:1px solid var(--line);border-radius:10px;padding:10px;margin:0 0 12px;font-size:13px;white-space:pre-wrap;max-height:30vh;overflow:auto}
.cm-danger{background:var(--bad)!important;color:#fff!important;border:0!important}
.cm-tg{width:100%;margin:6px 0 10px}.cm-del{padding:4px 8px;min-width:36px}
.cs{display:inline-block;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px}
.cs.ok{background:var(--okb);color:var(--ok)}.cs.warn{background:var(--warnb);color:var(--warn)}.cs.bad{background:var(--badb);color:var(--bad)}
.cm-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin:0 0 10px}
.cm-flt{display:flex;gap:6px;align-items:center;font-size:12.5px;color:var(--mut)}
.cm-tbl{min-width:760px}.cm-tbl td{vertical-align:top;white-space:normal}.cm-tbl td:first-child{white-space:nowrap}
.cm-none{color:var(--mut)}.cb-n{font-size:11px;font-weight:700}
td.cm{cursor:pointer}body.cm-lock{overflow:hidden}
</style>
"""
s = s.replace(anchor, css + anchor)
io.open(path, "w", encoding="utf-8").write(s)
print("Selesai: gaya cadangan jendela comments terpasang.")
