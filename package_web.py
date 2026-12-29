from pathlib import Path
from base64 import b64encode
root=Path(__file__).resolve().parent
web=root/'Web'
doc=(web/'index.html').read_text()
for token,file in [('/*STYLE*/','style.css'),('/*ENGINE*/','engine.js'),('/*APP*/','app.js')]:
    doc=doc.replace(token,(web/file).read_text())
# The embedded WebKit player uses native sound clips. Embed the samples only for standalone use.
desktop=doc
for sound in sorted((root/'Assets').glob('*.wav')):
    name=sound.stem
    desktop=desktop.replace(name.upper()+'_WAV','')
    doc=doc.replace(name.upper()+'_WAV',b64encode(sound.read_bytes()).decode())
(root/'Playground.html').write_text(doc)

(root/'.build').mkdir(exist_ok=True)
(root/'.build/MochiDesktop.html').write_text(desktop)
