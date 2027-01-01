# pack.py tegels|licht <map>|overig <map>|modellen : maakt de kleine spelbestanden in public/a/
import sys, os, json, subprocess, numpy as np
from PIL import Image
O = '/tmp/out/'; HERE = os.path.dirname(os.path.abspath(__file__)); PUB = HERE + '/../../public/a/'; os.makedirs(PUB, exist_ok=True); K = '/tmp/ktx/KTX-Software-4.4.0-Linux-x86_64/'; ENV = {**os.environ, 'LD_LIBRARY_PATH': K + 'lib'}
LAYERS = ['floor', 'deck', 'wall', 'steel', 'dark', 'hull', 'hullred', 'yellow', 'conc', 'green', 'haz']
lin = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4); srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-7, None) ** (1 / 2.4) - .055)
def tok(out, files, *a): subprocess.run([K + 'bin/toktx', '--t2', *a, PUB + out, *files], check=True, env=ENV); print(out, os.path.getsize(PUB + out) // 1024, 'KB', flush=True)
save = lambda p, x: Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype('u1')).save(p)
ETC = ['--encode', 'etc1s', '--clevel', '3', '--qlevel', '190', '--genmipmap']; UAS = ['--encode', 'uastc', '--uastc_quality', '1', '--uastc_rdo_l', '1.6', '--uastc_rdo_d', '8192', '--zcmp', '19', '--genmipmap', '--assign_oetf', 'linear']
M = sys.argv[1]
if M == 'tegels':
    SPEC = dict(floor=('hangar_concrete_floor', .4, (.92, .98, 1.08), .85, .15, (.12, .85)), deck=('metal_plate', .22, (.95, .95, 1), .78, .55, (.22, .72)), wall=('factory_wall', .10, (.42, .54, .68), .92, .15, (.35, .95)), steel=('blue_metal_plate', .28, (.78, .86, .95), .75, .4, (.3, .75)), dark=('metal_plate_02', .3, (.5, .55, .62), .6, .6, (.28, .7)), hull=('rusty_metal_sheet', .6, (.95, .88, .82), .42, .35, (.28, .85)), hullred=('rusty_painted_metal', .42, (.80, .68, .62), .55, .15, (.35, .9)), yellow=('rusty_metal_sheet', .4, (1.25, .76, .16), .8, .1, (.32, .9)), conc=('concrete_wall_006', .35, (.72, .80, .88), .72, 0, (.4, 1)), green=('green_metal_rust', .4, (.8, .9, .9), .75, .15, (.35, .9)), haz=('rusty_metal_sheet', .4, (1, 1, 1), .8, .05, (.28, .9)))
    fa, fb = [], []
    for l in LAYERS:
        im, sat, tint, val, met, ro = SPEC[l]; g = lambda s, n: np.asarray(Image.open(f'/tmp/tex/{im}_{s}.jpg').convert('RGB').resize((n, n), Image.LANCZOS), 'f4') / 255
        d = lin(g('d', 1024)); y = d.mean(-1, keepdims=True); d = np.clip((y + (d - y) * sat) * val, 0, 1) * np.array(tint)
        if l == 'haz': yy, xx = np.mgrid[0:1024, 0:1024] / 1024; st = ((xx + yy) * 4 % 1 < .5)[..., None]; d = d * .28 + .72 * np.where(st, (.56, .35, .05), (.022, .024, .026)) * (.35 + 1.3 * np.clip(y * 2.2, 0, 1))
        fa.append(f'{O}t_{l}_a.png'); save(fa[-1], srgb(np.clip(d, 0, 1)))
        n = g('n', 512); r = g('r', 512)[..., :1]; r = ro[0] + r * (ro[1] - ro[0]); fb.append(f'{O}t_{l}_b.png'); save(fb[-1], np.concatenate([n[..., :2], r, np.full_like(r, met)], -1))
    tok('tiles_a.ktx2', fa, *ETC, '--layers', str(len(fa))); tok('tiles_b.ktx2', fb, *UAS, '--layers', str(len(fb)))
if M in ('licht', 'overig'): O += sys.argv[2] + '/'; PUB += sys.argv[2] + '/'; os.makedirs(PUB, exist_ok=True)
if M == 'licht':
    a = np.load(O + 'lm.npy')[::-1]; print('licht', np.percentile(a, [5, 50, 95, 99.8])); k = 8.0; save(O + 'lm.png', np.sqrt(np.clip(a / k, 0, 1)))
    tok('lm.ktx2', [O + 'lm.png'], '--encode', 'uastc', '--uastc_quality', '2', '--uastc_rdo_l', '.8', '--zcmp', '19', '--assign_oetf', 'linear')
    d = np.load(O + 'dir.npy')[::-1]; e = np.maximum(d[..., :1], 1e-3); g = np.clip((d[..., 1:] - d[..., :1]) / e / .75, -1, 1); save(O + 'dir.png', g * .5 + .5); tok('dir.ktx2', [O + 'dir.png'], '--encode', 'etc1s', '--clevel', '3', '--qlevel', '220', '--assign_oetf', 'linear')
if M == 'overig':
    p = np.load(O + 'probe.npy'); G = json.load(open(O + 'probe.json')); json.dump({**G, 'k': 8}, open(PUB + 'probe.json', 'w'), separators=(',', ':')); save(PUB + 'probe.png', np.sqrt(np.clip(p / 8, 0, 1)))
    if sys.argv[2] == 'drydock9': s = Image.open('/tmp/work/saturn.png').convert('RGB').resize((1300, 850), Image.LANCZOS); s.save(HERE + '/../../public/a/saturn.webp', quality=82)
if M == 'modellen':
    for n in sys.argv[2:]:
        big = n in ('breaker', 'relay'); tok(n + '_a.ktx2', [O + n + '_a.png'], *ETC); im = Image.open(O + n + '_b.png'); im = im if big else Image.merge('RGBA', [c.resize((640, 640), Image.LANCZOS) for c in im.split()]); im.save(O + n + '_b2.png'); tok(n + '_b.ktx2', [O + n + '_b2.png'], *UAS)
