/**
 * @kitchenos/catalog-staging — import PRIVÉ de candidats catalogue au format R9 (`CANDIDATES.csv`).
 *
 * Invariants (Masterbrief R11, catalogue R9) :
 * - Aucune dépendance ; jamais importé par l'application web (garde d'architecture L5-STG-04).
 * - Provenance PAR CHAMP (fichier, ligne, colonne, source déclarée, date d'import) ; vide = null, jamais 0.
 * - Un prix présent n'est JAMAIS conservé : l'entrée part en quarantaine (tarif non autorisé).
 * - Statut d'entrée QUARANTINE conservé ; GOLD refusé en staging ; droits autres que UNKNOWN = affirmation non vérifiée → quarantaine.
 * - Référence de famille ou de motif : jamais une référence de commande (`orderable: false`), jamais complétée.
 * - Rien n'est publiable tant que les droits ne sont pas établis (`publishable: false`).
 */

export const R9_COLUMNS = [
  'manufacturer', 'system', 'reference', 'referenceKind', 'family', 'widthsMm', 'bodyHeightMm', 'bodyDepthMm',
  'source', 'notes', 'status', 'price', 'redistributionRights',
] as const;
export type R9Column = (typeof R9_COLUMNS)[number];

/** Analyse CSV (RFC 4180 : guillemets, virgules et sauts de ligne protégés, CRLF). O(n). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

export interface FieldProvenance {
  readonly file: string;
  readonly row: number;
  readonly column: R9Column;
  readonly declaredSource: string | null;
  readonly importedAt: string;
}
export interface StagedField<T> { readonly value: T | null; readonly provenance: FieldProvenance }

export type StagingReason =
  | 'required_field_missing' | 'reference_kind_invalid' | 'widths_invalid' | 'dimension_invalid' | 'price_present'
  | 'status_quarantine_in_source' | 'gold_not_allowed_in_staging' | 'status_invalid' | 'rights_claim_unverified' | 'duplicate_reference';

export interface StagedCandidate {
  readonly row: number;
  readonly manufacturer: StagedField<string>;
  readonly system: StagedField<string>;
  readonly reference: StagedField<string>;
  readonly referenceKind: StagedField<'exact' | 'family' | 'pattern'>;
  readonly family: StagedField<string>;
  readonly widthsMm: StagedField<readonly number[]>;
  readonly bodyHeightMm: StagedField<number>;
  readonly bodyDepthMm: StagedField<number>;
  readonly notes: StagedField<string>;
  readonly status: 'SILVER' | 'QUARANTINE';
  readonly reasons: readonly StagingReason[];
  /** Toujours null : un tarif n'entre jamais en staging. */
  readonly price: null;
  readonly rights: 'UNKNOWN';
  readonly orderable: false;
  readonly publishable: false;
}

export interface StagingReport {
  readonly file: string;
  readonly importedAt: string;
  readonly headerOk: boolean;
  readonly missingColumns: readonly R9Column[];
  readonly candidates: readonly StagedCandidate[];
}

const intOrNull = (s: string): number | null | 'invalid' => {
  const t = s.trim();
  if (t === '') return null;
  return /^\d+$/.test(t) ? Number(t) : 'invalid';
};

/** Import d'un CSV au format R9. Aucune valeur n'est corrigée : toute anomalie est consignée et met l'entrée en quarantaine. O(n). */
export function importR9Candidates(text: string, opts: { readonly file: string; readonly importedAt: string }): StagingReport {
  const rows = parseCsv(text);
  const header = (rows[0] ?? []).map((h) => h.trim());
  const missingColumns = R9_COLUMNS.filter((c) => !header.includes(c));
  if (missingColumns.length > 0) return { file: opts.file, importedAt: opts.importedAt, headerOk: false, missingColumns, candidates: [] };
  const col = new Map(header.map((h, i) => [h, i]));
  const seen = new Set<string>();
  const candidates: StagedCandidate[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]!;
    const raw = (c: R9Column) => (cells[col.get(c)!] ?? '').trim();
    const declaredSource = raw('source') === '' ? null : raw('source');
    const prov = (column: R9Column): FieldProvenance => ({ file: opts.file, row: r + 1, column, declaredSource, importedAt: opts.importedAt });
    const field = <T>(column: R9Column, value: T | null): StagedField<T> => ({ value, provenance: prov(column) });
    const reasons: StagingReason[] = [];
    const text = (c: R9Column) => (raw(c) === '' ? null : raw(c));
    for (const c of ['manufacturer', 'reference', 'family'] as const) if (text(c) === null) reasons.push('required_field_missing');
    const kind = raw('referenceKind');
    const referenceKind = kind === 'exact' || kind === 'family' || kind === 'pattern' ? kind : null;
    if (referenceKind === null) reasons.push('reference_kind_invalid');
    let widths: number[] | null = null;
    if (raw('widthsMm') !== '') {
      try {
        const parsed: unknown = JSON.parse(raw('widthsMm'));
        // « [] » = largeurs non documentées dans la source → null (inconnu), ni 0 ni quarantaine.
        if (Array.isArray(parsed) && parsed.length === 0) widths = null;
        else if (Array.isArray(parsed) && parsed.every((w) => Number.isInteger(w) && (w as number) > 0)) widths = parsed as number[];
        else reasons.push('widths_invalid');
      } catch { reasons.push('widths_invalid'); }
    }
    const h = intOrNull(raw('bodyHeightMm'));
    const d = intOrNull(raw('bodyDepthMm'));
    if (h === 'invalid' || d === 'invalid') reasons.push('dimension_invalid');
    if (raw('price') !== '') reasons.push('price_present');
    const st = raw('status');
    if (st === 'QUARANTINE') reasons.push('status_quarantine_in_source');
    else if (st === 'GOLD') reasons.push('gold_not_allowed_in_staging');
    else if (st !== 'SILVER') reasons.push('status_invalid');
    if (raw('redistributionRights') !== 'UNKNOWN') reasons.push('rights_claim_unverified');
    const key = `${raw('manufacturer')}\u0000${raw('system')}\u0000${raw('reference')}`;
    if (seen.has(key)) reasons.push('duplicate_reference');
    seen.add(key);
    candidates.push({
      row: r + 1,
      manufacturer: field('manufacturer', text('manufacturer')),
      system: field('system', text('system')),
      reference: field('reference', text('reference')),
      referenceKind: field('referenceKind', referenceKind),
      family: field('family', text('family')),
      widthsMm: field('widthsMm', widths),
      bodyHeightMm: field('bodyHeightMm', h === 'invalid' ? null : h),
      bodyDepthMm: field('bodyDepthMm', d === 'invalid' ? null : d),
      notes: field('notes', text('notes')),
      status: reasons.length === 0 ? 'SILVER' : 'QUARANTINE',
      reasons: [...new Set(reasons)],
      price: null,
      rights: 'UNKNOWN',
      orderable: false,
      publishable: false,
    });
  }
  return { file: opts.file, importedAt: opts.importedAt, headerOk: true, missingColumns: [], candidates };
}

/** Synthèse SANS nom ni référence (seuls des comptes) : ce qui peut entrer dans EVIDENCE d'un dépôt public. */
export function stagingSummary(report: StagingReport): Record<string, unknown> {
  // O(n) : accumulateur mutable local (pas de recopie d'objet par élément).
  const count = (keys: readonly string[]): Record<string, number> => {
    const acc: Record<string, number> = {};
    for (const k of keys) acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  };
  const c = report.candidates;
  return {
    headerOk: report.headerOk,
    total: c.length,
    status: count(c.map((x) => x.status)),
    reasons: count(c.flatMap((x) => x.reasons)),
    referenceKind: count(c.map((x) => x.referenceKind.value ?? 'invalid')),
    manufacturers: new Set(c.map((x) => x.manufacturer.value)).size,
    families: new Set(c.map((x) => x.family.value)).size,
    withWidths: c.filter((x) => x.widthsMm.value !== null).length,
    withBodyHeight: c.filter((x) => x.bodyHeightMm.value !== null).length,
    withBodyDepth: c.filter((x) => x.bodyDepthMm.value !== null).length,
    pricesKept: c.filter((x) => x.price !== null).length,
    publishable: c.filter((x) => x.publishable).length,
  };
}
