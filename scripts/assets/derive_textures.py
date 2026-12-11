"""
Dérivation des textures CC0 (P3b2b, D-R11-57) — outil de préparation, hors `npm run verify`, non distribué.

Entrée : dossier des ORIGINAUX 1K, téléchargés à la main par URL explicite (`docs/ASSETS_REGISTER.csv`, colonne
`url_source`) et conservés HORS Git. Leur sha256 doit égaler celui du registre, sinon arrêt sans rien écrire.
Sorties (déterministes pour une version de Pillow donnée) :
  - `apps/web/public/materials/<asset>/<carte>_<taille>.jpg` : JPEG q82 progressif, sans métadonnées ;
    diffuse et rugosité en 1024 et 512 (paliers 0 et 1), normale GL en 1024 seulement (palier 0) ; rugosité en gris ;
  - `packages/materials/src/textures.generated.ts` : URL, octets, couleur moyenne sRGB, rugosité moyenne ;
  - le registre, complété des sha256 des dérivés.
Usage : python3 -I scripts/assets/derive_textures.py <dossier_originaux>
Outil : Pillow (préparation seulement ; rien n'est exécuté par l'application).
"""
import csv, hashlib, io, json, os, sys
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
REG = os.path.join(ROOT, 'docs', 'ASSETS_REGISTER.csv')
OUT = os.path.join(ROOT, 'apps', 'web', 'public', 'materials')
GEN = os.path.join(ROOT, 'packages', 'materials', 'src', 'textures.generated.ts')
SIZES = {'diff': (1024, 512), 'rough': (1024, 512), 'nor_gl': (1024,)}
QUALITY = 82


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def encode(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=QUALITY, optimize=True, progressive=True)
    return buf.getvalue()


def main(src_dir: str) -> None:
    with open(REG, encoding='utf-8', newline='') as f:
        rows = list(csv.DictReader(f, delimiter=';'))
    fields = list(rows[0].keys())
    srcs = {}
    for r in rows:
        data = open(os.path.join(src_dir, os.path.basename(r['url_source'])), 'rb').read()
        if sha(data) != r['sha256_source']:
            sys.exit(f"sha256 source différent pour {r['id']} : arrêt, rien n'est écrit")
        srcs[r['id']] = data
    sets = {}
    for r in rows:
        im = Image.open(io.BytesIO(srcs[r['id']]))
        im = im.convert('L') if r['carte'] == 'rough' else im.convert('RGB')
        s = sets.setdefault(r['asset'], {'maps': {}})
        os.makedirs(os.path.join(OUT, r['asset']), exist_ok=True)
        entry = {}
        for size in (1024, 512):
            if size not in SIZES[r['carte']]:
                r[f'sha256_{size}'] = ''
                r[f'derive_{size}'] = ''
                continue
            res = im if im.size == (size, size) else im.resize((size, size), Image.LANCZOS)
            b = encode(res)
            name = f"{r['carte']}_{size}.jpg"
            with open(os.path.join(OUT, r['asset'], name), 'wb') as g:
                g.write(b)
            r[f'sha256_{size}'] = sha(b)
            r[f'derive_{size}'] = f"apps/web/public/materials/{r['asset']}/{name}"
            entry[size] = {'url': f"/materials/{r['asset']}/{name}", 'bytes': len(b)}
        if r['carte'] == 'diff':
            s['meanColor'] = '#%02X%02X%02X' % im.resize((1, 1), Image.BOX).getpixel((0, 0))
        if r['carte'] == 'rough':
            s['roughMean'] = round(im.resize((1, 1), Image.BOX).getpixel((0, 0)) / 255, 3)
        s['maps'][r['carte']] = entry
    with open(REG, 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fields, delimiter=';', lineterminator='\n')
        w.writeheader()
        w.writerows(rows)
    out = ['/** GÉNÉRÉ par scripts/assets/derive_textures.py — ne pas modifier à la main (registre : docs/ASSETS_REGISTER.csv). */',
           "import type { TextureSet } from './types';", '',
           'export const TEXTURE_SETS: Readonly<Record<string, TextureSet>> = {']
    for asset in sorted(sets):
        s = sets[asset]
        maps = []
        for carte in ('diff', 'nor_gl', 'rough'):
            if carte not in s['maps']:
                continue
            lv = ', '.join(f"{size}: {{ url: {json.dumps(v['url'])}, bytes: {v['bytes']} }}" for size, v in sorted(s['maps'][carte].items(), reverse=True))
            maps.append(f"    {carte}: {{ {lv} }},")
        out.append(f"  {asset}: {{")
        out.append(f"    meanColor: {json.dumps(s['meanColor'])},")
        out.append(f"    roughMean: {s.get('roughMean', 'null')},")
        out.extend(maps)
        out.append('  },')
    out.append('};')
    os.makedirs(os.path.dirname(GEN), exist_ok=True)
    with open(GEN, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(out) + '\n')


if __name__ == '__main__':
    main(sys.argv[1])
