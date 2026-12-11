/**
 * Registre des briques open source (PRD V8 §1, §2, §3, §6) : docs/OSS_REGISTER.csv.
 * Contrôles : inventaire exhaustif des dépendances directes, licence = celle du verrou, arbitrage motivé,
 * SHA figé pour toute réutilisation ou tout benchmark, licence absente ou copyleft forte jamais réutilisée.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const HEADER = 'nom;type;source;version_ou_commit;licence;licence_verifiee;assets;sbom;vulnerabilites;decision;motif;preuve';
const DECISIONS = new Set(['BUILD', 'REUSE', 'BENCHMARK', 'HOLD', 'REJECT']);
// ASSET (P3b2b) : bibliothèque d'assets sans dépôt de code ; licence vérifiée sur sa page et registre par fichier (tests/assets-register.test.ts).
const TYPES = new Set(['DEPENDENCY_PROD', 'DEPENDENCY_DEV', 'CANDIDATE', 'METHOD', 'ASSET']);
const VERIF = new Set(['VERIFIEE_LOCK', 'VERIFIEE_CLONE', 'VERIFIEE_CLONE_R6', 'VERIFIEE_PAGE', 'ANNONCEE']);

type Row = Record<'nom' | 'type' | 'source' | 'version' | 'licence' | 'verif' | 'decision' | 'motif' | 'preuve', string> & { fields: number };
const [header, ...lines] = readFileSync(join(ROOT, 'docs/OSS_REGISTER.csv'), 'utf8').trimEnd().split('\n');
const rows: Row[] = lines.map((l): Row => {
  const f = l.split(';');
  return { nom: f[0] ?? '', type: f[1] ?? '', source: f[2] ?? '', version: f[3] ?? '', licence: f[4] ?? '', verif: f[5] ?? '', decision: f[9] ?? '', motif: f[10] ?? '', preuve: f[11] ?? '', fields: f.length };
});

/** Dépendances directes déclarées (hors paquets internes @kitchenos/*), avec leur nature prod/dev. */
const direct = (): Map<string, { version: string; prod: boolean }> => {
  const dirs = ['.', ...['apps', 'packages'].flatMap((d) => readdirSync(join(ROOT, d)).map((n) => `${d}/${n}`))];
  const out = new Map<string, { version: string; prod: boolean }>();
  for (const d of dirs) {
    const p = join(ROOT, d, 'package.json');
    if (!existsSync(p)) continue;
    const pkg = JSON.parse(readFileSync(p, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    for (const [deps, prod] of [[pkg.dependencies, true], [pkg.devDependencies, false]] as const) {
      for (const [name, version] of Object.entries(deps ?? {})) {
        if (name.startsWith('@kitchenos/')) continue;
        const prev = out.get(name);
        out.set(name, { version, prod: prod || (prev?.prod ?? false) });
      }
    }
  }
  return out;
};

describe('registre OSS', () => {
  it('[V8-S1][V8-S6] inventaire : chaque dépendance directe figure au registre, version et licence identiques au verrou ; aucune ligne périmée', () => {
    expect(header).toBe(HEADER);
    expect(rows.filter((r) => r.fields !== 12).map((r) => r.nom)).toEqual([]);
    const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')) as { packages: Record<string, { version?: string; license?: string }> };
    const deps = direct();
    const bad: string[] = [];
    for (const [name, { version, prod }] of deps) {
      const r = rows.find((x) => x.nom === name);
      if (!r) { bad.push(`${name} : absent du registre`); continue; }
      if (r.type !== (prod ? 'DEPENDENCY_PROD' : 'DEPENDENCY_DEV')) bad.push(`${name} : type ${r.type}`);
      if (r.version !== version) bad.push(`${name} : version ${r.version} ≠ ${version}`);
      const locked = lock.packages[`node_modules/${name}`];
      if (locked?.license !== r.licence) bad.push(`${name} : licence ${r.licence} ≠ verrou ${locked?.license}`);
      if (r.verif !== 'VERIFIEE_LOCK') bad.push(`${name} : licence non vérifiée au verrou`);
    }
    for (const r of rows.filter((x) => x.type.startsWith('DEPENDENCY_'))) if (!deps.has(r.nom)) bad.push(`${r.nom} : plus une dépendance directe`);
    expect(bad).toEqual([]);
  });

  it('[V8-S2] arbitrage : type et décision connus, motif et preuve renseignés pour chaque brique', () => {
    const bad = rows.flatMap((r) => [
      ...(TYPES.has(r.type) ? [] : [`${r.nom} : type ${r.type}`]),
      ...(DECISIONS.has(r.decision) ? [] : [`${r.nom} : décision ${r.decision}`]),
      ...(r.licence.trim() ? [] : [`${r.nom} : licence vide`]),
      ...(VERIF.has(r.verif) || (r.licence === 'ABSENTE' && r.verif === 'VERIFIEE_CLONE') ? [] : [`${r.nom} : vérification ${r.verif}`]),
      ...((r.verif === 'VERIFIEE_PAGE') === (r.type === 'ASSET') || r.verif === 'ANNONCEE' ? [] : [`${r.nom} : vérification ${r.verif} pour le type ${r.type}`]),
      ...(r.motif.trim() && r.preuve.trim() ? [] : [`${r.nom} : motif ou preuve vide`]),
      ...(/^https:\/\//.test(r.source) ? [] : [`${r.nom} : source ${r.source}`]),
    ]);
    expect(bad).toEqual([]);
  });

  it('[V8-S3] protocole : SHA figé et licence lue au clone pour toute réutilisation ou benchmark externe ; licence absente ou copyleft forte jamais réutilisée', () => {
    const bad: string[] = [];
    for (const r of rows.filter((x) => x.type === 'CANDIDATE' || x.type === 'METHOD')) {
      if (r.decision === 'REUSE' || r.decision === 'BENCHMARK') {
        if (!/^[0-9a-f]{40}$/.test(r.version)) bad.push(`${r.nom} : ${r.decision} sans SHA figé`);
        if (!r.verif.startsWith('VERIFIEE_CLONE')) bad.push(`${r.nom} : ${r.decision} sur licence ${r.verif}`);
      }
      if ((r.licence === 'ABSENTE' || /(^|[^L])GPL|AGPL|SSPL|BUSL/i.test(r.licence)) && !['HOLD', 'REJECT'].includes(r.decision)) bad.push(`${r.nom} : licence ${r.licence} → ${r.decision}`);
    }
    // La méthode Replica est figée au même SHA dans le registre et dans la procédure.
    const replica = rows.find((r) => r.nom === 'replica-skill');
    expect(replica?.decision).toBe('REUSE');
    expect(readFileSync(join(ROOT, 'docs/REPLICA_METHOD.md'), 'utf8')).toContain(replica?.version ?? '∅');
    expect(bad).toEqual([]);
  });
});
