#!/usr/bin/env python3
"""Patch index.html: (1) bar info (Week/Mesin/Tipe/...) tampil juga di halaman Downtime, Problem & Action, Edit downtime, Grafik;
(2) semua emoji diganti ikon SVG bergaya futuristik (otomatis, termasuk teks yang dibuat comments.js).
Pakai: python3 scripts/patch-ui.py www/index.html   (idempotent)
"""
import io, sys
path = sys.argv[1] if len(sys.argv) > 1 else "www/index.html"
s = io.open(path, encoding="utf-8").read()
if "dmsIcons" in s:
    print("patch-ui sudah terpasang."); sys.exit(0)

def rep(old, new, label):
    global s
    if s.count(old) != 1:
        print("GAGAL: '%s' ditemukan %d kali (harus 1)." % (label, s.count(old))); sys.exit(1)
    s = s.replace(old, new)

# ---- 1. bar info ikut di halaman lain ----
rep("if (id === 'chips' || id === 'kpis' || id === 'mk') return 'r';",
    "if (id === 'chips') return 'c';\n    if (id === 'kpis' || id === 'mk') return 'r';", "cls chips")
rep("els.forEach(function (e) { e.classList.toggle('sn-hide', e.dataset.pg !== p); });",
    "els.forEach(function (e) { var c = e.dataset.pg === 'c'; e.classList.toggle('sn-hide', c ? 'rdpeg'.indexOf(p) < 0 : e.dataset.pg !== p); if (c) e.classList.toggle('chips-c', p !== 'r'); });",
    "show chips")

block = r"""<style id="dmsIcons">
.chips.chips-c{position:sticky;top:56px;z-index:40;flex-wrap:nowrap;overflow-x:auto;white-space:nowrap;padding:6px 2px;background:var(--bg);scrollbar-width:none;-webkit-overflow-scrolling:touch}
.chips.chips-c::-webkit-scrollbar{display:none}.chips.chips-c .chip{flex:none}
.ic{display:inline-block;width:1.18em;height:1.18em;vertical-align:-.22em;line-height:0;flex:none}
.ic svg{display:block;width:100%;height:100%}
button .ic,label .ic{margin-right:.15em}
h2 .ic,.snI i .ic{color:var(--brand2)}.kpi i .ic{color:var(--brand)}
h2 .ic svg,.kpi i .ic svg,.snI i .ic svg{filter:drop-shadow(0 0 3px currentColor)}
.snI i .ic{width:1.15em;height:1.15em;margin:0}#snBar .ic{width:1.15em;height:1.15em;margin:0;color:#fff}
#snBar .ic svg{filter:drop-shadow(0 0 4px rgba(125,211,252,.8))}
#qnBtn .ic{width:1.1em;height:1.1em;margin:0}
button.pri .ic svg{filter:none}
</style>
<script>
/* dmsIcons: ganti emoji dengan ikon garis SVG (berlaku juga untuk teks dinamis) */
(function () {
  'use strict';
  var S = function (p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var SV = {
    home: S('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
    siren: S('<path d="M7 18v-6a5 5 0 0110 0v6"/><path d="M5 18h14v3H5z"/><path d="M12 2v2M4.5 6l1.5 1.5M19.5 6L18 7.5"/>'),
    note: S('<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'),
    pencil: S('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>'),
    chart: S('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>'),
    refresh: S('<path d="M21 12a9 9 0 01-15.5 6.2L3 16"/><path d="M3 21v-5h5"/><path d="M3 12A9 9 0 0118.5 5.8L21 8"/><path d="M21 3v5h-5"/>'),
    calc: S('<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4"/>'),
    lock: S('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>'),
    unlock: S('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.5-2"/>'),
    key: S('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>'),
    gear: S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
    timer: S('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>'),
    target: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>'),
    clip: S('<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>'),
    cal: S('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    repeat: S('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/>'),
    glass: S('<path d="M6 2h12M6 22h12"/><path d="M7 2v4a5 5 0 002.5 4.3L12 12l-2.5 1.7A5 5 0 007 18v4M17 2v4a5 5 0 01-2.5 4.3L12 12l2.5 1.7A5 5 0 0117 18v4"/>'),
    bars: S('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    image: S('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/>'),
    tag: S('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>'),
    tray: S('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>'),
    file: S('<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/>'),
    share: S('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.6M8.2 13.2l7.6 4.6"/>'),
    palette: S('<path d="M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 004-4c0-5-4-9.5-9-9.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>'),
    phone: S('<rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/>'),
    eye: S('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    right: S('<path d="M4 12h16M14 6l6 6-6 6"/>'),
    down: S('<path d="M12 4v15M6 13l6 6 6-6"/>'),
    up: S('<path d="M12 20V5M6 11l6-6 6 6"/>'),
    point: S('<path d="M5 3l14 7-6 2-2 6z"/>'),
    warn: S('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>'),
    wrench: S('<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94z"/>'),
    trash: S('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    user: S('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>'),
    check: S('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>'),
    menu: S('<path d="M4 7h16M4 12h16M4 17h10"/>')
  };
  var MAP = { '🏠': 'home', '🚨': 'siren', '📝': 'note', '✏': 'pencil', '✍': 'pencil', '📈': 'chart', '🔄': 'refresh', '🧮': 'calc', '🔒': 'lock', '🔓': 'unlock', '🔐': 'key',
    '⚙': 'gear', '⏱': 'timer', '🎯': 'target', '📋': 'clip', '🗓': 'cal', '📅': 'cal', '📆': 'cal', '🔁': 'repeat', '⏳': 'glass', '📊': 'bars', '🖼': 'image', '🏷': 'tag',
    '📥': 'tray', '📕': 'file', '📗': 'file', '📤': 'share', '🎨': 'palette', '📱': 'phone', '👁': 'eye', '👀': 'eye', '➡': 'right', '⬇': 'down', '⬆': 'up', '👆': 'point',
    '⚠': 'warn', '🛠': 'wrench', '🗑': 'trash', '👤': 'user', '✅': 'check', '☰': 'menu' };
  var src = Object.keys(MAP).join('|'), RE = new RegExp('(' + src + ')\\uFE0F?', 'gu'), T = new RegExp(src, 'u');
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, OPTION: 1, TITLE: 1, NOSCRIPT: 1 };
  function conv(t) {
    var v = t.nodeValue, p = t.parentNode;
    if (!p || SKIP[p.nodeName] || !T.test(v)) return;
    var f = document.createDocumentFragment(), i = 0, m; RE.lastIndex = 0;
    while ((m = RE.exec(v))) {
      if (m.index > i) f.appendChild(document.createTextNode(v.slice(i, m.index)));
      var s = document.createElement('span'); s.className = 'ic'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = SV[MAP[m[1]]]; f.appendChild(s);
      i = m.index + m[0].length;
    }
    if (i < v.length) f.appendChild(document.createTextNode(v.slice(i)));
    p.replaceChild(f, t);
  }
  function walk(n) {
    if (n.nodeType === 3) { conv(n); return; }
    if (n.nodeType !== 1 || SKIP[n.nodeName]) return;
    var w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT, null), a = [], x;
    while ((x = w.nextNode())) if (T.test(x.nodeValue)) a.push(x);
    a.forEach(conv);
  }
  var q = [], raf = 0;
  function flush() { raf = 0; var l = q; q = []; l.forEach(function (n) { if (n.parentNode || n === document.body) walk(n); }); }
  function push(n) { q.push(n); if (!raf) raf = requestAnimationFrame(flush); }
  function start() {
    walk(document.body);
    new MutationObserver(function (rs) {
      rs.forEach(function (r) {
        if (r.type === 'characterData') push(r.target);
        else r.addedNodes.forEach(function (n) { if (!(n.nodeType === 1 && n.classList.contains('ic'))) push(n); });
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
</script>
"""
rep("</body></html>", block + "</body></html>", "penutup body")
io.open(path, "w", encoding="utf-8").write(s)
print("Selesai: patch-ui terpasang.")
