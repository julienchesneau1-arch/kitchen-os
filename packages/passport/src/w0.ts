/**
 * Dossier W0 (Masterbrief R11, intégration CAO) : PDF coté/découverte, plan SVG, vue 3D PNG, nomenclature fonctionnelle CSV,
 * JSON KitchenOS et manifeste — TOUS liés à la même révision (`revisionId`) et à la même scène (`sceneDigest`).
 *
 * - Format ouvert KitchenOS, explicitement déclaré non compatible avec la CAO cible (énoncés dans w0-compat.ts) :
 *   aucun format propriétaire reproduit, cible W1 = NOT_VERIFIED tant qu'elle n'est pas qualifiée.
 * - Aucun prix, aucune référence fabricant ; inconnues listées (null ≠ 0).
 * - Relevé non fermé : dossier « découverte » sans plan ni vue (jamais de faux plan).
 * - Déterministe : mêmes entrées (dont l'image fournie et l'horodatage) → mêmes octets.
 */
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import { canonicalJson, revisionIdOf, sha256Hex, valueOrNull } from '@kitchenos/domain';
import { compositionById, GENERIC_CATALOG, GENERIC_TO_VALIDATE, HANDLE_SYSTEM_LABELS, variantById } from '@kitchenos/catalog';
import { analyzeRoom } from '@kitchenos/rules';
import type { ExteriorDimensions, ModuleSymbol, Scene } from '@kitchenos/layout';
import { buildScene, exteriorDimensions, exteriorOptions, moduleLabel, openingSwingSymbols, planSymbols, readableAngle, wallAttachment } from '@kitchenos/layout';
import type { Vec2 } from '@kitchenos/geometry';
import { PDFDocument } from 'pdf-lib';
import { renderPassportPdf } from './pdf';
import { publishableContent } from './publish';
import { csvField } from './reentry';
import type { PassportSnapshot } from './snapshot';
import { buildSnapshot, GENERATOR } from './snapshot';
import { pngText, pngWithText, zipRead, zipStore } from './zip';
import { W0_COMPATIBILITY, W0_NOT_COMPATIBLE_LIMITATION, W0_TARGETS } from './w0-compat';

export const W0_MANIFEST_FORMAT = 'kitchenos.w0-manifest/1' as const;
export const W0_PROJECT_FORMAT = 'kitchenos.project/1' as const;
/** /2 (P3b2a, D-R11-55) : colonnes `composition_facade` et `systeme_prise` ajoutées en fin de ligne. */
export const W0_BOM_FORMAT = 'kitchenos.bom-fonctionnelle/2' as const;

export type MappingStatus = 'EXACT' | 'APPROXIMATE' | 'OMITTED' | 'UNSUPPORTED' | 'UNKNOWN';
export type W0Role = 'pdf' | 'plan_svg' | 'view_3d_png' | 'bom_csv' | 'project_json';

export interface W0FileEntry {
  readonly name: string;
  readonly role: W0Role;
  readonly mediaType: string;
  readonly bytes: number;
  readonly sha256: string;
  /** Où la révision est inscrite dans le fichier (vérifiable). */
  readonly revisionBinding: string;
}

export interface W0Manifest {
  readonly format: typeof W0_MANIFEST_FORMAT;
  readonly kind: 'implantation' | 'decouverte';
  readonly revisionId: string;
  readonly projectId: string;
  readonly revision: number;
  readonly schemaVersion: number;
  readonly revisionChecksum: string;
  readonly sceneDigest: string;
  readonly generatedAt: string;
  readonly generator: typeof GENERATOR;
  readonly compatibility: typeof W0_COMPATIBILITY;
  readonly files: readonly W0FileEntry[];
  readonly omitted: readonly { readonly role: W0Role; readonly reason: string }[];
  readonly limitations: readonly string[];
  readonly champsManquants: readonly { readonly path: string; readonly reason: string }[];
  readonly droits: Readonly<Record<string, string>>;
  readonly mapping: readonly { readonly concept: string; readonly status: MappingStatus; readonly file: W0Role | null; readonly note: string }[];
  readonly targets: readonly { readonly target: string; readonly status: 'NOT_VERIFIED' | 'BLOCKED' | 'HOLD'; readonly reason: string }[];
}

export interface W0Input {
  readonly projectId: string;
  readonly revision: number;
  readonly content: ProjectContent;
  readonly generatedAt: string;
  /** Capture PNG de la vue 3D de CETTE révision (null : vue indisponible, motif obligatoire). */
  readonly view3dPng: Uint8Array | null;
  readonly view3dUnavailableReason?: string;
}

export interface W0Dossier {
  readonly manifest: W0Manifest;
  readonly folder: string;
  readonly files: readonly { readonly name: string; readonly bytes: Uint8Array }[];
  readonly zip: Uint8Array;
  readonly snapshot: PassportSnapshot;
}

const enc = new TextEncoder();
const r1 = (n: number): string => String(Math.round(n * 10) / 10 + 0);
const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const ascii = (s: string): string => s.replace(/[^\x20-\x7e]/g, '_');

/* ------------------------------- Plan SVG ------------------------------- */

/** Légende des chaînes (convention à valider par des concepteurs, D-R11-33). */
export const EXTERIOR_LEGEND = 'Cotes extérieures, du mur vers l’extérieur : meubles bas, meubles hauts (si différents), ouvertures, longueur du mur. « ≈ » : valeur non entière, exacte en infobulle.';
const SYM_STROKE = '#57534e';
const DIM_STROKE = '#1f1d1a';

/** Symboles 2D génériques (même source que le Studio et le PDF) ; repère SVG à y inversé. */
export function symbolSvg(sym: ModuleSymbol, u: number): string {
  if (!sym.primitives.length) return '';
  const sw = r1(u * 0.05);
  const dash = ` stroke-dasharray="${r1(u / 5)} ${r1(u / 7)}"`;
  const parts = sym.primitives.map((p) => {
    switch (p.kind) {
      case 'line': return `<line x1="${r1(p.a.x)}" y1="${r1(-p.a.y)}" x2="${r1(p.b.x)}" y2="${r1(-p.b.y)}"${p.dashed ? dash : ''}/>`;
      case 'poly': return `<polygon points="${p.pts.map((q) => `${r1(q.x)},${r1(-q.y)}`).join(' ')}"${p.dashed ? dash : ''}/>`;
      case 'circle': return `<circle cx="${r1(p.c.x)}" cy="${r1(-p.c.y)}" r="${r1(p.r)}"/>`;
      case 'text': return `<text transform="translate(${r1(p.at.x)} ${r1(-p.at.y)}) rotate(${r1(-p.angleDeg)})" font-size="${r1(p.sizeMm)}" text-anchor="middle" dominant-baseline="middle" fill="${SYM_STROKE}" stroke="none">${xml(p.text)}</text>`;
    }
  });
  return `<g data-role="symbol" data-module-id="${xml(sym.moduleId)}" fill="none" stroke="${SYM_STROKE}" stroke-width="${sw}"><title>${xml(sym.names.join(', '))}</title>${parts.join('')}</g>`;
}

/** Cotation extérieure (chaînes, attaches, tirets obliques, étiquettes) ; repère SVG à y inversé. */
export function exteriorDimsSvg(ext: ExteriorDimensions, fontMm: number): string {
  if (!ext.chains.length) return '';
  const sw = r1(fontMm * 0.07);
  const out: string[] = [`<g data-role="exterior-dims" fill="none" stroke="${DIM_STROKE}" stroke-width="${sw}" font-size="${r1(fontMm)}">`];
  for (const ch of ext.chains) {
    const [a, b] = ch.line;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    // Tiret oblique à 45° (convention architecturale), longueur 0,8 corps.
    const t = { x: ((d.x - d.y) / Math.SQRT2) * fontMm * 0.4, y: ((d.x + d.y) / Math.SQRT2) * fontMm * 0.4 };
    const cuts = [ch.segments[0]?.p0 ?? a, ...ch.segments.map((sg) => sg.p1)];
    out.push(`<g data-wall-id="${xml(ch.wallId)}" data-chain-role="${ch.role}" data-level="${ch.level}" data-total-mm="${r1(ch.totalMm)}">`);
    for (const [p, q] of ch.strokes) out.push(`<line data-role="dim-line" x1="${r1(p.x)}" y1="${r1(-p.y)}" x2="${r1(q.x)}" y2="${r1(-q.y)}"/>`);
    for (const [p, q] of ch.extensions) out.push(`<line x1="${r1(p.x)}" y1="${r1(-p.y)}" x2="${r1(q.x)}" y2="${r1(-q.y)}" stroke-width="${r1(fontMm * 0.04)}"/>`);
    for (const c of cuts) out.push(`<line x1="${r1(c.x - t.x)}" y1="${r1(-(c.y - t.y))}" x2="${r1(c.x + t.x)}" y2="${r1(-(c.y + t.y))}" stroke-width="${r1(fontMm * 0.12)}"/>`);
    for (const sg of ch.segments) {
      const l = sg.label;
      if (l.leader) out.push(`<line x1="${r1(l.leader[0].x)}" y1="${r1(-l.leader[0].y)}" x2="${r1(l.leader[1].x)}" y2="${r1(-l.leader[1].y)}" stroke-width="${r1(fontMm * 0.04)}"/>`);
      out.push(`<text data-value-mm="${r1(sg.valueMm)}" data-kind="${sg.kind}"${l.approx ? ' data-approx="true"' : ''} transform="translate(${r1(l.at.x)} ${r1(-l.at.y)}) rotate(${r1(-l.angleDeg)})" text-anchor="middle" dominant-baseline="middle" fill="${DIM_STROKE}" stroke="none"><title>${xml(l.title)}</title>${xml(l.text)}</text>`);
    }
    out.push('</g>');
  }
  out.push('</g>');
  return out.join('');
}

/**
 * Plan 2D indicatif (vue de dessus) dérivé de la scène : mêmes coordonnées que la vue 3D et le PDF. Cotation
 * extérieure et symboles génériques issus de `@kitchenos/layout` (une seule source, PRD-G2-02/03).
 */
export function planSvg(scene: Scene, revisionId: string, sceneDigest: string, title: string): string {
  const wallPts: Vec2[] = scene.walls.flatMap((w) => [w.a, w.b]);
  const wx = wallPts.map((p) => p.x);
  const wy = wallPts.map((p) => p.y);
  const span = Math.max(Math.max(...wx) - Math.min(...wx), Math.max(...wy) - Math.min(...wy), 1000);
  const u = span / 40;
  const opts = exteriorOptions(u * 0.7);
  const ext = exteriorDimensions(scene, opts);
  const bx = ext.bounds ? [ext.bounds.minX, ext.bounds.maxX] : [];
  const by = ext.bounds ? [ext.bounds.minY, ext.bounds.maxY] : [];
  const minX = Math.min(...wx, ...bx);
  const maxX = Math.max(...wx, ...bx);
  const minY = Math.min(...wy, ...by);
  const maxY = Math.max(...wy, ...by);
  const pad = span * 0.06;
  const P = (p: Vec2) => `${r1(p.x)},${r1(-p.y)}`;
  const poly = (q: readonly Vec2[]) => q.map(P).join(' ');
  const vb = `${r1(minX - pad)} ${r1(-(maxY + pad))} ${r1(maxX - minX + 2 * pad)} ${r1(maxY - minY + 2 * pad + u * 3.6)}`;
  const meta = canonicalJson({ format: 'kitchenos.plan-svg/1', revisionId, sceneDigest, units: 'mm', frame: scene.frame });
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" data-revision-id="${xml(revisionId)}" data-scene-digest="${xml(sceneDigest)}">`,
    `<title>${xml(title)}</title>`,
    `<metadata>${xml(meta)}</metadata>`,
    `<g fill="none" stroke="#1f1d1a" stroke-width="${r1(u * 0.2)}" stroke-linecap="round">`,
    ...scene.walls.map((w) => `<line data-id="${xml(w.id)}" x1="${r1(w.a.x)}" y1="${r1(-w.a.y)}" x2="${r1(w.b.x)}" y2="${r1(-w.b.y)}"/>`),
    '</g>',
    ...scene.openings.map((o) => `<line data-id="${xml(o.id)}" x1="${r1(o.a.x)}" y1="${r1(-o.a.y)}" x2="${r1(o.b.x)}" y2="${r1(-o.b.y)}" stroke="#1d4ed8" stroke-width="${r1(u * 0.3)}"/>`),
    // Débattement (sens connu au relevé) : même source que R-LAY-005 ; fenêtre en pointillé.
    ...openingSwingSymbols(scene).map((s) => `<g data-role="swing" data-for="${xml(s.openingId)}" fill="none" stroke="#1d4ed8" stroke-width="${r1(u * 0.07)}"${s.dashed ? ` stroke-dasharray="${r1(u / 4)} ${r1(u / 6)}"` : ''}><title>${xml(s.title)}</title><polyline points="${poly(s.arc)}"/><line x1="${r1(s.leaf[0].x)}" y1="${r1(-s.leaf[0].y)}" x2="${r1(s.leaf[1].x)}" y2="${r1(-s.leaf[1].y)}"/></g>`),
    ...scene.obstacles.map((o) => `<polygon data-id="${xml(o.id)}" points="${poly(o.footprint)}" fill="#fde68a" stroke="#a16207" stroke-width="${r1(u * 0.08)}"/>`),
    ...scene.modules.map((m) => {
      return [
        `<g data-id="${xml(m.id)}" data-x="${m.xMm}" data-y="${m.yMm}" data-rot="${m.rotationDeg}"><title>${xml(`${m.id} · ${m.widthMm}×${m.depthMm} mm`)}</title>`,
        `<polygon points="${poly(m.footprint)}" fill="${m.family === 'wall' ? '#f5ebdc' : '#e7d3b8'}" fill-opacity="${m.family === 'wall' ? '0.6' : '0.95'}" stroke="#6f4a25" stroke-width="${r1(u * 0.07)}"${m.family === 'wall' ? ` stroke-dasharray="${r1(u / 4)} ${r1(u / 6)}"` : ''}/>`,
        symbolSvg(planSymbols(m), u),
        `<line x1="${r1(m.front.a.x)}" y1="${r1(-m.front.a.y)}" x2="${r1(m.front.b.x)}" y2="${r1(-m.front.b.y)}" stroke="#1f1d1a" stroke-width="${r1(u * 0.12)}"/>`,
        '</g>',
      ].join('');
    }),
    // Libellés en dernier (au-dessus des meubles hauts et des symboles), dans l'axe du module, halo blanc.
    ...scene.modules.map((m) => {
      const label = moduleLabel(m, u * 0.55);
      if (!label) return '';
      const c = m.footprint.reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4 }), { x: 0, y: 0 });
      return `<text data-label-for="${xml(m.id)}" transform="translate(${r1(c.x)} ${r1(-c.y)}) rotate(${r1(-readableAngle(m.rotationDeg))})" font-size="${r1(u * 0.55)}" text-anchor="middle" dominant-baseline="middle" stroke="#ffffff" stroke-width="${r1(u * 0.12)}" paint-order="stroke">${xml(label)}</text>`;
    }),
    exteriorDimsSvg(ext, opts.fontMm),
    `<text x="${r1(minX - pad + u)}" y="${r1(-(minY - pad) + u * 2)}" font-size="${r1(u * 0.5)}" fill="#57534e">${xml(`Révision ${revisionId} · scène ${sceneDigest.slice(7, 23)}… · plan indicatif : les cotes saisies font foi, ne pas mesurer sur le plan.`)}</text>`,
    ext.chains.length ? `<text x="${r1(minX - pad + u)}" y="${r1(-(minY - pad) + u * 2.8)}" font-size="${r1(u * 0.5)}" fill="#57534e">${xml(EXTERIOR_LEGEND)}</text>` : '',
    '</svg>',
  ].filter((l) => l !== '');
  return `${lines.join('\n')}\n`;
}

/* ------------------------------- Nomenclature fonctionnelle ------------------------------- */

export const BOM_COLUMNS = [
  'revision_id', 'ligne', 'module_id', 'famille', 'libelle', 'variante_generique', 'largeur_mm', 'profondeur_mm', 'hauteur_mm',
  'hauteur_pose_mm', 'mur', 'position_mm', 'x_mm', 'y_mm', 'rotation_deg', 'etat', 'origine', 'reference_fabricant', 'statut_dimensions',
  'composition_facade', 'systeme_prise',
] as const;

/** Composition générique choisie (D-R11-52) : libellé + « générique, à valider » ; absente = NON_RENSEIGNEE (jamais supposée). */
export function compositionCell(m: PlacedModule): string {
  const c = m.front.kind === 'none' || m.front.kind === 'open' ? undefined : m.front.composition;
  return c ? `${compositionById(c.id).label} (${GENERIC_TO_VALIDATE})` : 'NON_RENSEIGNEE';
}
/** Système de prise choisi pour toute la cuisine (D-R11-54) ; absent = NON_RENSEIGNE. */
export function handleSystemCell(content: ProjectContent): string {
  const s = content.layout.frontSystem;
  return s ? `${HANDLE_SYSTEM_LABELS[s.handle]} (${GENERIC_TO_VALIDATE})` : 'NON_RENSEIGNE';
}

function dimsStatus(m: PlacedModule): string {
  const v = m.catalogRef ? variantById(GENERIC_CATALOG, m.catalogRef.variantId) : null;
  if (!v) return 'sans référence catalogue : à relever';
  const same = v.widthMm === m.widthMm && v.depthMm === m.depthMm && v.heightMm === m.heightMm && v.elevationMm === m.elevationMm;
  return same ? 'générique : à valider par le professionnel' : 'modifiées à la main : à valider par le professionnel';
}

/** CSV UTF-8 (BOM), « ; », CRLF ; une ligne par module ; aucune colonne de prix ; références fabricant non attribuées. */
export function bomCsv(content: ProjectContent, revisionId: string, frames: ReturnType<typeof analyzeRoom>['frames']): string {
  const walls = content.room.walls;
  const rows = content.layout.modules.map((m, i) => {
    const att = wallAttachment(m, frames);
    return [
      revisionId, String(i + 1), m.id, m.family, m.label, m.catalogRef?.variantId ?? 'AUCUNE', String(m.widthMm), String(m.depthMm), String(m.heightMm),
      String(m.elevationMm), att ? walls[att.wallIndex]?.label ?? `mur ${att.wallIndex + 1}` : 'libre', att ? String(att.offsetMm) : 'NON_APPLICABLE',
      String(m.xMm), String(m.yMm), String(m.rotationDeg), m.state === 'existing' ? 'existant' : 'projeté', m.provenance.sourceType, 'NON_ATTRIBUEE', dimsStatus(m),
      compositionCell(m), handleSystemCell(content),
    ];
  });
  const over = valueOrNull(content.layout.worktopOverhangMm);
  const extra = [[revisionId, String(rows.length + 1), 'plan-de-travail', 'worktop', 'Débord du plan de travail', 'AUCUNE', 'INCONNU', over === null ? 'INCONNU' : String(over), 'INCONNU', 'INCONNU', 'NON_APPLICABLE', 'NON_APPLICABLE', 'NON_APPLICABLE', 'NON_APPLICABLE', 'NON_APPLICABLE', 'projeté', content.layout.worktopOverhangMm.provenance.sourceType, 'NON_ATTRIBUEE', 'longueur et épaisseur non modélisées : à relever', 'NON_APPLICABLE', 'NON_APPLICABLE']];
  const userCols = new Set([4, 10]);
  const line = (cells: readonly string[]) => cells.map((c, i) => csvField(c, userCols.has(i))).join(';');
  return `﻿${[line(BOM_COLUMNS), ...[...rows, ...(content.layout.modules.length ? extra : [])].map(line)].join('\r\n')}\r\n`;
}

/* ------------------------------- Manifeste et dossier ------------------------------- */

const LIMITATIONS: readonly string[] = Object.freeze([
  W0_NOT_COMPATIBLE_LIMITATION,
  'Aucun prix et aucune référence fabricant : catalogue générique KitchenOS, dimensions à valider par le professionnel.',
  'Plan SVG et vue 3D indicatifs, dérivés de la même scène : les cotes saisies font foi, ne pas mesurer sur les visuels.',
  'Données déclarées : ni métré certifié, ni devis, ni validation de faisabilité.',
]);

function mappingOf(content: ProjectContent, hasPlan: boolean, hasPng: boolean, unknownPaths: readonly string[]): W0Manifest['mapping'] {
  const unk = (prefix: string) => unknownPaths.some((p) => p.startsWith(prefix));
  const withheld = content.sources.files.some((f) => !f.shareWithRecipient) || content.sources.inspirations.some((i) => !i.shareWithRecipient);
  const fronts = content.layout.frontSystem !== undefined || content.layout.modules.some((m) => compositionCell(m) !== 'NON_RENSEIGNEE');
  return [
    { concept: 'Murs (longueurs, angles)', status: unk('$.room.walls') ? 'UNKNOWN' : 'EXACT', file: 'project_json', note: 'valeurs saisies avec provenance ; inconnues conservées (null ≠ 0)' },
    { concept: 'Ouvertures et éléments fixes', status: unk('$.room.openings') || unk('$.room.obstacles') ? 'UNKNOWN' : 'EXACT', file: 'project_json', note: 'position non renseignée = non représentée, jamais supposée' },
    { concept: 'Modules : dimensions et poses', status: content.layout.modules.length ? 'EXACT' : 'OMITTED', file: 'bom_csv', note: 'mm entiers, repère de la pièce, identifiants stables' },
    { concept: 'Références fabricant', status: 'UNSUPPORTED', file: null, note: 'catalogue générique ; aucune référence ni code concaténé' },
    { concept: 'Prix', status: 'UNSUPPORTED', file: null, note: 'aucun prix calculé par KitchenOS' },
    fronts
      ? { concept: 'Façades : composition et système de prise', status: 'APPROXIMATE', file: 'bom_csv', note: 'intention générique de l’utilisateur, proportions non documentées : à valider par le professionnel dans son catalogue' }
      : { concept: 'Façades : composition et système de prise', status: 'OMITTED', file: null, note: 'non renseignés par l’utilisateur' },
    content.presentation
      ? { concept: 'Finitions, matières', status: 'APPROXIMATE', file: 'project_json', note: 'intentions esthétiques indicatives (aspects génériques, $.presentation) : ni matière réelle, ni produit, ni épaisseur ; finition réelle à choisir avec le professionnel' }
      : { concept: 'Finitions, matières', status: 'OMITTED', file: null, note: 'non modélisées dans cette version' },
    { concept: 'Plan de travail (débord)', status: valueOrNull(content.layout.worktopOverhangMm) === null ? 'UNKNOWN' : 'EXACT', file: 'bom_csv', note: 'longueur et épaisseur non modélisées' },
    { concept: 'Plan 2D', status: hasPlan ? 'APPROXIMATE' : 'OMITTED', file: hasPlan ? 'plan_svg' : null, note: hasPlan ? 'dessin indicatif, cotes saisies font foi' : 'relevé non fermé : aucun plan dessiné' },
    { concept: 'Vue 3D', status: hasPng ? 'APPROXIMATE' : 'OMITTED', file: hasPng ? 'view_3d_png' : null, note: hasPng ? 'rendu indicatif de la scène' : 'vue 3D indisponible (motif au manifeste)' },
    { concept: 'Sources et inspirations', status: withheld ? 'OMITTED' : 'EXACT', file: 'project_json', note: 'seules les sources que le client a autorisé à partager figurent' },
  ];
}

const MEDIA: Readonly<Record<W0Role, string>> = { pdf: 'application/pdf', plan_svg: 'image/svg+xml', view_3d_png: 'image/png', bom_csv: 'text/csv;charset=utf-8', project_json: 'application/json' };

export async function buildW0Dossier(input: W0Input): Promise<W0Dossier> {
  const { projectId, revision, content, generatedAt } = input;
  const snapshot = await buildSnapshot({ projectId, revision, content, generatedAt });
  const revisionId = revisionIdOf(projectId, revision, snapshot.revisionChecksum);
  const sceneDigest = snapshot.layout.sceneDigest;
  const analysis = analyzeRoom(content.room);
  const scene = buildScene(content, analysis);
  const hasPlan = scene.traceStatus === 'closed' && scene.walls.length >= 3;
  const published = publishableContent(content).content;
  const tag = `r${revision}`;
  const folder = `kitchenos-w0-${ascii(projectId)}-${tag}`;
  const files: { name: string; role: W0Role; bytes: Uint8Array; binding: string }[] = [];
  const omitted: { role: W0Role; reason: string }[] = [];

  files.push({ name: `passport-${tag}.pdf`, role: 'pdf', bytes: await renderPassportPdf(snapshot, content), binding: `métadonnées PDF : mots-clés revision:${revision}, project:${projectId}, scene:${sceneDigest}` });
  if (hasPlan) {
    files.push({ name: `plan-${tag}.svg`, role: 'plan_svg', bytes: enc.encode(planSvg(scene, revisionId, sceneDigest, `${content.name} — plan indicatif`)), binding: 'attribut data-revision-id et <metadata>' });
  } else omitted.push({ role: 'plan_svg', reason: 'relevé non fermé : aucun plan dessiné (jamais de faux plan)' });
  if (hasPlan && input.view3dPng) {
    files.push({ name: `vue3d-${tag}.png`, role: 'view_3d_png', bytes: pngWithText(input.view3dPng, [['kitchenos:revisionId', ascii(revisionId)], ['kitchenos:sceneDigest', sceneDigest]]), binding: 'chunks PNG tEXt kitchenos:revisionId et kitchenos:sceneDigest' });
  } else omitted.push({ role: 'view_3d_png', reason: hasPlan ? (input.view3dUnavailableReason ?? 'vue 3D non fournie') : 'relevé non fermé : aucune vue' });
  if (content.layout.modules.length > 0) {
    files.push({ name: `nomenclature-${tag}.csv`, role: 'bom_csv', bytes: enc.encode(bomCsv(content, revisionId, analysis.frames)), binding: 'colonne revision_id (chaque ligne)' });
  } else omitted.push({ role: 'bom_csv', reason: 'aucun module placé : aucune nomenclature' });
  const project = {
    format: W0_PROJECT_FORMAT,
    compatibility: W0_COMPATIBILITY,
    revisionId, projectId, revision, schemaVersion: content.schemaVersion, revisionChecksum: snapshot.revisionChecksum,
    publishedChecksum: snapshot.contentChecksum, withheld: snapshot.withheld, sceneDigest, generatedAt, generator: GENERATOR,
    content: published, scene,
  };
  files.push({ name: `projet-${tag}.kitchenos.json`, role: 'project_json', bytes: enc.encode(`${JSON.stringify(project, null, 2)}\n`), binding: 'champ revisionId' });

  const entries: W0FileEntry[] = [];
  for (const f of files) entries.push({ name: f.name, role: f.role, mediaType: MEDIA[f.role], bytes: f.bytes.length, sha256: `sha256:${await sha256Hex(f.bytes)}`, revisionBinding: f.binding });
  const unknownPaths = snapshot.unknowns.map((u) => u.path);
  const manifest: W0Manifest = {
    format: W0_MANIFEST_FORMAT,
    kind: hasPlan ? 'implantation' : 'decouverte',
    revisionId, projectId, revision, schemaVersion: content.schemaVersion, revisionChecksum: snapshot.revisionChecksum, sceneDigest, generatedAt, generator: GENERATOR,
    compatibility: W0_COMPATIBILITY,
    files: entries,
    omitted,
    limitations: [...LIMITATIONS, ...snapshot.disclaimers],
    champsManquants: snapshot.unknowns.map((u) => ({ path: u.path, reason: u.reason })),
    droits: {
      catalogue: 'Catalogue générique KitchenOS : aucune donnée fabricant, aucun prix.',
      visuels: 'Plan et vue 3D générés par le moteur KitchenOS depuis la scène de cette révision ; aucune image tierce.',
      donneesClient: `Données déclarées par le client ; diffusion à son initiative. Sources non autorisées au partage retenues : ${snapshot.withheld.files} fichier(s), ${snapshot.withheld.inspirations} inspiration(s).`,
    },
    mapping: mappingOf(content, hasPlan, files.some((f) => f.role === 'view_3d_png'), unknownPaths),
    targets: W0_TARGETS,
  };
  const manifestBytes = enc.encode(`${JSON.stringify(manifest, null, 2)}\n`);
  const all = [...files.map((f) => ({ name: f.name, bytes: f.bytes })), { name: `manifeste-${tag}.json`, bytes: manifestBytes }];
  const zip = zipStore(all.map((f) => ({ name: `${folder}/${f.name}`, bytes: f.bytes })));
  return { manifest, folder, files: all, zip, snapshot };
}

export type W0Verification = { readonly ok: true; readonly manifest: W0Manifest } | { readonly ok: false; readonly errors: readonly string[] };

/** Revérifie une archive W0 : empreintes du manifeste et inscription de la même révision dans chaque fichier. */
export async function verifyW0Zip(zip: Uint8Array): Promise<W0Verification> {
  const errors: string[] = [];
  let entries;
  try {
    entries = zipRead(zip);
  } catch (e) {
    return { ok: false, errors: [`archive illisible : ${e instanceof Error ? e.message : String(e)}`] };
  }
  const byName = new Map(entries.map((e) => [e.name.slice(e.name.indexOf('/') + 1), e.bytes]));
  const mName = [...byName.keys()].find((n) => n.startsWith('manifeste-'));
  if (!mName) return { ok: false, errors: ['manifeste absent'] };
  const manifest = JSON.parse(new TextDecoder().decode(byName.get(mName))) as W0Manifest;
  if (manifest.format !== W0_MANIFEST_FORMAT) errors.push('format de manifeste inattendu');
  if (byName.size !== manifest.files.length + 1) errors.push('fichiers non déclarés ou manquants');
  const dec = new TextDecoder();
  for (const f of manifest.files) {
    const b = byName.get(f.name);
    if (!b) { errors.push(`${f.name} : absent`); continue; }
    if (`sha256:${await sha256Hex(b)}` !== f.sha256) errors.push(`${f.name} : empreinte différente`);
    if (f.role === 'pdf') {
      const kw = (await PDFDocument.load(b, { updateMetadata: false })).getKeywords() ?? '';
      if (!kw.includes(`revision:${manifest.revision}`) || !kw.includes(`project:${manifest.projectId}`) || !kw.includes(`scene:${manifest.sceneDigest}`)) errors.push(`${f.name} : révision absente des métadonnées`);
    } else if (f.role === 'view_3d_png') {
      const t = pngText(b);
      if (t['kitchenos:revisionId'] !== ascii(manifest.revisionId) || t['kitchenos:sceneDigest'] !== manifest.sceneDigest) errors.push(`${f.name} : révision absente`);
    } else if (f.role === 'project_json') {
      const j = JSON.parse(dec.decode(b)) as { revisionId?: string; sceneDigest?: string };
      if (j.revisionId !== manifest.revisionId || j.sceneDigest !== manifest.sceneDigest) errors.push(`${f.name} : révision différente`);
    } else if (f.role === 'bom_csv') {
      const rows = dec.decode(b).replace(/^﻿/, '').trim().split('\r\n').slice(1);
      if (rows.length === 0 || rows.some((r) => !r.startsWith(`${manifest.revisionId};`))) errors.push(`${f.name} : révision différente`);
    } else if (f.role === 'plan_svg') {
      const s = dec.decode(b);
      if (!s.includes(`data-revision-id="${manifest.revisionId}"`) || !s.includes(manifest.sceneDigest)) errors.push(`${f.name} : révision absente`);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, manifest };
}
