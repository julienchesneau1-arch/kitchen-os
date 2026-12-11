/**
 * Rendu PDF déterministe du Passport (pdf-lib, polices standard, dates figées).
 * Mêmes entrées → mêmes octets : vérifié par empreinte « golden » en test.
 * Les cotes du plan coté sont les valeurs SAISIES (relevé), jamais des valeurs recalculées. Les chaînes de cotes
 * extérieures de la page d'implantation sont calculées depuis la scène canonique et signalées comme telles.
 */
import { PDFDocument, StandardFonts, rgb, degrees, LineCapStyle } from 'pdf-lib';
import type { PDFFont, PDFPage, RGB } from 'pdf-lib';
import type { ProjectContent, Room } from '@kitchenos/domain';
import { valueOrNull } from '@kitchenos/domain';
import { compositionById, HANDLE_SYSTEM_LABELS } from '@kitchenos/catalog';
import { INDICATIVE_NOTE, presentationSummary } from '@kitchenos/materials';
import { add, placeSpanOnWall, scale as vscale, wallRectangle } from '@kitchenos/geometry';
import type { Vec2 } from '@kitchenos/geometry';
import { analyzeRoom } from '@kitchenos/rules';
import type { RuleResult } from '@kitchenos/rules';
import { buildScene, exteriorDimensions, exteriorOptions, moduleLabel, openingSwingSymbols, planSymbols, readableAngle, wallAttachment } from '@kitchenos/layout';
import type { ExteriorDimensions, Scene } from '@kitchenos/layout';
import type { PassportSnapshot } from './snapshot';
import { buildReentrySheet, rowCells } from './reentry';
import { budgetText, discoveryAnswers, dossierOverview, preferenceLines } from './dossier';
import { FILE_KIND_FR } from './labels';
import { publishableContent } from './publish';

const PAGE: [number, number] = [841.89, 595.28]; // A4 paysage
const MARGIN = 40;
const PT_PER_MM = 72 / 25.4;
export const PRINT_SCALES = [10, 20, 25, 50, 75, 100, 150, 200] as const;

const INK = rgb(0.12, 0.12, 0.12);
const MUTED = rgb(0.4, 0.4, 0.4);
const RED = rgb(0.75, 0.1, 0.1);
const BLUE = rgb(0.1, 0.3, 0.7);
const AMBER = rgb(0.65, 0.4, 0.0);
const OAK = rgb(0.55, 0.37, 0.19);
const FAMILY_FILL: Readonly<Record<string, RGB>> = {
  base: rgb(0.94, 0.89, 0.82), wall: rgb(0.97, 0.95, 0.91), tall: rgb(0.86, 0.78, 0.66), island: rgb(0.91, 0.84, 0.74), filler: rgb(0.9, 0.9, 0.9),
};

/** Remplace les caractères hors WinAnsi (polices standard PDF) ; jamais d'exception de rendu. */
function makeSanitizer(font: PDFFont): (s: string) => string {
  const supported = new Set(font.getCharacterSet());
  const map: Record<string, string> = { '≈': 'env.', '≤': '<=', '≥': '>=', '−': '-', 'Δ': 'd', '→': '->', ' ': ' ', ' ': ' ' };
  return (s) =>
    Array.from(s, (ch) => {
      const m = map[ch] ?? ch;
      return Array.from(m).every((c) => supported.has(c.codePointAt(0)!)) ? m : '?';
    }).join('');
}

const fmtInt = (n: number): string => {
  const s = Math.round(n).toString();
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};
const fmtArea = (mm2: number): string => (mm2 / 1e6).toFixed(2).replace('.', ',');

const budgetLine = (snapshot: PassportSnapshot): string => budgetText(snapshot);

interface Ctx {
  doc: PDFDocument;
  font: PDFFont;
  bold: PDFFont;
  clean: (s: string) => string;
}

function text(ctx: Ctx, page: PDFPage, s: string, x: number, y: number, size = 10, opts: { bold?: boolean; color?: RGB; rotate?: number } = {}) {
  page.drawText(ctx.clean(s), {
    x,
    y,
    size,
    font: opts.bold ? ctx.bold : ctx.font,
    color: opts.color ?? INK,
    ...(opts.rotate !== undefined ? { rotate: degrees(opts.rotate) } : {}),
  });
}

/** Retour à la ligne glouton, O(nombre de mots). */
function wrap(ctx: Ctx, s: string, size: number, width: number): string[] {
  const words = ctx.clean(s).split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (ctx.font.widthOfTextAtSize(cand, size) > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = cand;
  }
  if (cur) lines.push(cur);
  return lines;
}

function header(ctx: Ctx, page: PDFPage, title: string, snapshot: PassportSnapshot) {
  text(ctx, page, 'KitchenOS — Passport (dossier de préparation)', MARGIN, PAGE[1] - MARGIN, 9, { color: MUTED });
  text(ctx, page, title, MARGIN, PAGE[1] - MARGIN - 22, 16, { bold: true });
  text(ctx, page, `Projet : ${snapshot.projectName}`, MARGIN, PAGE[1] - MARGIN - 40, 10);
}

function footer(ctx: Ctx, page: PDFPage, snapshot: PassportSnapshot, i: number, n: number) {
  text(
    ctx,
    page,
    `Révision ${snapshot.revision} · ${snapshot.contentChecksum} · généré ${snapshot.generatedAt} · page ${i}/${n}`,
    MARGIN,
    20,
    7,
    { color: MUTED },
  );
}

/* ------------------------------- Plan ------------------------------- */

export function chooseScale(widthMm: number, heightMm: number, boxPt: { w: number; h: number }): { denominator: number; standard: boolean } {
  for (const s of PRINT_SCALES) {
    if ((widthMm / s) * PT_PER_MM <= boxPt.w && (heightMm / s) * PT_PER_MM <= boxPt.h) return { denominator: s, standard: true };
  }
  const fit = Math.max((widthMm * PT_PER_MM) / boxPt.w, (heightMm * PT_PER_MM) / boxPt.h);
  return { denominator: Math.ceil(fit), standard: false };
}

function drawPlan(ctx: Ctx, page: PDFPage, room: Room) {
  const analysis = analyzeRoom(room);
  const pts = analysis.trace.points;
  const box = { x: MARGIN + 20, y: 90, w: PAGE[0] - 2 * MARGIN - 40, h: PAGE[1] - 90 - 110 };
  if (pts.length < 2) {
    text(ctx, page, 'Plan non traçable : la première cote de mur est inconnue.', box.x, box.y + box.h / 2, 12, { color: RED });
    return;
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(1, Math.max(...xs) - minX);
  const h = Math.max(1, Math.max(...ys) - minY);
  const sc = chooseScale(w, h, { w: box.w, h: box.h });
  const k = PT_PER_MM / sc.denominator;
  const ox = box.x + (box.w - w * k) / 2;
  const oy = box.y + (box.h - h * k) / 2;
  const P = (v: Vec2) => ({ x: ox + (v.x - minX) * k, y: oy + (v.y - minY) * k });

  // Murs tracés (relevé), libellés avec la cote SAISIE.
  room.walls.forEach((wall, i) => {
    const f = analysis.frames[i];
    if (!f) return;
    const a = P(f.start);
    const b = P(f.end);
    page.drawLine({ start: a, end: b, thickness: 2.2, color: INK, lineCap: LineCapStyle.Round });
    const mid = vscale(add(f.start, f.end), 0.5);
    const outward = vscale(f.inward, -1);
    const labelAt = P(add(mid, vscale(outward, 14 / k)));
    let ang = (Math.atan2(f.dir.y, f.dir.x) * 180) / Math.PI;
    if (ang > 90 || ang <= -90) ang += 180;
    const L = valueOrNull(wall.lengthMm);
    const label = `${wall.label} : ${L === null ? '? (inconnu)' : `${fmtInt(L)} mm`}`;
    const tw = ctx.font.widthOfTextAtSize(ctx.clean(label), 8);
    const rad = (ang * Math.PI) / 180;
    text(ctx, page, label, labelAt.x - (Math.cos(rad) * tw) / 2, labelAt.y - (Math.sin(rad) * tw) / 2, 8, { rotate: ang, color: L === null ? RED : INK });
  });

  // Écart de fermeture : matérialisé, jamais refermé.
  const t = analysis.trace;
  if (t.status === 'not_closed' && t.closureErrorMm !== null) {
    const a = P(pts[pts.length - 1]!);
    const b = P(pts[0]!);
    page.drawLine({ start: a, end: b, thickness: 1.2, color: RED, dashArray: [3, 2] });
    text(ctx, page, `Écart de fermeture ${fmtInt(t.closureErrorMm)} mm — non corrigé`, (a.x + b.x) / 2 + 6, (a.y + b.y) / 2 + 6, 8, { color: RED, bold: true });
  }
  if (t.status === 'incomplete') {
    const last = P(pts[pts.length - 1]!);
    text(ctx, page, 'Tracé interrompu : cote ou angle inconnu', last.x + 6, last.y + 6, 8, { color: RED, bold: true });
  }

  // Ouvertures (seulement si placement valide ; sinon listées comme rejetées).
  for (const o of room.openings) {
    const f = analysis.frames[room.walls.findIndex((x) => x.id === o.wallId)];
    const off = valueOrNull(o.offsetMm);
    const ow = valueOrNull(o.widthMm);
    if (!f || off === null || ow === null) continue;
    const sp = placeSpanOnWall(f, off, ow);
    if (!sp.ok) continue;
    page.drawLine({ start: P(sp.from), end: P(sp.to), thickness: 5, color: rgb(1, 1, 1) });
    page.drawLine({ start: P(sp.from), end: P(sp.to), thickness: 1.6, color: BLUE });
    const at = P(add(vscale(add(sp.from, sp.to), 0.5), vscale(f.inward, 10 / k)));
    const sill = valueOrNull(o.sillHeightMm);
    text(ctx, page, `${o.id} ${fmtInt(ow)}${sill === null ? ' allège ?' : ''}${o.swing.kind === 'unknown' ? ' sens ?' : ''}`, at.x - 10, at.y, 7, { color: BLUE });
  }

  // Éléments fixes (rectangles adossés).
  for (const ob of room.obstacles) {
    const f = analysis.frames[room.walls.findIndex((x) => x.id === ob.placement.wallId)];
    const off = valueOrNull(ob.placement.offsetMm);
    const ow = valueOrNull(ob.widthMm);
    const od = valueOrNull(ob.depthMm);
    if (!f || off === null || ow === null || od === null) continue;
    if (!placeSpanOnWall(f, off, ow).ok) continue;
    const poly = wallRectangle(f, off, ow, od).map(P);
    poly.forEach((p, i) => page.drawLine({ start: p, end: poly[(i + 1) % poly.length]!, thickness: 0.8, color: AMBER }));
    const c = poly.reduce((acc, p) => ({ x: acc.x + p.x / poly.length, y: acc.y + p.y / poly.length }), { x: 0, y: 0 });
    text(ctx, page, ob.label, c.x - 12, c.y - 3, 6, { color: AMBER });
  }

  const scaleLabel = sc.standard
    ? `Échelle 1:${sc.denominator} sur A4 — les cotes saisies font foi, ne pas mesurer sur le plan.`
    : `Échelle ajustée (env. 1:${sc.denominator}) — non normalisée ; ne pas mesurer sur le plan.`;
  text(ctx, page, scaleLabel, MARGIN, 62, 8, { color: MUTED });
  text(ctx, page, 'Convention : vue de dessus, murs parcourus dans le sens trigonométrique, Mur 1 horizontal en bas à gauche. Bleu = ouvertures, ambre = éléments fixes, rouge = inconnu / écart.', MARGIN, 50, 7, { color: MUTED });
  const ceil = valueOrNull(room.ceilingHeightMm);
  text(ctx, page, `Hauteur sous plafond : ${ceil === null ? 'inconnue' : `${fmtInt(ceil)} mm`}`, MARGIN, 74, 8);
}

/* --------------------------- Implantation (L3) --------------------------- */

/** Vue de dessus de l'implantation, dérivée de la SCÈNE unique (mêmes coordonnées que 2D/3D). */
/** Corps des cotes extérieures imprimées (pt). */
const DIM_PT = 6;

/**
 * Échelle d'impression de l'implantation, cotes extérieures comprises : la première échelle normalisée où le plan ET
 * ses chaînes tiennent dans le cadre ; sinon échelle ajustée (non normalisée, signalée). Les chaînes dépendent de
 * l'échelle (corps constant en points) : recalculées à chaque essai, O(k · n log n) avec k ≤ 8 + 12.
 */
export function chooseLayoutScale(scene: Scene, boxPt: { w: number; h: number }): { denominator: number; standard: boolean; ext: ExteriorDimensions; bbox: { minX: number; minY: number; w: number; h: number } } {
  const base = scene.walls.flatMap((w) => [w.a, w.b]).concat(scene.modules.flatMap((m) => m.footprint));
  const measure = (den: number) => {
    const k = PT_PER_MM / den;
    // Corps 6 pt ; premier niveau à 8 pt du mur, niveaux espacés de 8,5 pt (lisible à l'impression, compact).
    // Polices standard du PDF (WinAnsi) sans « ≈ » : mention non ambiguë « env. », largeur prise en compte au placement.
    const ext = exteriorDimensions(scene, { ...exteriorOptions(DIM_PT / 0.8 / k), firstOffsetMm: 8 / k, levelStepMm: 8.5 / k, approxPrefix: 'env. ' });
    const xs = base.map((p) => p.x).concat(ext.bounds ? [ext.bounds.minX, ext.bounds.maxX] : []);
    const ys = base.map((p) => p.y).concat(ext.bounds ? [ext.bounds.minY, ext.bounds.maxY] : []);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const bbox = { minX, minY, w: Math.max(1, Math.max(...xs) - minX), h: Math.max(1, Math.max(...ys) - minY) };
    return { ext, bbox, fits: bbox.w * k <= boxPt.w && bbox.h * k <= boxPt.h, ratio: Math.max((bbox.w * k) / boxPt.w, (bbox.h * k) / boxPt.h) };
  };
  for (const den of PRINT_SCALES) {
    const r = measure(den);
    if (r.fits) return { denominator: den, standard: true, ext: r.ext, bbox: r.bbox };
  }
  let den: number = PRINT_SCALES[PRINT_SCALES.length - 1] ?? 200;
  let r = measure(den);
  for (let i = 0; i < 12 && !r.fits; i++) {
    den = Math.ceil(den * r.ratio) + 1;
    r = measure(den);
  }
  return { denominator: den, standard: false, ext: r.ext, bbox: r.bbox };
}

/** Texte centré en (c), tourné de `deg` (repère PDF y vers le haut, comme la pièce). */
function centeredText(ctx: Ctx, page: PDFPage, s: string, c: { x: number; y: number }, size: number, deg: number, color: RGB, halo = false) {
  const t = ctx.clean(s);
  const tw = ctx.font.widthOfTextAtSize(t, size);
  const a = (deg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  if (halo) {
    // Fond blanc sous le libellé : lisible au-dessus des symboles (équivalent du halo SVG).
    const hw = tw / 2 + 1;
    const hh = size * 0.6;
    page.drawRectangle({ x: c.x - ux * hw + uy * hh, y: c.y - uy * hw - ux * hh, width: 2 * hw, height: 2 * hh, rotate: degrees(deg), color: rgb(1, 1, 1), opacity: 0.85 });
  }
  page.drawText(t, { x: c.x - ux * (tw / 2) + uy * size * 0.35, y: c.y - uy * (tw / 2) - ux * size * 0.35, size, font: ctx.font, color, rotate: degrees(deg) });
}

function drawLayoutPlan(ctx: Ctx, page: PDFPage, scene: Scene) {
  // Cadre élargi (P3a1) : sous l'en-tête et au-dessus des trois lignes de légende.
  const box = { x: MARGIN, y: 80, w: PAGE[0] - 2 * MARGIN, h: PAGE[1] - 80 - 92 };
  const pts = scene.walls.flatMap((w) => [w.a, w.b]).concat(scene.modules.flatMap((m) => m.footprint));
  if (pts.length < 2) {
    text(ctx, page, 'Implantation non traçable : relevé incomplet.', box.x, box.y + box.h / 2, 12, { color: RED });
    return;
  }
  const sc = chooseLayoutScale(scene, { w: box.w, h: box.h });
  const { minX, minY, w, h } = sc.bbox;
  const k = PT_PER_MM / sc.denominator;
  const ox = box.x + (box.w - w * k) / 2;
  const oy = box.y + (box.h - h * k) / 2;
  const P = (v: Vec2) => ({ x: ox + (v.x - minX) * k, y: oy + (v.y - minY) * k });
  for (const wl of scene.walls) page.drawLine({ start: P(wl.a), end: P(wl.b), thickness: 2.2, color: INK, lineCap: LineCapStyle.Round });
  for (const o of scene.openings) {
    page.drawLine({ start: P(o.a), end: P(o.b), thickness: 5, color: rgb(1, 1, 1) });
    page.drawLine({ start: P(o.a), end: P(o.b), thickness: 1.6, color: BLUE });
  }
  // Débattement des ouvertures au sens connu (même source que R-LAY-005) ; fenêtre en pointillé.
  for (const s of openingSwingSymbols(scene)) {
    const dash = s.dashed ? { dashArray: [2, 1.5] } : {};
    const arc = s.arc.map(P);
    for (let i = 1; i < arc.length; i++) page.drawLine({ start: arc[i - 1]!, end: arc[i]!, thickness: 0.5, color: BLUE, ...dash });
    page.drawLine({ start: P(s.leaf[0]), end: P(s.leaf[1]), thickness: 0.7, color: BLUE, ...dash });
  }
  for (const ob of scene.obstacles) {
    const poly = ob.footprint.map(P);
    poly.forEach((q, i) => page.drawLine({ start: q, end: poly[(i + 1) % poly.length]!, thickness: 0.8, color: AMBER }));
  }
  // Meubles au sol d'abord, puis meubles hauts (contour pointillé, au-dessus) ; symboles génériques de chaque module.
  const order = [...scene.modules].sort((a, b) => (a.zMin > 0 ? 1 : 0) - (b.zMin > 0 ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const m of order) {
    const poly = m.footprint.map(P);
    const high = m.zMin > 0;
    const path = `M ${poly.map((q) => `${q.x} ${PAGE[1] - q.y}`).join(' L ')} Z`;
    if (high) page.drawSvgPath(path, { x: 0, y: PAGE[1], borderColor: OAK, borderWidth: 0.6, borderDashArray: [2, 2] });
    else page.drawSvgPath(path, { x: 0, y: PAGE[1], color: FAMILY_FILL[m.family ?? 'base'] ?? OAK, borderColor: OAK, borderWidth: 0.9 });
    for (const pr of planSymbols(m).primitives) {
      if (pr.kind === 'line') page.drawLine({ start: P(pr.a), end: P(pr.b), thickness: 0.4, color: MUTED, ...(pr.dashed ? { dashArray: [1.5, 1.5] } : {}) });
      else if (pr.kind === 'poly') pr.pts.map(P).forEach((q, i, arr) => page.drawLine({ start: q, end: arr[(i + 1) % arr.length]!, thickness: 0.4, color: MUTED, ...(pr.dashed ? { dashArray: [1.5, 1.5] } : {}) }));
      else if (pr.kind === 'circle') page.drawCircle({ ...P(pr.c), size: pr.r * k, borderColor: MUTED, borderWidth: 0.4 });
      else centeredText(ctx, page, pr.text, P(pr.at), Math.max(4, pr.sizeMm * k), pr.angleDeg, MUTED);
    }
    page.drawLine({ start: P(m.front.a), end: P(m.front.b), thickness: 1.8, color: OAK });
  }
  // Libellés en dernier, dans l'axe du module, seulement s'ils tiennent dans l'emprise (sinon : liste des modules).
  for (const m of order) {
    const label = moduleLabel(m, 6 / k);
    if (!label) continue;
    const c = m.footprint.reduce((acc, q) => ({ x: acc.x + q.x / m.footprint.length, y: acc.y + q.y / m.footprint.length }), { x: 0, y: 0 });
    centeredText(ctx, page, label, P(c), 6, readableAngle(m.rotationDeg), INK, true);
  }
  // Cotation extérieure (PRD-G2-02) : même source que le Studio et la W0 SVG.
  for (const ch of sc.ext.chains) {
    const a = P(ch.line[0]);
    const b = P(ch.line[1]);
    for (const [p, q] of ch.strokes) page.drawLine({ start: P(p), end: P(q), thickness: 0.35, color: INK });
    for (const [p, q] of ch.extensions) page.drawLine({ start: P(p), end: P(q), thickness: 0.2, color: MUTED });
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const t = { x: ((d.x - d.y) / Math.SQRT2) * 2.2, y: ((d.x + d.y) / Math.SQRT2) * 2.2 };
    for (const cut of [ch.segments[0]?.p0 ?? ch.line[0], ...ch.segments.map((sg) => sg.p1)]) {
      const c = P(cut);
      page.drawLine({ start: { x: c.x - t.x, y: c.y - t.y }, end: { x: c.x + t.x, y: c.y + t.y }, thickness: 0.6, color: INK });
    }
    for (const sg of ch.segments) {
      if (sg.label.leader) page.drawLine({ start: P(sg.label.leader[0]), end: P(sg.label.leader[1]), thickness: 0.2, color: MUTED });
      centeredText(ctx, page, sg.label.text, P(sg.label.at), DIM_PT, sg.label.angleDeg, INK);
    }
  }
  const scaleLabel = sc.standard
    ? `Échelle 1:${sc.denominator} sur A4 — implantation préliminaire, ne pas mesurer sur le plan.`
    : `Échelle ajustée (env. 1:${sc.denominator}) — non normalisée ; ne pas mesurer sur le plan.`;
  text(ctx, page, scaleLabel, MARGIN, 62, 8, { color: MUTED });
  text(ctx, page, 'Trait épais = façade. Pointillé = meuble haut. Bleu = ouvertures, ambre = éléments fixes. Modules génériques : dimensions à valider, aucun prix ni référence fabricant.', MARGIN, 50, 7, { color: MUTED });
  if (sc.ext.chains.length) text(ctx, page, `${EXTERIOR_LEGEND_PDF}`, MARGIN, 40, 7, { color: MUTED });
  if (scene.unplaced.length) text(ctx, page, `Non représentés faute de données : ${scene.unplaced.map((u) => u.id).join(', ')}.`, MARGIN, 74, 8, { color: RED });
}

/** Légende des chaînes sur l'implantation imprimée (convention à valider par des concepteurs, D-R11-33). */
const EXTERIOR_LEGEND_PDF = 'Cotes extérieures calculées depuis la scène, du mur vers l’extérieur : meubles bas, hauts (si différents), ouvertures, longueur du mur ; « env. » = valeur non entière (exacte au µm dans le dossier numérique). Les cotes du relevé font foi.';

/** Vue axonométrique filaire (indicative, non cotée), même scène. Projection isométrique 30°. */
function drawLayoutAxo(ctx: Ctx, page: PDFPage, scene: Scene) {
  const c30 = Math.cos(Math.PI / 6);
  const s30 = 0.5;
  const proj = (x: number, y: number, z: number) => ({ x: (x - y) * c30, y: (x + y) * s30 + z });
  type Edge = readonly [{ x: number; y: number }, { x: number; y: number }, RGB, number];
  const edges: Edge[] = [];
  const box = (fp: readonly Vec2[], z0: number, z1: number, color: RGB, t: number) => {
    const lo = fp.map((p) => proj(p.x, p.y, z0));
    const hi = fp.map((p) => proj(p.x, p.y, z1));
    for (let i = 0; i < fp.length; i++) {
      const j = (i + 1) % fp.length;
      edges.push([lo[i]!, lo[j]!, color, t], [hi[i]!, hi[j]!, color, t], [lo[i]!, hi[i]!, color, t]);
    }
  };
  for (const w of scene.walls) edges.push([proj(w.a.x, w.a.y, 0), proj(w.b.x, w.b.y, 0), INK, 1.2]);
  for (const ob of scene.obstacles) box(ob.footprint, ob.zMin, ob.zMax, AMBER, 0.6);
  for (const m of scene.modules) box(m.footprint, m.zMin, m.zMax, OAK, 0.7);
  const area = { x: MARGIN + 20, y: 90, w: PAGE[0] - 2 * MARGIN - 40, h: PAGE[1] - 90 - 110 };
  if (edges.length === 0) {
    text(ctx, page, 'Aucun élément à représenter.', area.x, area.y + area.h / 2, 12, { color: MUTED });
    return;
  }
  const all = edges.flatMap((e) => [e[0], e[1]]);
  const minX = Math.min(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const W = Math.max(1, Math.max(...all.map((p) => p.x)) - minX);
  const H = Math.max(1, Math.max(...all.map((p) => p.y)) - minY);
  const k = Math.min(area.w / W, area.h / H);
  const T = (p: { x: number; y: number }) => ({ x: area.x + (area.w - W * k) / 2 + (p.x - minX) * k, y: area.y + (area.h - H * k) / 2 + (p.y - minY) * k });
  for (const [a, b, color, t] of edges) page.drawLine({ start: T(a), end: T(b), thickness: t, color });
  text(ctx, page, 'Vue axonométrique filaire, indicative et non cotée — générée depuis la même scène que le plan et la vue 3D.', MARGIN, 62, 8, { color: MUTED });
  const ceil = scene.walls[0]?.heightMm ?? null;
  text(ctx, page, ceil === null ? 'Hauteur des murs inconnue : murs représentés au sol uniquement.' : 'Murs représentés au sol (hauteur sous plafond : voir plan coté).', MARGIN, 50, 7, { color: MUTED });
}

function moduleLines(content: ProjectContent, frames: ReturnType<typeof analyzeRoom>['frames']): string[] {
  if (content.layout.modules.length === 0) return ['Aucun module dans cette révision : implantation non commencée.'];
  return content.layout.modules.map((m) => {
    const att = wallAttachment(m, frames);
    const where = att ? `${content.room.walls[att.wallIndex]!.label} à ${fmtInt(att.offsetMm)} mm` : 'non adossé (îlot ou position libre)';
    const ref = m.catalogRef ? `variante ${m.catalogRef.variantId}` : 'sans référence catalogue';
    const clr =
      m.front.kind === 'none' || m.front.kind === 'open'
        ? 'sans ouvrant'
        : m.front.clearanceMm.kind === 'known'
          ? `${fmtInt(m.front.clearanceMm.value)} mm`
          : 'INCONNU';
    const comp = m.front.kind === 'none' || m.front.kind === 'open' ? undefined : m.front.composition;
    const facade = comp ? ` — façade ${compositionById(comp.id).label.toLowerCase()} (composition générique, à valider)` : '';
    return `${m.id} — ${m.label} (${ref}) — L ${fmtInt(m.widthMm)} × P ${fmtInt(m.depthMm)} × H ${fmtInt(m.heightMm)}, élévation ${fmtInt(m.elevationMm)} — x ${fmtInt(m.xMm)}, y ${fmtInt(m.yMm)}, rotation ${String(m.rotationDeg).replace('.', ',')}° — ${where} — débattement façade ${clr}${facade} — provenance ${m.provenance.sourceType}`;
  });
}

/** Système de prise choisi (D-R11-54) : une ligne, jamais supposée ; absent = aucune ligne. */
function handleSystemLine(content: ProjectContent): string | null {
  const s = content.layout.frontSystem;
  if (!s) return null;
  const gorge = s.handle === 'gorge' ? ' ; incidence possible sur les hauteurs (BR-DIM-USAGE, R12 en attente) : aucune cote modifiée' : '';
  return `Système de prise choisi : ${HANDLE_SYSTEM_LABELS[s.handle].toLowerCase()} (générique, à valider avec votre concepteur${gorge}).`;
}

/* --------------------------- Fiche de ressaisie --------------------------- */

const RS_HEAD = ['N°', 'Élément', 'Mur', 'Repère', 'Type', 'Début mur', 'Long./larg.', 'Haut.', 'Allège/élév.', 'Prof.', 'Angle fin', 'Vantail', 'Remarques'] as const;
const RS_W = [24, 50, 44, 40, 92, 48, 50, 40, 52, 38, 40, 80] as const;

/** Tableau paginé de la fiche de ressaisie ; renvoie les pages créées. O(lignes × colonnes). */
function drawReentryPages(ctx: Ctx, snapshot: PassportSnapshot, content: ProjectContent): PDFPage[] {
  const sheet = buildReentrySheet(snapshot, content);
  const usable = PAGE[0] - 2 * MARGIN;
  const widths = [...RS_W, usable - RS_W.reduce((a, b) => a + b, 0)];
  const out: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;
  const SIZE = 7;
  const LH = SIZE + 2;
  const newPage = (cont: boolean) => {
    page = ctx.doc.addPage(PAGE);
    out.push(page);
    header(ctx, page, cont ? 'Fiche de ressaisie (suite)' : 'Fiche de ressaisie', snapshot);
    y = PAGE[1] - MARGIN - 60;
  };
  const para = (s: string, size: number, color: RGB = INK, bold = false) => {
    for (const l of wrap(ctx, s, size, usable)) {
      text(ctx, page, l, MARGIN, y, size, { color, bold });
      y -= size + 3;
    }
  };
  const drawRow = (cells: readonly string[], bold: boolean, fill: boolean) => {
    const lines = cells.map((c, i) => (c ? wrap(ctx, c, SIZE, widths[i]! - 4) : ['']));
    const h = Math.max(...lines.map((l) => l.length)) * LH + 3;
    if (y - h < 40) {
      newPage(true);
      drawRow(RS_HEAD, true, true);
    }
    if (fill) page.drawRectangle({ x: MARGIN, y: y - h + LH - 1, width: usable, height: h, color: rgb(0.93, 0.93, 0.93) });
    let x = MARGIN;
    lines.forEach((ls, i) => {
      ls.forEach((l, j) => {
        const unknown = l === 'INCONNU';
        text(ctx, page, l, x + 2, y - j * LH, SIZE, { bold: bold || unknown, color: unknown ? RED : INK });
      });
      x += widths[i]!;
    });
    page.drawLine({ start: { x: MARGIN, y: y - h + LH - 1 }, end: { x: MARGIN + usable, y: y - h + LH - 1 }, thickness: 0.3, color: MUTED });
    y -= h;
  };

  newPage(false);
  para('Relevé rangé dans un ordre de saisie générique : pièce, murs, ouvertures, éléments fixes, réseaux, dénivelés. Cotes en mm, angles en degrés, valeurs saisies.', 8, MUTED);
  for (const c of sheet.conventions) para(`• ${c}`, 7, MUTED);
  for (const w of sheet.warnings) para(`ATTENTION — ${w}`, 8, RED, true);
  y -= 4;
  drawRow(RS_HEAD, true, true);
  for (const r of sheet.rows) drawRow(rowCells(r), false, false);
  return out;
}

/* ------------------------------- Document ------------------------------- */

const STATUS_FR: Record<RuleResult['status'], string> = { PASS: 'PASS', FAIL: 'FAIL', UNKNOWN: 'INCONNU', NOT_APPLICABLE: 'N/A' };

/* ------------------------------- Pages de texte paginées ------------------------------- */

interface Section {
  readonly title: string;
  readonly lines: readonly string[];
}

/** Pages de sections titrées, retour à la ligne et pagination ; O(nombre total de mots). */
function drawSections(
  ctx: Ctx,
  title: string,
  snapshot: PassportSnapshot,
  sections: readonly Section[],
  opts: { size?: number; muted?: (line: string) => boolean } = {},
): PDFPage[] {
  const size = opts.size ?? 9;
  const pages: PDFPage[] = [];
  let page = ctx.doc.addPage(PAGE);
  pages.push(page);
  header(ctx, page, title, snapshot);
  let y = PAGE[1] - MARGIN - 66;
  const ensure = (need: number) => {
    if (y - need < 40) {
      page = ctx.doc.addPage(PAGE);
      pages.push(page);
      header(ctx, page, `${title} (suite)`, snapshot);
      y = PAGE[1] - MARGIN - 66;
    }
  };
  for (const sec of sections) {
    ensure(size + 22);
    text(ctx, page, sec.title, MARGIN, y, size + 2, { bold: true });
    y -= size + 8;
    for (const l of sec.lines) {
      const wrapped = wrap(ctx, l, size, PAGE[0] - 2 * MARGIN - 10);
      ensure(wrapped.length * (size + 3));
      for (const w of wrapped) {
        const color = /INCONNU/.test(w) ? RED : opts.muted?.(l) ? MUTED : INK;
        text(ctx, page, w, MARGIN + 10, y, size, { color });
        y -= size + 3;
      }
    }
    y -= 6;
  }
  return pages;
}

export async function renderPassportPdf(snapshot: PassportSnapshot, fullContent: ProjectContent): Promise<Uint8Array> {
  // Seul le contenu publiable est imprimé : les sources non autorisées par le client sont retenues.
  const content = publishableContent(fullContent).content;
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ctx: Ctx = { doc, font, bold, clean: makeSanitizer(font) };
  const fixed = new Date(snapshot.generatedAt);
  doc.setTitle(ctx.clean(`Passport ${snapshot.projectName} — révision ${snapshot.revision}`));
  doc.setSubject(snapshot.contentChecksum);
  doc.setKeywords([`revision:${snapshot.revision}`, `project:${snapshot.projectId}`, `schema:${snapshot.schema}`, `scene:${snapshot.layout.sceneDigest}`]);
  doc.setProducer(`${snapshot.generator.name} ${snapshot.generator.version}`);
  doc.setCreator(`${snapshot.generator.name} ${snapshot.generator.version}`);
  doc.setCreationDate(fixed);
  doc.setModificationDate(fixed);

  const pages: PDFPage[] = [];

  // Page 1 — Aperçu du dossier (une page, Atelier 03 §3)
  pages.push(...drawSections(ctx, 'Aperçu du dossier', snapshot, dossierOverview(snapshot, content), { size: 9 }));

  // Page 2 — Synthèse technique
  const p1 = doc.addPage(PAGE);
  pages.push(p1);
  header(ctx, p1, 'Synthèse', snapshot);
  let y = PAGE[1] - MARGIN - 70;
  const line = (s: string, size = 10, opts: { bold?: boolean; color?: RGB } = {}) => {
    for (const l of wrap(ctx, s, size, PAGE[0] - 2 * MARGIN)) {
      text(ctx, p1, l, MARGIN, y, size, opts);
      y -= size + 4;
    }
  };
  line(`Révision figée : ${snapshot.revision}    Empreinte du contenu : ${snapshot.contentChecksum}`, 9);
  line(`Généré le ${snapshot.generatedAt} par ${snapshot.generator.name} ${snapshot.generator.version} · règles ${snapshot.ruleset.id} ${snapshot.ruleset.version}`, 9, { color: MUTED });
  y -= 6;
  const d = snapshot.derived;
  line(
    d.areaMm2 !== null
      ? `Surface au sol (calculée depuis le relevé fermé) : ${fmtArea(d.areaMm2)} m²`
      : `Surface au sol : non calculée (${d.areaRefusal ?? 'motif inconnu'}).`,
    11,
    { bold: true },
  );
  if (d.closureErrorMm !== null) line(`Écart de fermeture du relevé : ${fmtInt(d.closureErrorMm)} mm`, 10);
  line(budgetLine(snapshot), 10);
  y -= 6;
  const c = snapshot.counts;
  line(`Contrôles locaux : ${c.PASS} PASS · ${c.FAIL} FAIL · ${c.UNKNOWN} INCONNU · ${c.NOT_APPLICABLE} N/A — aucun verdict global.`, 10, { bold: true });
  line(
    snapshot.technicalExportBlocked
      ? 'Export technique (ex. logiciel de conception) : BLOQUÉ tant que les points signalés ne sont pas levés. Le présent dossier reste utilisable.'
      : 'Aucun point bloquant pour un export technique n’a été détecté par les contrôles locaux (ce n’est pas une validation).',
    9,
    { color: snapshot.technicalExportBlocked ? RED : INK },
  );
  line(`Valeurs inconnues conservées comme inconnues : ${snapshot.unknowns.length}.`, 9);
  y -= 10;
  line('Avertissements', 11, { bold: true });
  for (const dsc of snapshot.disclaimers) line(`• ${dsc}`, 9);

  // Page 2 — Plan coté
  const p2 = doc.addPage(PAGE);
  pages.push(p2);
  header(ctx, p2, 'Plan coté (préliminaire)', snapshot);
  drawPlan(ctx, p2, content.room);

  // Implantation (L3) — une seule scène pour la vue de dessus, l'axonométrie et la liste (PRD T09, DATA-03).
  const analysis = analyzeRoom(content.room);
  const scene = buildScene(content, analysis);
  const pl = doc.addPage(PAGE);
  pages.push(pl);
  header(ctx, pl, 'Implantation (préliminaire) — vue de dessus', snapshot);
  drawLayoutPlan(ctx, pl, scene);
  const pa = doc.addPage(PAGE);
  pages.push(pa);
  header(ctx, pa, 'Implantation — vue axonométrique indicative', snapshot);
  drawLayoutAxo(ctx, pa, scene);
  pages.push(
    ...drawSections(ctx, 'Implantation — modules', snapshot, [
      { title: `Modules (repère pièce, mm) · scène ${snapshot.layout.sceneDigest}`, lines: [...moduleLines(content, analysis.frames), ...[handleSystemLine(content)].filter((l): l is string => l !== null)] },
      {
        title: 'Conventions',
        lines: [
          'Position = coin arrière gauche du module ; rotation dans le sens trigonométrique ; x le long du Mur 1, y vers l’intérieur.',
          `Catalogue ${snapshot.layout.catalog.id} ${snapshot.layout.catalog.version} : variantes génériques, dimensions à valider, aucun prix ni référence fabricant.`,
          `Débord du plan de travail : ${content.layout.worktopOverhangMm.kind === 'known' ? `${fmtInt(content.layout.worktopOverhangMm.value)} mm` : 'INCONNU (passages non certifiés)'}.`,
          'Passages : cible de confort 900 mm déclarée (H-20) — ce n’est pas une norme d’accessibilité PMR.',
          `Propositions refusées par le client (non reproposées) : ${content.layout.refusedProposals.length}.`,
        ],
      },
    ]),
  );

  // Intentions de matières (P3b2b) : seulement si le client en a choisi ; dossiers sans présentation inchangés.
  if (content.presentation) {
    const sum = presentationSummary(content.presentation);
    pages.push(
      ...drawSections(ctx, 'Intentions de matières (indicatives)', snapshot, [
        { title: 'Nature de ces choix', lines: [INDICATIVE_NOTE, `Ambiance lumineuse de présentation : ${sum.light.toLowerCase()}.`] },
        ...sum.schemes.map((sc) => ({ title: `${sc.name}${sc.active ? ' (affichée)' : ''}`, lines: sc.lines })),
      ]),
    );
  }

  // Découverte et préférences (S02)
  const disc = content.discovery;
  pages.push(
    ...drawSections(ctx, 'Découverte et préférences', snapshot, [
      { title: 'Réponses (déclarées par le client)', lines: discoveryAnswers(disc).map((a) => `${a.question} : ${a.answer}`) },
      { title: 'Liste de souhaits, appareils, contraintes, style', lines: preferenceLines(disc).length ? preferenceLines(disc) : ['Aucune préférence déclarée.'] },
      { title: 'Arbitrages', lines: disc.tradeoffs.length ? disc.tradeoffs.map((t) => `• ${t.statement}`) : ['Aucun arbitrage déclaré.'] },
    ]),
  );

  // Sources et inspirations (S03) — références, jamais de contenu copié ni lu automatiquement
  const src = content.sources;
  pages.push(
    ...drawSections(ctx, 'Sources et inspirations', snapshot, [
      {
        title: 'Fichiers de référence (consultation manuelle, sans lecture automatique)',
        lines: src.files.length
          ? src.files.map((f) => `${FILE_KIND_FR[f.kind]} « ${f.label} » — ${f.mime}, ${fmtInt(f.sizeBytes)} octets, sha256 ${f.sha256.slice(0, 16)}…`)
          : ['Aucun fichier partagé.'],
      },
      {
        title: 'Liens d’inspiration (conservés tels quels ; contenu non copié, propriété de leurs auteurs)',
        lines: src.inspirations.length
          ? src.inspirations.map((i) => `« ${i.label || 'sans titre'} » — ${i.url}${i.note.trim() ? ` — ${i.note.trim()}` : ''}`)
          : ['Aucun lien partagé.'],
      },
      {
        title: 'Sources retenues',
        lines: [`${snapshot.withheld.files} fichier(s) et ${snapshot.withheld.inspirations} lien(s) non partagés par le client.`],
      },
    ]),
  );

  // Fiche de ressaisie
  pages.push(...drawReentryPages(ctx, snapshot, content));

  // Pages suivantes — Éléments à vérifier
  let p = doc.addPage(PAGE);
  pages.push(p);
  header(ctx, p, 'Éléments à vérifier', snapshot);
  y = PAGE[1] - MARGIN - 70;
  const ensure = (need: number) => {
    if (y - need < 40) {
      p = doc.addPage(PAGE);
      pages.push(p);
      header(ctx, p, 'Éléments à vérifier (suite)', snapshot);
      y = PAGE[1] - MARGIN - 70;
    }
  };
  const toVerify = snapshot.results.filter((r) => r.status === 'FAIL' || r.status === 'UNKNOWN');
  if (toVerify.length === 0) {
    text(ctx, p, 'Aucun contrôle local en échec ou inconnu.', MARGIN, y, 10);
    y -= 16;
  }
  for (const r of toVerify) {
    const lines = wrap(ctx, `[${STATUS_FR[r.status]}] ${r.ruleId} (${r.subject.kind} ${r.subject.id}) — ${r.message}`, 9, PAGE[0] - 2 * MARGIN);
    ensure(lines.length * 13 + 4);
    for (const l of lines) {
      text(ctx, p, l, MARGIN, y, 9, { color: r.status === 'FAIL' ? RED : INK });
      y -= 13;
    }
    y -= 3;
  }
  ensure(40);
  y -= 8;
  text(ctx, p, 'Champs inconnus (chemin dans le modèle → motif)', MARGIN, y, 11, { bold: true });
  y -= 16;
  if (snapshot.unknowns.length === 0) {
    text(ctx, p, 'Aucun champ inconnu dans le modèle à cette révision.', MARGIN, y, 8, { color: MUTED });
    y -= 12;
  }
  for (const u of snapshot.unknowns) {
    ensure(14);
    text(ctx, p, `${u.path.replace(/^\$\./, '')} → ${u.reason}`, MARGIN, y, 8, { color: MUTED });
    y -= 12;
  }

  // Historique des révisions (PRD V2 §3 F)
  pages.push(
    ...drawSections(ctx, 'Historique des révisions', snapshot, [
      {
        title: `Révision figée dans ce dossier : ${snapshot.revision}`,
        lines: snapshot.history.length
          ? snapshot.history.map((h) => `Révision ${h.revision} — ${h.createdAt} — ${h.contentChecksum}${h.revision === snapshot.revision ? ' (figée ici)' : ''}`)
          : ['Historique non fourni par la source (export local).'],
      },
    ]),
  );

  pages.forEach((pg, i) => footer(ctx, pg, snapshot, i + 1, pages.length));
  return doc.save({ useObjectStreams: false });
}
