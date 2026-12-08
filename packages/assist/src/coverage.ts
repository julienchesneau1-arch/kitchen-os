/**
 * Mesure de couverture du corpus (PRD CAT-02) : part des cas pour lesquels au moins une proposition générée
 * couvre tous les besoins déclarés sans aucun conflit certain. Mesure brute publiée telle quelle ; la cible de
 * 80 % reste une HYPOTHÈSE (H-36) tant qu'aucun corpus réel n'est disponible.
 */
import type { ProjectContent } from '@kitchenos/domain';
import type { Catalog } from '@kitchenos/catalog';
import { DEFAULT_PARAMS, evaluateProject } from '@kitchenos/rules';
import { applyProposal } from './apply';
import type { Needs } from './generator';
import { CONFLICT_RULES, coveredNeeds, generateLayouts } from './generator';

export interface CoverageCase {
  readonly id: string;
  readonly description: string;
  readonly content: ProjectContent;
  readonly needs: Needs;
}

export interface CoverageReport {
  readonly format: 'kitchenos.corpus-coverage/1';
  readonly corpusVersion: string;
  readonly catalog: { readonly id: string; readonly version: string };
  readonly target: { readonly rate: number; readonly status: string };
  readonly total: number;
  readonly covered: number;
  /** Arrondi au millième. */
  readonly rate: number;
  readonly cases: readonly {
    readonly id: string;
    readonly description: string;
    readonly covered: boolean;
    readonly proposals: readonly { readonly strategy: string; readonly signature: string; readonly moduleCount: number; readonly missing: readonly string[]; readonly conflictFails: number }[];
    readonly skipped: readonly { readonly strategy: string; readonly reason: string }[];
  }[];
}

const AT = '2026-12-08T10:00:00.000Z';

export async function measureCoverage(corpusVersion: string, cases: readonly CoverageCase[], catalog: Catalog): Promise<CoverageReport> {
  const out: CoverageReport['cases'][number][] = [];
  for (const c of cases) {
    const gen = await generateLayouts(c.content, catalog, { needs: c.needs });
    const proposals: CoverageReport['cases'][number]['proposals'][number][] = [];
    for (const p of gen.proposals) {
      const applied = await applyProposal(c.content, p, catalog, { confirmed: true, at: AT });
      const conflictFails = applied.ok
        ? evaluateProject(applied.content, DEFAULT_PARAMS, catalog).results.filter((r) => r.status === 'FAIL' && CONFLICT_RULES.has(r.ruleId)).length
        : -1;
      proposals.push({ strategy: p.strategy, signature: p.signature, moduleCount: p.modules.length, missing: coveredNeeds(p, catalog, c.needs).missing, conflictFails });
    }
    out.push({
      id: c.id,
      description: c.description,
      covered: proposals.some((p) => p.missing.length === 0 && p.conflictFails === 0),
      proposals,
      skipped: gen.skipped.map((s) => ({ strategy: s.strategy, reason: s.reason.text })),
    });
  }
  const covered = out.filter((x) => x.covered).length;
  return {
    format: 'kitchenos.corpus-coverage/1',
    corpusVersion,
    catalog: { id: catalog.catalogId, version: catalog.version },
    target: { rate: 0.8, status: 'HYPOTHÈSE H-36 (PRD CAT-02) — corpus synthétique, non représentatif de clients réels' },
    total: out.length,
    covered,
    rate: out.length ? Math.round((covered / out.length) * 1000) / 1000 : 0,
    cases: out,
  };
}
