"""Build the standalone page and the smaller WKWebView resource together."""
from base64 import b64encode
from pathlib import Path
import re

root = Path(__file__).resolve().parent
web = root / 'Web'
doc = (web / 'index.html').read_text(encoding='utf-8')
for token, file in [('/*STYLE*/', 'style.css'), ('/*ENGINE*/', 'engine.js'), ('/*APP*/', 'app.js')]:
    if doc.count(token) != 1:
        raise SystemExit(f'Expected one {token} in Web/index.html')
    doc = doc.replace(token, (web / file).read_text(encoding='utf-8'))

# Check both directions before touching either output. An omitted recording
# used to leave a literal placeholder in an otherwise usable offline page.
samples = {p.stem.upper() + '_WAV': p for p in (root / 'Assets').glob('*.wav')}
slots = re.compile(r"\b[A-Z][A-Z0-9_]*_WAV\b")
names = slots.findall(doc)
if not names or len(names) != len(set(names)) or set(names) != samples.keys():
    missing = sorted(set(names) - samples.keys())
    unused = sorted(samples.keys() - set(names))
    raise SystemExit(f'Expected one slot per WAV. Missing {missing}, unused {unused}, slots {len(names)}')
standalone = slots.sub(lambda m: b64encode(samples[m[0]].read_bytes()).decode('ascii'), doc)
desktop = slots.sub('', doc)
(root / '.build').mkdir(exist_ok=True)
(root / 'Playground.html').write_text(standalone, encoding='utf-8')
(root / '.build/MochiDesktop.html').write_text(desktop, encoding='utf-8')
