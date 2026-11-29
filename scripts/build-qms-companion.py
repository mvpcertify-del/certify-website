"""Builds src/pages/qms/companion.html, the ISO 9001:2026 Companion shown inside the QMS module (client, 30 Nov 2026).

  python scripts/build-qms-companion.py "<path to ISO 9001_2026 Interactive Companion — v1.0.html>"

What it does to the supplied file (client instruction: "remove the creator name and his information", clean design):
  * drops the embedded fonts and the three embedded photos (about 140 KB of base64)
  * removes the creator's name, job title, LinkedIn link, the "by ... v1.0" line, the copyright line and the
    "Prepared with ... by ..." sentence
  * appends a stylesheet that replaces the A4-page look, the 3D cube, the bobbing emoji and the rainbow progress bar with a
    flat, responsive layout in the site's colours (it follows the site's light/dark theme: QmsCompanion.jsx sets data-theme)
The ISO notice the file carries on every page ("independent ... not affiliated with ISO") is kept.
"""
import re
import sys
from pathlib import Path

src = Path(sys.argv[1])
out = Path(__file__).resolve().parent.parent / 'src' / 'pages' / 'qms' / 'companion.html'
s = src.read_text(encoding='utf-8')
n0 = len(s)


def sub(pattern, repl, flags=0, expect=None):
    global s
    s, n = re.subn(pattern, repl, s, flags=flags)
    if expect is not None:
        assert n == expect, f'{pattern[:50]}: {n} replacements, expected {expect}'
    return n


# ---- assets: fonts and photos
sub(r'@font-face\{[^}]*\}', '', expect=4)
sub(r'<img src="data:[^"]*" alt="Faisal Abdo">', '', expect=1)
sub(r'<div class="au"><img src="data:[^"]*" alt="">.*?</a></div></div>', '', flags=re.S, expect=2)
assert 'data:font' not in s and 'base64' not in s, 'embedded data left over'

# ---- creator information
sub(r'<title>[^<]*</title>', '<title>ISO 9001:2026 Companion</title>', expect=1)
sub(r'<small>by Faisal Abdo[^<]*</small>', '<small>Certify.cx™ QMS module</small>', expect=1)
sub(r'Licence: single user, no redistribution\. © Faisal Abdo, version 1\.0\.', 'For use within the Certify.cx™ QMS module.', expect=1)
sub(r'Prepared with the ISO 9001:2026 Interactive Companion by Faisal Abdo\.', 'Prepared with the ISO 9001:2026 Companion in the Certify.cx™ QMS module.', expect=1)
sub(r'ISO 9001:2026 Interactive Companion', 'ISO 9001:2026 Companion')
for word in ('Faisal', 'Abdo', 'linkedin', 'faisalmohameddenden'):
    assert word.lower() not in s.lower(), f'creator reference left: {word}'

# ---- design: one override stylesheet, appended to the first <style>
OVERRIDE = r"""
/* ---- Certify.cx clean layout: flat, responsive, follows the site theme ---- */
:root{--desk:#f6f7f9;--ink:#10161d;--mu:#586270;--card:#fff;--ln:#e1e6eb;--ac:#0b8f63;--serif:var(--sans)}
:root[data-theme="dark"]{--desk:#171717;--ink:#ededed;--mu:#a0a0a0;--card:#1c1c1c;--ln:#333;--ac:#3ecf8e}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]):not([data-theme="dark"]){--desk:#171717;--ink:#ededed;--mu:#a0a0a0;--card:#1c1c1c;--ln:#333;--ac:#3ecf8e}}
*{animation:none!important}
html{scroll-padding-top:150px}
body{font:15px/1.6 var(--sans);-webkit-font-smoothing:antialiased}
body::before{display:none}
.top{padding:10px 16px;gap:10px 12px}
.top .bn b{font-size:1rem}.top .bn small{font-size:.78rem}
.top input{border-radius:10px;padding:9px 14px}
.btn{border-radius:10px;padding:7px 13px;background:var(--card)}
.btn:hover{border-color:var(--ac)}
.btn.on{background:var(--ac);color:var(--card);border-color:var(--ac)}
#th{display:none}
#prog{background:var(--ac);height:2px}
.lay{max-width:1280px;grid-template-columns:280px minmax(0,1fr)}
nav{top:132px;max-height:calc(100vh - 150px);padding:16px 10px 24px 16px}
nav a{border-radius:8px;border-left-width:3px;color:var(--ink)}
nav a i{background:var(--c);opacity:.85}
nav a:hover,nav a.on{background:var(--card)}
main{align-items:stretch;padding:20px 16px 72px;gap:16px}
.sheet{aspect-ratio:auto!important;width:100%!important;max-width:860px;margin:0 auto;box-shadow:none!important;border:1px solid var(--ln);border-radius:14px!important;
  background:var(--card)!important;color:var(--ink)!important;font:15px/1.65 var(--sans)!important;padding:0 clamp(18px,4vw,36px)!important;border-top:3px solid var(--c)}
.sh{display:none}
.sb{padding:22px 0 10px}
.sf{border-top:1px solid var(--ln)!important;color:var(--mu)!important;text-align:left!important;font-size:11px!important;padding:12px 0 16px!important}
.sf b{display:inline!important;color:var(--mu)!important;font-weight:600;margin-left:8px}
h1{font:700 clamp(28px,5vw,40px)/1.15 var(--sans)}
h2{font:700 22px/1.25 var(--sans);margin:4px 0 14px}
h2 .n{background:none;color:var(--c);padding:0}
h3{font:700 16px/1.35 var(--sans);margin:20px 0 6px}
p{margin:8px 0}
.chip{box-shadow:none!important;background:transparent!important;color:var(--ac)!important;border:1px solid var(--ln)!important;border-radius:8px!important;font:600 12px/1 var(--sans)!important;padding:7px 11px!important}
.chip:hover{border-color:var(--ac)!important;transform:none!important}
.tg{background:var(--ln)!important;color:var(--mu)!important;font-weight:600}
.cd,.pr{background:var(--desk)!important;border:1px solid var(--ln);border-radius:10px;color:var(--ink)}
.flow div{background:var(--desk)!important;border:1px solid var(--ln);color:var(--ink)}
.hit{background:var(--desk);box-shadow:0 0 0 3px var(--ln)}
.sheet,[style*="--cl"]{--cl:var(--desk)!important}
.tile{color:var(--ink)!important;border-top:1px solid var(--ln)!important;border-right:1px solid var(--ln)!important;border-bottom:1px solid var(--ln)!important;transition:none!important}
.tile small{display:block;color:var(--mu);font-weight:400}
.cover h1{color:var(--ac)}
[style*="color:#555"],[style*="color:#141a28"],[style*="color:#18202f"]{color:var(--mu)!important}
.cover [style*="border-top:3px solid"]{border-top-color:var(--ln)!important}
.cover .scene{display:none!important}
.g2,.g3{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))!important}
img,svg,table{max-width:100%}
table{display:block;overflow-x:auto}
input[type=text],input[type=search],textarea,select{background:var(--desk);color:var(--ink);border:1px solid var(--ln);border-radius:8px}
@media(max-width:900px){
  .lay{grid-template-columns:1fr}
  .sheet{border-radius:12px!important}
  main{padding:14px 10px 64px}
}
"""
first_style_end = s.index('</style>')
s = s[:first_style_end] + OVERRIDE + s[first_style_end:]

out.write_text(s, encoding='utf-8')
print(f'{src.name}: {n0 // 1024} KB -> {out} {len(s) // 1024} KB')
