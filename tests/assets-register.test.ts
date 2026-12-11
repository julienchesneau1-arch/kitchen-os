/**
 * Registre des assets de textures (P3b2b, PRD V8, addendum Living : « registre individuel licence / provenance / hash
 * obligatoire avant publication ») : docs/ASSETS_REGISTER.csv. Chaque fichier servi sous apps/web/public/materials/
 * est un dérivé enregistré (sha256 recalculé), de licence CC0-1.0, de source Poly Haven explicite (aucune API, aucune
 * collecte automatique) ; la table générée et la bibliothèque d'aspects n'en citent aucun autre.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ASPECTS, TEXTURE_SETS } from '../packages/materials/src/index';

const ROOT = new URL('..', import.meta.url).pathname;
const HEADER = 'id;asset;carte;url_source;page_source;auteur;licence;licence_page;date_acces;sha256_source;derive_1024;sha256_1024;derive_512;sha256_512;transformations';
const [header, ...lines] = readFileSync(join(ROOT, 'docs/ASSETS_REGISTER.csv'), 'utf8').trimEnd().split('\n');
const rows = lines.map((l) => {
  const f = l.split(';');
  return { id: f[0]!, asset: f[1]!, map: f[2]!, url: f[3]!, page: f[4]!, author: f[5]!, licence: f[6]!, licencePage: f[7]!, date: f[8]!, srcSha: f[9]!, d1024: f[10]!, s1024: f[11]!, d512: f[12]!, s512: f[13]!, transfo: f[14]!, fields: f.length };
});
const sha = (p: string) => createHash('sha256').update(readFileSync(join(ROOT, p))).digest('hex');
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

describe('registre des assets de textures', () => {
  it('[PRD-G5-06][V8-S6] chaque ligne : CC0-1.0, source Poly Haven explicite, auteur, date, sha256 source ; dérivés présents et empreintes recalculées', () => {
    expect(header).toBe(HEADER);
    const bad: string[] = [];
    for (const r of rows) {
      if (r.fields !== 15) bad.push(`${r.id} : ${r.fields} champs`);
      if (r.id !== `${r.asset}.${r.map}` || !['diff', 'nor_gl', 'rough'].includes(r.map)) bad.push(`${r.id} : identifiant`);
      if (r.licence !== 'CC0-1.0' || r.licencePage !== 'https://polyhaven.com/license') bad.push(`${r.id} : licence ${r.licence}`);
      if (!r.url.startsWith(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${r.asset}/`)) bad.push(`${r.id} : URL ${r.url}`);
      if (r.page !== `https://polyhaven.com/a/${r.asset}`) bad.push(`${r.id} : page ${r.page}`);
      if (!r.author.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !/^[0-9a-f]{64}$/.test(r.srcSha) || !r.transfo.trim()) bad.push(`${r.id} : provenance incomplète`);
      if (r.d1024 !== `apps/web/public/materials/${r.asset}/${r.map}_1024.jpg` || sha(r.d1024) !== r.s1024) bad.push(`${r.id} : dérivé 1024`);
      if (r.d512 && (r.d512 !== `apps/web/public/materials/${r.asset}/${r.map}_512.jpg` || sha(r.d512) !== r.s512)) bad.push(`${r.id} : dérivé 512`);
      if (!r.d512 && r.s512) bad.push(`${r.id} : empreinte 512 sans fichier`);
    }
    expect(bad).toEqual([]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it('[PRD-G5-06][PRD-G5-12] aucun fichier servi hors registre ; table générée = registre (URL, octets) ; aspects sans texture orpheline', () => {
    const registered = new Set(rows.flatMap((r) => [r.d1024, ...(r.d512 ? [r.d512] : [])]));
    const served = walk(join(ROOT, 'apps/web/public/materials')).map((f) => relative(ROOT, f));
    expect(served.filter((f) => !registered.has(f))).toEqual([]);
    expect([...registered].filter((f) => !served.includes(f))).toEqual([]);
    expect(Object.keys(TEXTURE_SETS).sort()).toEqual([...new Set(rows.map((r) => r.asset))].sort());
    const bad: string[] = [];
    for (const [asset, set] of Object.entries(TEXTURE_SETS)) {
      for (const map of ['diff', 'nor_gl', 'rough'] as const) {
        for (const [size, lvl] of Object.entries(set[map] ?? {})) {
          const file = `apps/web/public${lvl!.url}`;
          if (!registered.has(file) || lvl!.url !== `/materials/${asset}/${map}_${size}.jpg`) bad.push(`${asset}.${map}@${size} : hors registre`);
          else if (statSync(join(ROOT, file)).size !== lvl!.bytes) bad.push(`${asset}.${map}@${size} : octets`);
        }
      }
    }
    for (const a of ASPECTS) {
      if (!/^Aspect /.test(a.label)) bad.push(`${a.id} : libellé « ${a.label} » (un aspect, jamais une matière ni une marque)`);
      if (!a.texture) continue;
      const set = TEXTURE_SETS[a.texture.set];
      if (!set) { bad.push(`${a.id} : jeu ${a.texture.set} absent`); continue; }
      for (const m of a.texture.maps) if (!set[m]?.[1024]) bad.push(`${a.id} : carte ${m} absente`);
      if (!(a.texture.tileMm > 0)) bad.push(`${a.id} : échelle physique`);
    }
    expect(bad).toEqual([]);
    expect(ASPECTS.length).toBeLessThanOrEqual(20);
  });

  it('[V8-S3] Poly Haven au registre OSS : type ASSET, décision REUSE, preuve = ce registre ; aucun téléchargement à l’exécution', () => {
    const oss = readFileSync(join(ROOT, 'docs/OSS_REGISTER.csv'), 'utf8').split('\n').map((l) => l.split(';'));
    const ph = oss.find((f) => f[0] === 'Poly Haven');
    expect(ph?.[1]).toBe('ASSET');
    expect(ph?.[9]).toBe('REUSE');
    expect(ph?.[4]).toBe('CC0-1.0');
    expect(ph?.[11]).toContain('docs/ASSETS_REGISTER.csv');
    const web = ['app', 'components', 'lib'].flatMap((d) => walk(join(ROOT, 'apps/web', d)));
    for (const f of web) expect(readFileSync(f, 'utf8'), f).not.toMatch(/polyhaven\.(com|org)/);
  });
});
