/**
 * Fiche de ressaisie : le relevé d'une révision, rangé dans un ordre de saisie générique
 * pour un logiciel de conception (pièce → murs → ouvertures → éléments fixes → réseaux →
 * dénivelés). Format KitchenOS, neutre vis-à-vis de tout logiciel tiers (rapport G0, voie B).
 *
 * Invariants :
 * - valeurs SAISIES uniquement : aucune cote recalculée, aucun ajustement ;
 * - inconnu ≠ 0 : une valeur inconnue est rendue « INCONNU » ; « sans objet » reste vide ;
 * - déterministe : mêmes entrées → mêmes octets (pas d'horloge, tri total) ;
 * - O(n log n) sur le nombre d'éléments (un tri par section), O(n) sinon.
 */
import type {
  Measured,
  ObstacleKind,
  OpeningType,
  ProjectContent,
  SwingSpec,
  UnknownReason,
  UtilityKind,
} from '@kitchenos/domain';
import { analyzeRoom, LAYOUT_RULESET, RULESET } from '@kitchenos/rules';
import { wallAttachment } from '@kitchenos/layout';
import type { PassportSnapshot } from './snapshot';

/** 0.2 (L3) : section « Module » (implantation) ajoutée en fin de fiche. */
export const REENTRY_FORMAT = 'kitchenos.reentry-sheet/0.2' as const;

/** Une cellule : nombre saisi, texte, inconnu (avec motif) ou sans objet. */
export type ReentryCell =
  | { readonly t: 'na' }
  | { readonly t: 'unknown'; readonly reason: UnknownReason }
  | { readonly t: 'num'; readonly v: number }
  | { readonly t: 'text'; readonly v: string };

export type ReentrySection = 'room' | 'wall' | 'opening' | 'obstacle' | 'utility' | 'level_change' | 'module';

export interface ReentryRow {
  readonly step: number;
  readonly section: ReentrySection;
  /** Libellé du mur porteur (ou du mur lui-même) ; vide si sans objet. */
  readonly wall: string;
  readonly ref: string;
  readonly kind: string;
  readonly fromWallStartMm: ReentryCell;
  readonly lengthOrWidthMm: ReentryCell;
  readonly heightMm: ReentryCell;
  readonly sillOrElevationMm: ReentryCell;
  readonly depthMm: ReentryCell;
  readonly endAngleDeg: ReentryCell;
  readonly swing: ReentryCell;
  readonly notes: readonly string[];
}

export interface ReentrySheet {
  readonly format: typeof REENTRY_FORMAT;
  readonly projectName: string;
  readonly revision: number;
  readonly contentChecksum: string;
  readonly generatedAt: string;
  readonly conventions: readonly string[];
  readonly warnings: readonly string[];
  readonly rows: readonly ReentryRow[];
}

export const SECTION_FR: Readonly<Record<ReentrySection, string>> = Object.freeze({
  room: 'Pièce',
  wall: 'Mur',
  opening: 'Ouverture',
  obstacle: 'Élément fixe',
  utility: 'Réseau',
  level_change: 'Dénivelé',
  module: 'Module',
});

const OPENING_FR: Readonly<Record<OpeningType, string>> = {
  door: 'Porte',
  window: 'Fenêtre',
  french_window: 'Porte-fenêtre',
  passage: 'Passage',
};

const OBSTACLE_FR: Readonly<Record<ObstacleKind, string>> = {
  radiator: 'Radiateur',
  column: 'Poteau',
  boiler: 'Chaudière',
  duct: 'Gaine',
  meter: 'Compteur',
  existing_sink: 'Évier existant',
  other: 'Autre',
};

const UTILITY_FR: Readonly<Record<UtilityKind, string>> = {
  water_supply: 'Arrivée d’eau',
  drain: 'Évacuation',
  electric: 'Alimentation électrique',
  gas: 'Gaz',
  ventilation: 'Ventilation',
};

const SIDE_FR: Readonly<Record<SwingSpec['side'], string>> = {
  into_room: 'vers la pièce',
  out_of_room: 'vers l’extérieur',
  sliding: 'coulissant',
  none: 'sans vantail',
};

const HINGE_FR: Readonly<Record<SwingSpec['hinge'], string>> = {
  wall_start: 'charnière côté début du mur',
  wall_end: 'charnière côté fin du mur',
  na: '',
};

export const REENTRY_CONVENTIONS: readonly string[] = Object.freeze([
  'Vue de dessus ; murs parcourus dans le sens trigonométrique (intérieur de la pièce à gauche), dans l’ordre des lignes.',
  'Angle fin = angle intérieur entre ce mur et le mur suivant (90 = angle droit, > 180 = angle rentrant).',
  'Depuis début du mur = distance le long du mur, depuis son point de départ, jusqu’au premier bord de l’élément.',
  'Toutes les cotes sont en millimètres, telles que saisies ; aucune n’est recalculée ni arrondie, sauf mention « affichage arrondi ».',
  'INCONNU = valeur non fournie (jamais zéro). Case vide = sans objet.',
]);

export const UNKNOWN_REASON_FR: Readonly<Record<UnknownReason, string>> = Object.freeze({
  not_measured: 'non mesuré',
  client_does_not_know: 'le client ne sait pas',
  not_yet_asked: 'pas encore demandé',
  contested: 'contesté',
});

const RULE_TITLE: ReadonlyMap<string, string> = new Map([...RULESET.rules, ...LAYOUT_RULESET.rules].map((r) => [r.id, r.title] as const));

const NA: ReentryCell = { t: 'na' };
const num = (v: number): ReentryCell => ({ t: 'num', v });
const text = (v: string): ReentryCell => ({ t: 'text', v });

function cell(m: Measured<number>): ReentryCell {
  return m.kind === 'known' ? num(m.value) : { t: 'unknown', reason: m.unknownReason };
}

function swingCell(m: Measured<SwingSpec>): ReentryCell {
  if (m.kind === 'unknown') return { t: 'unknown', reason: m.unknownReason };
  const h = HINGE_FR[m.value.hinge];
  return text(h ? `${SIDE_FR[m.value.side]}, ${h}` : SIDE_FR[m.value.side]);
}

/** Clé de tri : rang du mur, puis position connue, puis inconnue ; repère en dernier recours (ordre total). */
type SortKey = readonly [number, number, string];
const byKey = <T>(key: (x: T) => SortKey) => (a: T, b: T): number => {
  const ka = key(a);
  const kb = key(b);
  return ka[0] - kb[0] || ka[1] - kb[1] || (ka[2] < kb[2] ? -1 : ka[2] > kb[2] ? 1 : 0);
};

export function buildReentrySheet(snapshot: PassportSnapshot, content: ProjectContent): ReentrySheet {
  const room = content.room;
  const wallIndex = new Map(room.walls.map((w, i) => [w.id, i] as const));
  const wallLabel = new Map(room.walls.map((w) => [w.id, w.label] as const));
  const UNPLACED = Number.MAX_SAFE_INTEGER;
  const rank = (wallId: string): number => wallIndex.get(wallId) ?? UNPLACED;
  const pos = (m: Measured<number>): number => (m.kind === 'known' ? m.value : UNPLACED);

  // Contrôles locaux FAIL / INCONNU, indexés par sujet : O(nombre de résultats).
  const flagged = new Map<string, string[]>();
  for (const r of snapshot.results) {
    if (r.status !== 'FAIL' && r.status !== 'UNKNOWN') continue;
    const k = `${r.subject.kind}:${r.subject.id}`;
    const list = flagged.get(k) ?? [];
    list.push(`${r.status === 'FAIL' ? 'À corriger' : 'À vérifier'} : ${RULE_TITLE.get(r.ruleId) ?? r.ruleId} (${r.ruleId})`);
    flagged.set(k, list);
  }
  const ruleNotes = (kind: string, id: string): string[] => [...(flagged.get(`${kind}:${id}`) ?? [])];
  const wallNotes = (wallId: string): string[] =>
    wallIndex.has(wallId) ? [] : [`Mur « ${wallId} » introuvable dans le relevé`];

  const rows: Omit<ReentryRow, 'step'>[] = [];
  const base = { wall: '', fromWallStartMm: NA, lengthOrWidthMm: NA, heightMm: NA, sillOrElevationMm: NA, depthMm: NA, endAngleDeg: NA, swing: NA };

  rows.push({ ...base, section: 'room', ref: room.id, kind: 'Hauteur sous plafond', heightMm: cell(room.ceilingHeightMm), notes: ruleNotes('room', room.id) });

  for (const w of room.walls) {
    const angle = cell(w.interiorAngleDeg);
    const notes = ruleNotes('wall', w.id);
    if (angle.t === 'num' && !Number.isInteger(angle.v)) notes.push(`Angle : affichage arrondi (saisi : ${String(angle.v).replace('.', ',')})`);
    rows.push({ ...base, section: 'wall', wall: w.label, ref: w.id, kind: 'Mur', lengthOrWidthMm: cell(w.lengthMm), endAngleDeg: angle, notes });
  }

  for (const o of [...room.openings].sort(byKey((o) => [rank(o.wallId), pos(o.offsetMm), o.id]))) {
    rows.push({
      ...base,
      section: 'opening',
      wall: wallLabel.get(o.wallId) ?? '?',
      ref: o.id,
      kind: OPENING_FR[o.type],
      fromWallStartMm: cell(o.offsetMm),
      lengthOrWidthMm: cell(o.widthMm),
      heightMm: cell(o.heightMm),
      sillOrElevationMm: cell(o.sillHeightMm),
      swing: swingCell(o.swing),
      notes: [...wallNotes(o.wallId), ...ruleNotes('opening', o.id)],
    });
  }

  for (const ob of [...room.obstacles].sort(byKey((x) => [rank(x.placement.wallId), pos(x.placement.offsetMm), x.id]))) {
    rows.push({
      ...base,
      section: 'obstacle',
      wall: wallLabel.get(ob.placement.wallId) ?? '?',
      ref: ob.id,
      kind: !ob.label.trim() || ob.label.trim().toLowerCase() === OBSTACLE_FR[ob.kind].toLowerCase() ? OBSTACLE_FR[ob.kind] : `${OBSTACLE_FR[ob.kind]} — ${ob.label}`,
      fromWallStartMm: cell(ob.placement.offsetMm),
      lengthOrWidthMm: cell(ob.widthMm),
      heightMm: cell(ob.heightMm),
      sillOrElevationMm: cell(ob.elevationMm),
      depthMm: cell(ob.depthMm),
      notes: [
        ...wallNotes(ob.placement.wallId),
        `Mobilité : ${ob.mobility === 'fixed' ? 'fixe' : ob.mobility === 'movable' ? 'déplaçable' : 'inconnue'}`,
        `État : ${ob.state === 'existing' ? 'existant' : 'projeté'}`,
        ...ruleNotes('obstacle', ob.id),
      ],
    });
  }

  const utilWall = (u: (typeof room.utilities)[number]): string => (u.location.kind === 'known' ? u.location.value.wallId : '');
  for (const u of [...room.utilities].sort(byKey((u) => [
    u.location.kind === 'known' ? rank(u.location.value.wallId) : UNPLACED,
    u.location.kind === 'known' ? u.location.value.offsetMm : UNPLACED,
    u.id,
  ]))) {
    const known = u.location.kind === 'known';
    rows.push({
      ...base,
      section: 'utility',
      wall: known ? (wallLabel.get(utilWall(u)) ?? '?') : '',
      ref: u.id,
      kind: UTILITY_FR[u.kind],
      fromWallStartMm: u.location.kind === 'known' ? num(u.location.value.offsetMm) : { t: 'unknown', reason: u.location.unknownReason },
      notes: [...(known ? wallNotes(utilWall(u)) : ['Position inconnue : à relever sur place']), ...ruleNotes('utility', u.id)],
    });
  }

  for (const lc of [...room.levelChanges].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    rows.push({ ...base, section: 'level_change', ref: lc.id, kind: lc.description, heightMm: cell(lc.heightDifferenceMm), notes: ruleNotes('level_change', lc.id) });
  }

  // Implantation (L3) : modules dans l'ordre du modèle ; position exacte rappelée en remarque (repère pièce).
  const frames = analyzeRoom(room).frames;
  for (const m of content.layout.modules) {
    const att = wallAttachment(m, frames);
    const wl = att ? room.walls[att.wallIndex]!.label : '';
    rows.push({
      ...base,
      section: 'module',
      wall: wl,
      ref: m.id,
      kind: m.catalogRef ? `${m.label} (${m.catalogRef.variantId})` : m.label,
      fromWallStartMm: att ? num(att.offsetMm) : NA,
      lengthOrWidthMm: num(m.widthMm),
      heightMm: num(m.heightMm),
      sillOrElevationMm: num(m.elevationMm),
      depthMm: num(m.depthMm),
      notes: [
        `Position x=${m.xMm} y=${m.yMm} mm, rotation ${formatNumberFr(m.rotationDeg)}° (repère pièce)`,
        att ? 'Adossé au mur' : 'Non adossé à un mur (îlot ou position libre)',
        m.catalogRef ? `Variante générique ${m.catalogRef.catalogId}@${m.catalogRef.catalogVersion}#${m.catalogRef.variantId} — dimensions à valider, aucune référence fabricant` : 'Sans référence catalogue : correspondance à établir',
        `État : ${m.state === 'existing' ? 'existant' : 'projeté'}`,
        ...ruleNotes('module', m.id),
      ],
    });
  }

  // Avertissements de tête : rien n'est corrigé, tout est signalé.
  const warnings: string[] = [];
  const d = snapshot.derived;
  if (d.traceStatus === 'not_closed' && d.closureErrorMm !== null) {
    warnings.push(`Relevé non fermé : écart de ${d.closureErrorMm} mm entre la fin du dernier mur et le début du premier. Ne pas ressaisir sans vérification sur place.`);
  } else if (d.traceStatus !== 'closed') {
    const why = d.traceStatus === 'incomplete' ? 'tracé interrompu par une cote ou un angle inconnu' : d.traceStatus === 'empty' ? 'aucun mur' : `tracé ${d.traceStatus}`;
    warnings.push(`Relevé non exploitable tel quel (${why}). Ne pas ressaisir sans vérification sur place.`);
  }
  if (snapshot.technicalExportBlocked) warnings.push('Des contrôles locaux sont en échec (« À corriger ») : voir la page « Éléments à vérifier » du Passport.');
  // Seules les inconnues du relevé figurent sur la fiche (le budget n'y est pas).
  const unknownCount = snapshot.unknowns.filter((u) => u.path.startsWith('$.room.')).length;
  if (unknownCount > 0) warnings.push(`${unknownCount} valeur(s) inconnue(s) : marquées INCONNU, à relever sur place.`);

  return {
    format: REENTRY_FORMAT,
    projectName: snapshot.projectName,
    revision: snapshot.revision,
    contentChecksum: snapshot.contentChecksum,
    generatedAt: snapshot.generatedAt,
    conventions: REENTRY_CONVENTIONS,
    warnings,
    rows: rows.map((r, i) => ({ ...r, step: i + 1 })),
  };
}

/* --------------------------------- Rendu texte --------------------------------- */

/** Nombre au format français : entier tel quel ; décimal arrondi à 2 chiffres pour l'affichage. */
export function formatNumberFr(v: number): string {
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
}

export function cellText(c: ReentryCell): string {
  switch (c.t) {
    case 'na':
      return '';
    case 'unknown':
      return 'INCONNU';
    case 'num':
      return formatNumberFr(c.v);
    case 'text':
      return c.v;
  }
}

export const REENTRY_COLUMNS = [
  'Étape',
  'Élément',
  'Mur',
  'Repère',
  'Type',
  'Depuis début du mur (mm)',
  'Longueur / largeur (mm)',
  'Hauteur (mm)',
  'Allège / élévation (mm)',
  'Profondeur (mm)',
  'Angle fin (°)',
  'Ouverture du vantail',
  'Remarques',
] as const;

export function rowCells(r: ReentryRow): string[] {
  const unknownNotes = [r.fromWallStartMm, r.lengthOrWidthMm, r.heightMm, r.sillOrElevationMm, r.depthMm, r.endAngleDeg, r.swing]
    .filter((c): c is Extract<ReentryCell, { t: 'unknown' }> => c.t === 'unknown')
    .map((c) => c.reason);
  const reasons = [...new Set(unknownNotes)].map((x) => `INCONNU : ${UNKNOWN_REASON_FR[x]}`);
  return [
    String(r.step),
    SECTION_FR[r.section],
    r.wall,
    r.ref,
    r.kind,
    cellText(r.fromWallStartMm),
    cellText(r.lengthOrWidthMm),
    cellText(r.heightMm),
    cellText(r.sillOrElevationMm),
    cellText(r.depthMm),
    cellText(r.endAngleDeg),
    cellText(r.swing),
    [...reasons, ...r.notes].join(' ; '),
  ];
}

/**
 * Échappement CSV (RFC 4180, séparateur « ; ») + neutralisation des formules tableur
 * pour les textes saisis (= + - @ tabulation, retour chariot en tête).
 */
export function csvField(raw: string, userText: boolean): string {
  const s = userText && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Colonnes dont le contenu vient d'une saisie libre (à neutraliser). */
const USER_TEXT_COLUMNS = new Set([2, 3, 4, 12]);

/**
 * CSV UTF-8 avec BOM (ouverture directe dans un tableur réglé en français), fins de ligne CRLF.
 * En-tête : lignes « # » de métadonnées (révision, empreinte), puis une ligne vide, puis le tableau.
 */
export function reentryCsv(sheet: ReentrySheet): string {
  const line = (cells: readonly string[], userCols: ReadonlySet<number> = new Set()) =>
    cells.map((c, i) => csvField(c, userCols.has(i))).join(';');
  const meta: string[][] = [
    ['# Format', sheet.format],
    ['# Projet', sheet.projectName],
    ['# Révision', String(sheet.revision)],
    ['# Empreinte du contenu', sheet.contentChecksum],
    ['# Généré le', sheet.generatedAt],
    ...sheet.conventions.map((c) => ['# Convention', c]),
    ...sheet.warnings.map((w) => ['# ATTENTION', w]),
    ['# Avertissement', 'Fiche de ressaisie établie à partir de données déclarées : ni métré certifié, ni devis. Le métré professionnel reste obligatoire.'],
  ];
  const lines = [
    ...meta.map((m) => line(m, new Set([1]))),
    '',
    line(REENTRY_COLUMNS),
    ...sheet.rows.map((r) => line(rowCells(r), USER_TEXT_COLUMNS)),
  ];
  return `﻿${lines.join('\r\n')}\r\n`;
}
