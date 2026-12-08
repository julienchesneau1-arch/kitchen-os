/**
 * Passport : instantané figé d'une révision donnée (PRD S08). Lié au contenu par empreinte.
 * Le Passport est un DOSSIER DE PRÉPARATION : ni faisabilité, ni métré certifié, ni devis.
 */
import type { BudgetDeclaration, ProjectContent, UnknownReason } from '@kitchenos/domain';
import { canonicalJson, contentChecksum, deepFreeze, sha256Hex } from '@kitchenos/domain';
import { evaluateProject, summarize } from '@kitchenos/rules';
import type { RuleParams, RuleResult, RuleStatus } from '@kitchenos/rules';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { buildScene, sceneDigest } from '@kitchenos/layout';
import { publishableContent } from './publish';
import type { Withheld } from './publish';

/**
 * 0.2 (L2) : découverte, sources publiables, historique des révisions, contenu publié distinct de la révision.
 * 0.3 (L3) : implantation (scène unique + empreinte), règles d'implantation, catalogue générique, schéma source.
 */
export const PASSPORT_SCHEMA = 'kitchenos.passport/0.3' as const;
export const EXPORT_FORMAT = 'kitchenos.passport-export/0.3' as const;
export const GENERATOR = Object.freeze({ name: 'kitchenos-passport', version: '0.3.0' });

export interface HistoryEntry {
  readonly revision: number;
  readonly createdAt: string;
  readonly contentChecksum: string;
}

export const DISCLAIMERS: readonly string[] = Object.freeze([
  'Dossier de préparation établi à partir de données déclarées. Ce n’est ni un métré certifié, ni un devis, ni une validation de faisabilité.',
  'Les cotes affichées sont les valeurs saisies ; ne pas mesurer sur le plan. Le métré professionnel reste obligatoire avant toute exécution.',
  'Aucun prix n’est calculé par KitchenOS : le prix est exclusivement établi par le professionnel (décision D01).',
  'Données de démonstration fictives lorsque la provenance indique « fixture_synthetic ».',
]);

export interface UnknownField {
  readonly path: string;
  readonly reason: UnknownReason;
}

export interface PassportSnapshot {
  readonly schema: typeof PASSPORT_SCHEMA;
  readonly generator: typeof GENERATOR;
  readonly projectId: string;
  readonly projectName: string;
  readonly revision: number;
  /** Empreinte du contenu COMPLET de la révision (traçabilité serveur). */
  readonly revisionChecksum: string;
  /** Empreinte du contenu PUBLIÉ dans cet export (sources non autorisées retirées). */
  readonly contentChecksum: string;
  readonly withheld: Withheld;
  /** Révisions 1..revision connues au moment de la génération (PRD V2 §3 F : historique et version). */
  readonly history: readonly HistoryEntry[];
  readonly generatedAt: string;
  readonly ruleset: { readonly id: string; readonly version: string; readonly params: RuleParams };
  /** Version de schéma de la révision STOCKÉE (≠ schéma courant si migrée à la lecture, ADR-003). */
  readonly sourceSchemaVersion: number;
  readonly layout: {
    readonly moduleCount: number;
    /** Empreinte de la scène unique dont dérivent plan 2D, vue 3D et pages du dossier (PRD T09, DATA-03). */
    readonly sceneDigest: string;
    readonly catalog: { readonly id: string; readonly version: string };
    readonly rulesets: readonly { readonly id: string; readonly version: string }[];
  };
  readonly derived: {
    readonly traceStatus: string;
    readonly areaMm2: number | null;
    readonly areaRefusal: string | null;
    readonly perimeterMm: number | null;
    readonly closureErrorMm: number | null;
  };
  readonly counts: Readonly<Record<RuleStatus, number>>;
  readonly technicalExportBlocked: boolean;
  readonly results: readonly RuleResult[];
  readonly unknowns: readonly UnknownField[];
  readonly budget: BudgetDeclaration;
  readonly disclaimers: readonly string[];
}

/** Parcourt le contenu et liste toute valeur `kind: 'unknown'`. O(taille du contenu). */
export function collectUnknowns(value: unknown, path = '$'): UnknownField[] {
  if (value === null || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap((v, i) => collectUnknowns(v, `${path}[${i}]`));
  const o = value as Record<string, unknown>;
  if (o['kind'] === 'unknown' && typeof o['unknownReason'] === 'string') {
    return [{ path, reason: o['unknownReason'] as UnknownReason }];
  }
  return Object.keys(o)
    .filter((k) => k !== 'provenance')
    .sort()
    .flatMap((k) => collectUnknowns(o[k], `${path}.${k}`));
}

export async function buildSnapshot(args: {
  projectId: string;
  revision: number;
  content: ProjectContent;
  generatedAt: string;
  params?: RuleParams;
  history?: readonly HistoryEntry[];
  /** Schéma de la révision stockée avant migration à la lecture (défaut : schéma du contenu). */
  sourceSchemaVersion?: number;
}): Promise<PassportSnapshot> {
  const published = publishableContent(args.content);
  const evaluation = evaluateProject(args.content, args.params, GENERIC_CATALOG);
  const digest = await sceneDigest(buildScene(args.content, evaluation.analysis));
  const summary = summarize(evaluation.results);
  const a = evaluation.analysis;
  return deepFreeze(
    structuredClone({
      schema: PASSPORT_SCHEMA,
      generator: GENERATOR,
      projectId: args.projectId,
      projectName: args.content.name,
      revision: args.revision,
      revisionChecksum: await contentChecksum(args.content),
      contentChecksum: await contentChecksum(published.content),
      withheld: published.withheld,
      history: (args.history ?? []).filter((h) => h.revision <= args.revision),
      generatedAt: args.generatedAt,
      ruleset: { id: evaluation.rulesetId, version: evaluation.rulesetVersion, params: evaluation.params },
      sourceSchemaVersion: args.sourceSchemaVersion ?? args.content.schemaVersion,
      layout: {
        moduleCount: args.content.layout.modules.length,
        sceneDigest: digest,
        catalog: evaluation.catalog,
        rulesets: evaluation.rulesets,
      },
      derived: {
        traceStatus: a.trace.status,
        areaMm2: a.area.ok ? a.area.areaMm2 : null,
        areaRefusal: a.area.ok ? null : a.area.reason,
        perimeterMm: a.perimeterMm,
        closureErrorMm: a.trace.closureErrorMm,
      },
      counts: summary.counts,
      technicalExportBlocked: summary.technicalExportBlockers.length > 0,
      results: evaluation.results,
      unknowns: collectUnknowns(published.content),
      budget: args.content.budget,
      disclaimers: DISCLAIMERS,
    }),
  );
}

export interface PassportExport {
  readonly format: typeof EXPORT_FORMAT;
  readonly snapshot: PassportSnapshot;
  readonly content: ProjectContent;
  readonly exportChecksum: string;
}

/** `content` : contenu complet de la révision ; seul le contenu publiable est exporté. */
export async function buildJsonExport(snapshot: PassportSnapshot, fullContent: ProjectContent): Promise<PassportExport> {
  const content = publishableContent(fullContent).content;
  if ((await contentChecksum(content)) !== snapshot.contentChecksum) throw new Error('snapshot_content_mismatch');
  const exportChecksum = `sha256:${await sha256Hex(canonicalJson({ format: EXPORT_FORMAT, snapshot, content }))}`;
  return { format: EXPORT_FORMAT, snapshot, content, exportChecksum };
}

export type ExportVerification =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'format' | 'content_checksum_mismatch' | 'export_checksum_mismatch' };

/** Vérifie qu'un export JSON n'a pas été altéré (contenu et enveloppe). */
export async function verifyJsonExport(input: PassportExport): Promise<ExportVerification> {
  if (input.format !== EXPORT_FORMAT) return { ok: false, reason: 'format' };
  if ((await contentChecksum(input.content)) !== input.snapshot.contentChecksum) {
    return { ok: false, reason: 'content_checksum_mismatch' };
  }
  const expected = `sha256:${await sha256Hex(
    canonicalJson({ format: input.format, snapshot: input.snapshot, content: input.content }),
  )}`;
  return expected === input.exportChecksum ? { ok: true } : { ok: false, reason: 'export_checksum_mismatch' };
}

export type ExportFreshness =
  | { readonly status: 'current' }
  | { readonly status: 'stale'; readonly exportRevision: number; readonly currentRevision: number; readonly contentChanged: boolean };

/** T17 : un export est périmé dès que la révision ou le contenu courant diffère. */
export async function exportFreshness(
  snapshot: Pick<PassportSnapshot, 'revision' | 'revisionChecksum'>,
  current: { revision: number; content: ProjectContent },
): Promise<ExportFreshness> {
  const checksum = await contentChecksum(current.content);
  if (snapshot.revision === current.revision && snapshot.revisionChecksum === checksum) return { status: 'current' };
  return {
    status: 'stale',
    exportRevision: snapshot.revision,
    currentRevision: current.revision,
    contentChanged: snapshot.revisionChecksum !== checksum,
  };
}
