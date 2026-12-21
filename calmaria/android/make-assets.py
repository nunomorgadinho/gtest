"""Copia o jogo para os assets do APK, trocando as letras do Google Fonts por ficheiros locais."""
import os, re, shutil, subprocess, sys
out = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, '..', 'index.html'), encoding='utf-8').read()
faces = []
for w in (400, 600, 700):
    fn = f'fredoka-{w}.woff2'
    shutil.copy(os.path.join(here, 'fonts', fn), os.path.join(out, fn))
    faces.append(f"@font-face{{font-family:'Fredoka';font-style:normal;font-weight:{w};font-display:swap;src:url({fn}) format('woff2')}}")
src = re.sub(r'<link rel="preconnect"[^>]*>\s*<link href="https://fonts.googleapis.com[^>]*>', '<style>' + ''.join(faces) + '</style>', src)
src = src.replace('initial-scale=1">', 'initial-scale=1, viewport-fit=cover, user-scalable=no">')
src = src.replace('padding:16px 16px 24px}', 'padding:max(16px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}')
assert 'fonts.googleapis.com' not in src
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(src)
