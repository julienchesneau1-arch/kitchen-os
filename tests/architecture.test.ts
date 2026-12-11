/**
 * Garde-fous d'architecture (ADR-001) : le noyau géométrique n'importe rien ; aucun paquet métier
 * n'importe React/Next ; aucun appel réseau ni LLM dans les paquets ; aucun champ prix dans le modèle.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
/** Seul fichier de code autorisé à nommer la CAO cible, pour déclarer la non-compatibilité (ADR-004 §7). */
const COMPAT = join(ROOT, 'packages/passport/src/w0-compat.ts');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
const imports = (src: string) => [...src.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]!);
const pkgSrc = (name: string) => files(join(ROOT, 'packages', name, 'src'));

describe('Architecture', () => {
  it('[L1-ARCH-01][PRD-ARC-01] le noyau géométrique n’importe aucun module (zéro dépendance)', () => {
    for (const f of pkgSrc('geometry')) {
      const ext = imports(readFileSync(f, 'utf8')).filter((s) => !s.startsWith('.'));
      expect({ f, ext }).toEqual({ f, ext: [] });
    }
  });

  it('[L1-ARCH-02] aucun paquet métier n’importe React, Next ou un client réseau', () => {
    const forbidden = /^(react|react-dom|next)(\/|$)|^(axios|node-fetch|undici)$|@anthropic-ai|openai|@supabase/;
    for (const p of ['geometry', 'domain', 'rules', 'passport', 'fixtures', 'catalog', 'layout', 'assist', 'materials']) {
      for (const f of pkgSrc(p)) {
        const src = readFileSync(f, 'utf8');
        expect(imports(src).filter((s) => forbidden.test(s)), f).toEqual([]);
        expect(/\bfetch\s*\(|XMLHttpRequest|WebSocket\s*\(/.test(src), `${f} : appel réseau`).toBe(false);
      }
    }
  });

  it('[L1-ARCH-03][L2-ARCH-01] web : seul lib/api-client.ts appelle le réseau, en même origine /api/ uniquement', () => {
    const web = ['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d))).filter((f) => !f.endsWith('.test.ts'));
    for (const f of web) {
      const src = readFileSync(f, 'utf8');
      expect(/XMLHttpRequest|WebSocket\s*\(|sendBeacon|EventSource\s*\(/.test(src), f).toBe(false);
      if (!f.endsWith('lib/api-client.ts')) expect(/\bfetch\s*\(/.test(src), `${f} : fetch hors api-client`).toBe(false);
    }
    const client = readFileSync(join(ROOT, 'apps/web/lib/api-client.ts'), 'utf8');
    expect(client).not.toMatch(/https?:\/\//);
    expect(client).toMatch(/assertSameOrigin\(path\)/);
    // Jetons jamais dans l'URL : aucun paramètre de requête nommé token/k/t.
    expect(client).not.toMatch(/[?&](token|k|t)=/);
  });

  it('[L1-ARCH-04] D01 : le modèle de domaine ne porte aucun champ de prix cuisine', () => {
    const model = readFileSync(join(ROOT, 'packages/domain/src/model.ts'), 'utf8');
    expect(model).not.toMatch(/\b(price|unitPrice|prix|tarif|quote|devis)\w*\s*[?]?:/i);
  });

  it('[L1-ARCH-05][V6-T14][V7-19][V10-C12] aucun export nommé Winner tant que G0 n’est pas qualifié (code applicatif et paquets)', () => {
    const src = [...['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d))),
      ...['geometry', 'domain', 'rules', 'passport', 'fixtures'].flatMap(pkgSrc)];
    // Exception unique et auditée (ADR-004 §7, D-R11-09) : w0-compat.ts déclare la NON-compatibilité exigée par R11.
    expect(src.filter((f) => /winner/i.test(readFileSync(f, 'utf8')) && f !== COMPAT)).toEqual([]);
    const lines = readFileSync(COMPAT, 'utf8').split('\n').filter((l) => /winner/i.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      // Chaque mention est négative ou de statut non qualifié ; aucune affirmation de compatibilité.
      expect(l, l).toMatch(/NON_COMPATIBLE|NOT_VERIFIED|HOLD|BLOCKED|non compatible|nommer la CAO|aucun/i);
      expect(l, l).not.toMatch(/(?<!non |NON_)compatible avec winner|winner[- ]compatible|export(?:er)? (?:vers|pour) winner|\.winner\b/i);
    }
  });

  it('[PRD-ARC-06] dépendances épinglées à une version exacte, verrou présent, scans licences et vulnérabilités branchés', () => {
    const manifests = ['package.json', ...readdirSync(join(ROOT, 'packages')).map((d) => `packages/${d}/package.json`),
      ...readdirSync(join(ROOT, 'apps')).map((d) => `apps/${d}/package.json`)];
    for (const m of manifests) {
      const pkg = JSON.parse(readFileSync(join(ROOT, m), 'utf8')) as Record<string, Record<string, string> | undefined>;
      for (const deps of [pkg['dependencies'], pkg['devDependencies']]) {
        for (const [name, v] of Object.entries(deps ?? {})) expect(/^\d+\.\d+\.\d+$/.test(v), `${m} ${name}@${v}`).toBe(true);
      }
    }
    expect(statSync(join(ROOT, 'package-lock.json')).isFile()).toBe(true);
    const verify = readFileSync(join(ROOT, 'scripts/verify.mjs'), 'utf8');
    expect(verify).toMatch(/npm-audit/);
    expect(verify).toMatch(/license-scan/);
  });

  it('[L2-ARCH-02][PRD-NO-01][V11-UX09] aucune fonction de devis, prix, commande, paiement ni commission (modèle, schéma SQL, routes, dépendances)', async () => {
    const sql = readFileSync(join(ROOT, 'packages/server/src/migrations.ts'), 'utf8');
    expect(sql).not.toMatch(/\b(price|prix|tarif|quote|devis|order_|orders|commande|commission|payment|paiement|invoice|facture|checkout)\w*\s+(text|int|integer|bigint|numeric|jsonb|boolean|timestamptz)/i);
    const { ROUTE_TABLE } = await import('../packages/server/src/api');
    for (const r of ROUTE_TABLE) expect(r.pattern, r.pattern).not.toMatch(/quote|devis|order|commande|payment|paiement|checkout|commission|price|prix|invoice|catalog/i);
    const manifests = ['package.json', ...readdirSync(join(ROOT, 'packages')).map((d) => `packages/${d}/package.json`), ...readdirSync(join(ROOT, 'apps')).map((d) => `apps/${d}/package.json`)];
    for (const m of manifests) {
      const pkg = JSON.parse(readFileSync(join(ROOT, m), 'utf8')) as Record<string, Record<string, string> | undefined>;
      const names = [...Object.keys(pkg['dependencies'] ?? {}), ...Object.keys(pkg['devDependencies'] ?? {})];
      expect(names.filter((n) => /stripe|paypal|adyen|mollie|braintree|lemonsqueezy|paddle/i.test(n)), m).toEqual([]);
    }
  });

  it('[L2-ARCH-03][PRD-NO-02][V10-C16][V11-UX09] aucune référence propriétaire ni outil de scraping ; le serveur n’émet aucune requête sortante', () => {
    const code = [...['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d))),
      ...readdirSync(join(ROOT, 'packages')).flatMap(pkgSrc)];
    expect(code.filter((f) => /homebyme|beckermann/i.test(readFileSync(f, 'utf8')))).toEqual([]);
    expect(code.filter((f) => /winner/i.test(readFileSync(f, 'utf8')) && f !== COMPAT)).toEqual([]);
    for (const f of pkgSrc('server')) {
      const src = readFileSync(f, 'utf8');
      expect(/\bfetch\s*\(|https?\.request|https?\.get\(|net\.connect|tls\.connect|dgram|node:dns/.test(src), `${f} : requête sortante`).toBe(false);
    }
    const manifests = readdirSync(join(ROOT, 'packages')).map((d) => `packages/${d}/package.json`).concat(readdirSync(join(ROOT, 'apps')).map((d) => `apps/${d}/package.json`));
    for (const m of manifests) {
      const pkg = JSON.parse(readFileSync(join(ROOT, m), 'utf8')) as Record<string, Record<string, string> | undefined>;
      expect(Object.keys(pkg['dependencies'] ?? {}).filter((n) => /cheerio|jsdom|puppeteer|playwright|axios|got|node-fetch|undici|crawler|scrape/i.test(n)), m).toEqual([]);
    }
  });

  it('[L2-ARCH-04] le paquet serveur n’est jamais importé par l’application web (pas de base de données dans le navigateur)', () => {
    const web = ['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d)));
    for (const f of web) expect(imports(readFileSync(f, 'utf8')).filter((s) => /@kitchenos\/server|pglite|node:/.test(s)), f).toEqual([]);
  });

  it('[L5-STG-04][V10-C16] staging catalogue : aucune dépendance, jamais importé par l’application web ni par un paquet métier', () => {
    for (const f of pkgSrc('catalog-staging')) expect(imports(readFileSync(f, 'utf8')).filter((s) => !s.startsWith('.')), f).toEqual([]);
    const consumers = [
      ...['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d))),
      ...readdirSync(join(ROOT, 'packages')).filter((p) => p !== 'catalog-staging').flatMap(pkgSrc),
    ];
    for (const f of consumers) expect(imports(readFileSync(f, 'utf8')).filter((s) => /catalog-staging/.test(s)), f).toEqual([]);
    for (const m of ['apps/web/package.json', ...readdirSync(join(ROOT, 'packages')).map((p) => `packages/${p}/package.json`)]) {
      const pkg = JSON.parse(readFileSync(join(ROOT, m), 'utf8')) as Record<string, Record<string, string> | undefined>;
      expect(Object.keys({ ...(pkg['dependencies'] ?? {}), ...(pkg['devDependencies'] ?? {}) }).filter((n) => /catalog-staging/.test(n)), m).toEqual([]);
    }
  });

  it('[L3-ARCH-01][V6-T18][V7-12][V7-21] le faux assistant n’est importé que par les tests ; aucun SDK de modèle de langage dans le dépôt', () => {
    const app = [
      ...readdirSync(join(ROOT, 'packages')).flatMap((p) => files(join(ROOT, 'packages', p, 'src'))),
      ...['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d))).filter((f) => !f.endsWith('.test.ts')),
    ];
    for (const f of app) {
      if (f.endsWith(join('assist', 'src', 'testing.ts'))) continue;
      expect(imports(readFileSync(f, 'utf8')).filter((s) => /assist\/testing|^\.\/testing$/.test(s)), f).toEqual([]);
    }
    for (const m of ['package.json', ...readdirSync(join(ROOT, 'packages')).map((p) => `packages/${p}/package.json`), 'apps/web/package.json']) {
      const pkg = JSON.parse(readFileSync(join(ROOT, m), 'utf8')) as Record<string, Record<string, string> | undefined>;
      const deps = Object.keys({ ...(pkg['dependencies'] ?? {}), ...(pkg['devDependencies'] ?? {}) });
      expect(deps.filter((n) => /anthropic|openai|langchain|mistral|cohere|ollama|llama|transformers/i.test(n)), m).toEqual([]);
    }
  });

  it('[PRD-G3-05][L7-3D-05] couches 3D séparées : la géométrie n’importe ni l’apparence ni le décor ; ni l’une ni l’autre n’importe la W0, le Passport, le domaine, la scène, les règles ou le catalogue', () => {
    const dir = join(ROOT, 'apps/web/lib/scene3d');
    const of = (f: string) => imports(readFileSync(join(dir, f), 'utf8'));
    expect(of('geometry.ts').filter((x) => /appearance|decor/.test(x))).toEqual([]);
    for (const f of ['appearance.ts', 'decor.ts']) expect(of(f).filter((x) => /@kitchenos\/(passport|domain|layout|rules|catalog)/.test(x)), f).toEqual([]);
  });

  it('[PRD-G4-04][L7-3D-11] pièces paramétriques : couche de rendu sans apparence ni décor ; ni le Passport ni la W0 ne lisent la vue 3D (le style n’atteint aucun export)', () => {
    const dir = join(ROOT, 'apps/web/lib/scene3d');
    const of = (f: string) => imports(readFileSync(join(dir, f), 'utf8'));
    expect(of('parts.ts').filter((x) => /appearance|decor|@kitchenos\/(passport|rules)|three/.test(x))).toEqual([]);
    for (const f of pkgSrc('passport')) expect(imports(readFileSync(f, 'utf8')).filter((x) => /scene3d|apps\/web/.test(x)), f).toEqual([]);
  });

  it('[L3-ARCH-02][PRD-ARC-07] 3D : three.js épinglé, licence MIT vérifiée, chargé à la demande par la seule vue 3D ; ADR-003 couvre les 5 critères', () => {
    const web = JSON.parse(readFileSync(join(ROOT, 'apps/web/package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(web.dependencies['three']).toMatch(/^\d+\.\d+\.\d+$/);
    const lic = JSON.parse(readFileSync(join(ROOT, 'node_modules/three/package.json'), 'utf8')) as { license: string; version: string };
    expect(lic.license).toBe('MIT');
    expect(lic.version).toBe(web.dependencies['three']);
    const users = [
      ...readdirSync(join(ROOT, 'packages')).flatMap((p) => files(join(ROOT, 'packages', p, 'src'))),
      ...['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d))),
    ].filter((f) => /['"]three(\/[^'"]*)?['"]/.test(readFileSync(f, 'utf8')));
    // P3b2b : le cache de matières nomme les types de three mais reçoit le module de Studio3D (injection), sans import à l'exécution.
    const CACHE = 'apps/web/lib/scene3d/material-cache.ts';
    expect(users.map((f) => f.replace(ROOT, ''))).toEqual(['apps/web/components/Studio3D.tsx', CACHE]);
    // Chargement différé uniquement (aucun import statique de three) : le premier écran n'embarque pas le moteur 3D.
    expect(imports(readFileSync(join(ROOT, 'apps/web/components/Studio3D.tsx'), 'utf8')).filter((s) => /^three/.test(s))).toEqual([]);
    const cache = readFileSync(join(ROOT, CACHE), 'utf8');
    expect(imports(cache).filter((s) => /^three/.test(s))).toEqual([]);
    expect(cache).not.toMatch(/await\s+import\(\s*['"]three/);
    const cacheUsers = ['app', 'components', 'lib'].flatMap((d) => files(join(ROOT, 'apps/web', d))).filter((f) => imports(readFileSync(f, 'utf8')).some((s) => s.endsWith('scene3d/material-cache')));
    expect(cacheUsers.map((f) => f.replace(ROOT, ''))).toEqual(['apps/web/components/Studio3D.tsx']);
    const adr = readFileSync(join(ROOT, 'docs/adr/ADR-003-studio-3d-scene-unique.md'), 'utf8');
    for (const k of ['Coût', 'Licence', 'Export', 'Fidélité', 'Accessibilité']) expect(adr, k).toContain(k);
  });
});
