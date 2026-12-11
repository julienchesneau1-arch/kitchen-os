/**
 * Registre de réutilisation (consigne Julien 10/12, PRD V8 §2–§3) : docs/REUSE_LEDGER.md.
 * Le registre ne peut pas dériver des package.json ni du registre OSS : composants, dépendances,
 * versions, licences et statuts sont recoupés ici.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const ledger = readFileSync(join(ROOT, 'docs/REUSE_LEDGER.md'), 'utf8');
const notices = existsSync(join(ROOT, 'THIRD_PARTY_NOTICES.md')) ? readFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8') : '';

/** Lignes d'un tableau markdown dont l'en-tête commence par `firstHeader`. */
const table = (src: string, firstHeader: string): string[][] => {
  const lines = src.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`| ${firstHeader} |`));
  if (start < 0) return [];
  const out: string[][] = [];
  for (const l of lines.slice(start + 2)) {
    if (!l.startsWith('|')) break;
    out.push(l.slice(1, -1).split('|').map((c) => c.trim()));
  }
  return out;
};
const list = (cell: string): string[] => (cell === '—' ? [] : cell.split(',').map((x) => x.trim()));

type OssRow = { type: string; version: string; licence: string; verif: string; decision: string };
const oss = new Map<string, OssRow>(
  readFileSync(join(ROOT, 'docs/OSS_REGISTER.csv'), 'utf8').trimEnd().split('\n').slice(1).map((l) => {
    const f = l.split(';');
    return [f[0] ?? '', { type: f[1] ?? '', version: f[3] ?? '', licence: f[4] ?? '', verif: f[5] ?? '', decision: f[9] ?? '' }];
  }),
);
const STATUS_OF: Record<string, string> = { REUSE: 'UTILISÉ', BENCHMARK: 'CONSULTÉ', REJECT: 'REJETÉ', HOLD: 'HOLD' };
const PERMISSIVE = /^(MIT|ISC|Apache-2\.0|BSD-[23]-Clause|CC0|Unlicense)$/;

describe('registre de réutilisation', () => {
  it('[L5-REUSE-01][V8-S1][V8-S2] chaque composant KitchenOS est classé, ses dépendances tierces sont exactement celles de son package.json, chaque concept cité a été lu au clone', () => {
    const comps = table(ledger, 'composant');
    const dirs = ['apps', 'packages'].flatMap((d) => readdirSync(join(ROOT, d)).map((n) => `${d}/${n}`)).filter((d) => existsSync(join(ROOT, d, 'package.json')));
    expect(comps.map((c) => c[0]).sort()).toEqual([...dirs].sort());
    const bad: string[] = [];
    for (const [dir = '', status = '', deps = '', concepts = '', motif = ''] of comps) {
      if (!['BUILT', 'ADAPTED', 'REUSED'].includes(status)) bad.push(`${dir} : statut ${status}`);
      if (!motif) bad.push(`${dir} : motif vide`);
      const pkg = JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
      const actual = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((n) => !n.startsWith('@kitchenos/')).sort();
      if (JSON.stringify(list(deps).sort()) !== JSON.stringify(actual)) bad.push(`${dir} : dépendances ${deps} ≠ ${actual.join(', ') || '—'}`);
      for (const c of list(concepts)) {
        const r = oss.get(c);
        if (!r) bad.push(`${dir} : concept ${c} absent du registre OSS`);
        else if (!r.verif.startsWith('VERIFIEE_CLONE') || !/^[0-9a-f]{40}$/.test(r.version)) bad.push(`${dir} : concept ${c} non lu au clone à SHA figé`);
        else if (!['BENCHMARK', 'REJECT', 'REUSE'].includes(r.decision)) bad.push(`${dir} : concept ${c} en ${r.decision}`);
        // Source dont du code est adapté (décision REUSE) : licence permissive obligatoire.
        else if (r.decision === 'REUSE' && !PERMISSIVE.test(r.licence)) bad.push(`${dir} : source ${c} REUSE sous licence ${r.licence}`);
      }
      // Code tiers adapté : au moins une source REUSE (SHA figé, licence permissive lue au clone), notice tierce présente.
      if (status === 'ADAPTED') {
        const srcs = list(concepts).map((c) => oss.get(c)).filter((r) => r?.decision === 'REUSE');
        if (!srcs.length) bad.push(`${dir} : ADAPTED sans source REUSE permissive`);
        for (const c of list(concepts).filter((x) => oss.get(x)?.decision === 'REUSE')) {
          if (!notices.includes(oss.get(c)!.version)) bad.push(`${dir} : notice tierce absente pour ${c}`);
        }
      }
    }
    expect(bad).toEqual([]);
    // Bilan déclaré en tête = décompte réel.
    const adapted = comps.filter((c) => c[1] === 'ADAPTED').length;
    expect(ledger).toContain(`**${adapted} composant ADAPTED**`);
  });

  it('[L5-REUSE-02][V8-S3][V8-S6] dépôts tiers : version, licence et statut identiques au registre OSS ; toute brique REUSE ou BENCHMARK y figure', () => {
    const repos = table(ledger, 'dépôt');
    const bad: string[] = [];
    for (const [name = '', version = '', licence = '', status = '', usage = ''] of repos) {
      const r = oss.get(name);
      if (!r) { bad.push(`${name} : absent du registre OSS`); continue; }
      if (r.version !== version) bad.push(`${name} : version ${version} ≠ ${r.version}`);
      if (r.licence !== licence) bad.push(`${name} : licence ${licence} ≠ ${r.licence}`);
      if (STATUS_OF[r.decision] !== status) bad.push(`${name} : statut ${status} ≠ décision ${r.decision}`);
      if (!usage) bad.push(`${name} : usage vide`);
    }
    const listed = new Set(repos.map((r) => r[0]));
    for (const [name, r] of oss) if ((r.decision === 'REUSE' || r.decision === 'BENCHMARK') && !listed.has(name)) bad.push(`${name} : ${r.decision} absent du registre de réutilisation`);
    expect(bad).toEqual([]);
  });
});
