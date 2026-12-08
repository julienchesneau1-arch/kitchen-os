/** SEC-11 : la matrice des menaces reste maintenue — toute route couverte, toute preuve existante. */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROUTE_TABLE } from '../packages/server/src/api';

function testFiles(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e === 'out' || e === '.next') continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) testFiles(p, acc);
    else if (/\.(test|spec)\.ts$/.test(e)) acc.push(p);
  }
  return acc;
}

describe('matrice des menaces', () => {
  it('[L2-SEC-01][PRD-SEC-11] chaque route est couverte ; chaque menace citée existe ; chaque preuve citée est un test du dépôt ; registre des incidents présent', () => {
    const doc = readFileSync('docs/SECURITY.md', 'utf8');
    const threats = new Set([...doc.matchAll(/^\| (TM-\d{2}) \|/gm)].map((m) => m[1]!));
    expect(threats.size).toBeGreaterThan(0);
    const routeRows = new Map([...doc.matchAll(/^\| `(GET|POST|PATCH|DELETE) ([^`]+)` \| ([^|]+) \|$/gm)].map((m) => [`${m[1]} ${m[2]}`, m[3]!]));
    for (const r of ROUTE_TABLE) {
      const k = `${r.method} ${r.pattern}`;
      expect(routeRows.has(k), `route non couverte : ${k}`).toBe(true);
      for (const t of routeRows.get(k)!.split(',').map((x) => x.trim())) expect(threats.has(t), `${k} → ${t} inconnue`).toBe(true);
    }
    expect([...routeRows.keys()].sort()).toEqual(ROUTE_TABLE.map((r) => `${r.method} ${r.pattern}`).sort());
    const titles = testFiles('packages').concat(testFiles('apps/web'), testFiles('tests')).map((f) => readFileSync(f, 'utf8')).join('\n');
    for (const [, id] of doc.matchAll(/`\[((?:L\d+|T)\d*-?[A-Z0-9-]*)\]`/g)) expect(titles.includes(`[${id}]`), `preuve introuvable : ${id}`).toBe(true);
    expect(doc).toMatch(/## 4\. Registre des incidents/);
    expect(doc).toMatch(/Format : `INC-AAAA-NNN/);
  });
});
