/** Registre des règles métier non tranchées (D-R11-19) : configurables, jamais validées implicitement. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { configureRule, DEFAULT_BUSINESS_RULES, ruleIntegrityIssues, useRule } from '../src/index';

const ROOT = new URL('../../..', import.meta.url).pathname;
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

describe('règles métier configurables', () => {
  it('[L5-BIZ-01] registre : 9 règles issues des questions ouvertes, toutes NON VALIDÉES et non configurées ; exigences liées existantes', () => {
    const rules = Object.values(DEFAULT_BUSINESS_RULES);
    expect(rules.map((r) => r.id)).toEqual(['BR-DIM-USAGE', 'BR-SIDE-FINISH', 'BR-FILLER', 'BR-CORNER-PLAN', 'BR-HEIGHTS-PLINTH', 'BR-DEPTH-660', 'BR-WORKTOP', 'BR-PRICING', 'BR-FRONT-COMPOSITION']);
    for (const r of rules) expect([r.status, r.value, r.owner, r.validatedBy, r.decisionRef]).toEqual(['NOT_VALIDATED', null, 'Julien', null, null]);
    expect(ruleIntegrityIssues(DEFAULT_BUSINESS_RULES)).toEqual([]);
    const ids = new Set(readFileSync(join(ROOT, 'docs/requirements.csv'), 'utf8').split('\n').map((l) => l.split(';')[0]));
    expect(rules.flatMap((r) => r.affects).filter((a) => !ids.has(a))).toEqual([]);
    expect(rules.filter((r) => r.refs.length === 0)).toEqual([]);
  });

  it('[L5-BIZ-02] configurer ≠ valider : état CONFIGURED_NOT_VALIDATED, libellé explicite, registre d’origine intact ; validation forgée détectée', () => {
    const cfg = configureRule(DEFAULT_BUSINESS_RULES, 'BR-FILLER', { minMm: 50 });
    expect(useRule(DEFAULT_BUSINESS_RULES, 'BR-FILLER')).toMatchObject({ value: null, state: 'UNSET' });
    const u = useRule<{ minMm: number }>(cfg, 'BR-FILLER');
    expect(u).toMatchObject({ value: { minMm: 50 }, state: 'CONFIGURED_NOT_VALIDATED' });
    expect(u.label).toMatch(/NON VALIDÉE/);
    expect(cfg['BR-FILLER'].status).toBe('NOT_VALIDATED');
    expect(Object.isFrozen(cfg) && Object.isFrozen(DEFAULT_BUSINESS_RULES['BR-FILLER'])).toBe(true);
    const forged = { ...cfg, 'BR-FILLER': { ...cfg['BR-FILLER'], status: 'VALIDATED' as const } };
    expect(ruleIntegrityIssues(forged)).toEqual(['BR-FILLER : validée sans valeur, validateur, date ou décision']);
  });

  it('[L5-BIZ-03] aucun code produit ne valide une règle : aucune affectation de statut « VALIDATED » hors du registre (les comparaisons en lecture restent permises)', () => {
    const src = [...['packages'].flatMap((d) => readdirSync(join(ROOT, d)).map((p) => join(ROOT, d, p, 'src'))), join(ROOT, 'apps/web/app'), join(ROOT, 'apps/web/components'), join(ROOT, 'apps/web/lib')]
      .flatMap((d) => { try { return walk(d); } catch { return []; } })
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('business-rules.ts') && !f.endsWith('.test.ts'));
    expect(src.length).toBeGreaterThan(20);
    // Affectation = « status: 'VALIDATED' », « status = 'VALIDATED' » ou « state: 'VALIDATED' » ; « === 'VALIDATED' » est une lecture.
    const assigns = /\b(status|state)\s*[:=]\s*['"]VALIDATED['"]/;
    expect(src.filter((f) => assigns.test(readFileSync(f, 'utf8'))).map((f) => f.replace(ROOT, ''))).toEqual([]);
    expect(assigns.test("r = { status: 'VALIDATED' }") && !assigns.test("u.state === 'VALIDATED'")).toBe(true);
  });
});
