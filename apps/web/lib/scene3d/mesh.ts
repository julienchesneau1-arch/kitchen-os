/**
 * Géométrie 3D → tampons de sommets, en calcul PUR (aucune dépendance à three) : la vue WebGL ne fait que les copier
 * dans des `BufferGeometry`. Les sommets restent en mm, repère pièce (x, y au sol, z haut) ; la conversion vers le
 * repère three (mètres, Y haut) est UNE transformation de groupe (rotation −90° autour de X, échelle 0,001).
 *
 * Regroupement : un lot par (emplacement, aspect, face simple ou double, mur, conflit) → quelques appels de dessin quel
 * que soit le nombre de modules. Chaque lot garde la table triangle → propriétaire pour la sélection au clic.
 *
 * UV (P3b2b) : en mm divisés par l'échelle physique de l'aspect (`tileMm`), LOCALES à chaque élément, décalées d'un
 * pas déterministe tiré de son identifiant stable : aucune fausse continuité de veinage entre pièces distinctes
 * (contrat Surface Engine R4). Le veinage suit l'axe v de la texture : z sur une face verticale (« vertical »),
 * l'axe x local (première arête) sur une face horizontale (« horizontal » = dans la longueur).
 *
 * Précision : float32 exact pour des mm entiers jusqu'à 16 777 216 mm ; erreur ≤ 0,5 µm sur 10 m sinon (D-R11-43).
 * Complexité : O(Σ sommets) pour les prismes et faces convexes ; triangulation par oreilles O(k²) d'un polygone de
 * k sommets (sol de la pièce, k = nombre de murs).
 */
import type { Vec2 } from '@kitchenos/geometry';
import type { Facet, Geometry3D, OwnerKind, Prism, SurfaceSlot, Vec3 } from './geometry';

export interface OwnerRange {
  readonly ownerId: string;
  readonly ownerKind: OwnerKind;
  readonly firstTriangle: number;
  readonly triangleCount: number;
}

export interface MeshBatch {
  readonly key: string;
  readonly slot: SurfaceSlot;
  /** Surfaces posées (façade, plan, sol, repère) : visibles des deux côtés. Prismes : faces extérieures seules. */
  readonly doubleSided: boolean;
  /** Mur porteur du lot (masquage par mur en vue maison de poupée) ; null hors murs. */
  readonly wallId: string | null;
  readonly conflict: boolean;
  /** Clé d'aspect (lot et matière) ; '' = apparence neutre de l'emplacement. */
  readonly look: string;
  /** 6 flottants par triangle si un aspect est fourni (`lookOf`), sinon null. */
  readonly uvs: Float32Array | null;
  /** 9 flottants par triangle (non indexé), mm repère pièce. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Plages contiguës, triées par premier triangle (ordre d'émission). */
  readonly owners: readonly OwnerRange[];
}

export interface LineBatch {
  readonly key: string;
  readonly slot: SurfaceSlot;
  /** 6 flottants par segment, mm repère pièce. */
  readonly positions: Float32Array;
}

export interface MeshOptions {
  /** Modules en conflit (FAIL) : lot distinct, couleur ET contour pointillé. */
  readonly conflicted?: ReadonlySet<string>;
  /** Ouverture → mur, pour masquer un repère avec son mur. */
  readonly openingWall?: ReadonlyMap<string, string>;
  /** Aspect de chaque élément (présentation résolue) ; absent = rendu neutre de P3b1, sans UV. */
  readonly lookOf?: (el: Prism | Facet) => SurfaceLook | null;
}

/** Aspect d'un élément pour le maillage : clé de lot, échelle physique et sens du veinage. */
export interface SurfaceLook {
  readonly key: string;
  /** Côté couvert par la texture (mm) ; null = aspect sans texture (UV au mètre, sans effet visible). */
  readonly tileMm: number | null;
  readonly grain: 'vertical' | 'horizontal';
}

export interface UvFrame {
  readonly ex: Vec2;
  readonly tile: number;
  readonly grain: 'vertical' | 'horizontal';
  readonly ou: number;
  readonly ov: number;
}

/** FNV-1a 32 bits → deux décalages dans [0, 1) : déterministes, indépendants de l'ordre de construction. */
export function uvOffset(id: string): [number, number] {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return [(h & 0xffff) / 0x10000, (h >>> 16) / 0x10000];
}

function frameOf(id: string, first: Vec2, second: Vec2, look: SurfaceLook): UvFrame {
  const dx = second.x - first.x, dy = second.y - first.y;
  const l = Math.hypot(dx, dy);
  const [ou, ov] = uvOffset(id);
  return { ex: l > 0 ? { x: dx / l, y: dy / l } : { x: 1, y: 0 }, tile: look.tileMm ?? 1000, grain: look.grain, ou, ov };
}

/** UV d'un sommet sur une face de normale `n` : (travers du veinage, long du veinage) / échelle + décalage. */
export function uvAt(p: Vec3, n: Vec3, f: UvFrame): [number, number] {
  let s: number, t: number;
  if (Math.abs(n.z) > 0.7) {
    const a = p.x * f.ex.x + p.y * f.ex.y;
    const b = -p.x * f.ex.y + p.y * f.ex.x;
    [s, t] = f.grain === 'horizontal' ? [b, a] : [a, b];
  } else {
    const l = Math.hypot(n.x, n.y) || 1;
    const h = (p.x * -n.y + p.y * n.x) / l;
    [s, t] = f.grain === 'horizontal' ? [p.z, h] : [h, p.z];
  }
  return [s / f.tile + f.ou, t / f.tile + f.ov];
}

const crossZ = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function signedArea(p: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

function inTriangle(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  return crossZ(a, b, p) >= 0 && crossZ(b, c, p) >= 0 && crossZ(c, a, p) >= 0;
}

/**
 * Triangulation par oreilles d'un polygone simple (CCW ou CW) : triangles d'indices, même orientation que l'entrée.
 * Polygone dégénéré (aucune oreille trouvée) : découpe en éventail du reste, jamais de boucle infinie.
 */
export function triangulate(poly: readonly Vec2[]): [number, number, number][] {
  const n = poly.length;
  if (n < 3) return [];
  const flip = signedArea(poly) < 0;
  const idx = Array.from({ length: n }, (_, i) => (flip ? n - 1 - i : i));
  const out: [number, number, number][] = [];
  const emit = (a: number, b: number, c: number) => out.push(flip ? [a, c, b] : [a, b, c]);
  let guard = 0;
  while (idx.length > 3 && guard < n * n) {
    guard++;
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length]!;
      const i1 = idx[k]!;
      const i2 = idx[(k + 1) % idx.length]!;
      const a = poly[i0]!;
      const b = poly[i1]!;
      const c = poly[i2]!;
      if (crossZ(a, b, c) <= 0) continue;
      let ear = true;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (inTriangle(poly[j]!, a, b, c)) { ear = false; break; }
      }
      if (!ear) continue;
      emit(i0, i1, i2);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  for (let k = 1; k + 1 < idx.length; k++) emit(idx[0]!, idx[k]!, idx[k + 1]!);
  return out;
}

/** Normale de Newell (orientation des sommets donnés), unitaire ; (0,0,1) si dégénérée. */
export function newellNormal(c: readonly Vec3[]): Vec3 {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < c.length; i++) {
    const a = c[i]!;
    const b = c[(i + 1) % c.length]!;
    x += (a.y - b.y) * (a.z + b.z);
    y += (a.z - b.z) * (a.x + b.x);
    z += (a.x - b.x) * (a.y + b.y);
  }
  const l = Math.hypot(x, y, z);
  return l > 0 ? { x: x / l, y: y / l, z: z / l } : { x: 0, y: 0, z: 1 };
}

/** Tampon extensible de triangles avec table des propriétaires. */
class TriBuffer {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  /** Repère UV de l'élément en cours ; null = pas d'UV pour ce lot. */
  frame: UvFrame | null = null;
  owners: OwnerRange[] = [];
  private cur: { ownerId: string; ownerKind: OwnerKind; first: number } | null = null;
  get triangles(): number { return this.pos.length / 9; }
  begin(ownerId: string, ownerKind: OwnerKind): void {
    if (this.cur && this.cur.ownerId === ownerId) return;
    this.end();
    this.cur = { ownerId, ownerKind, first: this.triangles };
  }
  end(): void {
    if (!this.cur) return;
    const count = this.triangles - this.cur.first;
    if (count > 0) this.owners.push({ ownerId: this.cur.ownerId, ownerKind: this.cur.ownerKind, firstTriangle: this.cur.first, triangleCount: count });
    this.cur = null;
  }
  tri(a: Vec3, b: Vec3, c: Vec3, n: Vec3): void {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) this.nor.push(n.x, n.y, n.z);
    const f = this.frame;
    if (f) for (const v of [a, b, c]) this.uv.push(...uvAt(v, n, f));
  }
}

const at = (p: Vec2, z: number): Vec3 => ({ x: p.x, y: p.y, z });

/** Prisme → triangles : dessus (+z), dessous (−z), côtés à normale sortante (polygone CCW). */
function addPrism(buf: TriBuffer, p: Prism): void {
  const poly = signedArea(p.polygon) >= 0 ? p.polygon : [...p.polygon].reverse();
  const tris = triangulate(poly);
  for (const [i, j, k] of tris) {
    buf.tri(at(poly[i]!, p.z1), at(poly[j]!, p.z1), at(poly[k]!, p.z1), { x: 0, y: 0, z: 1 });
    buf.tri(at(poly[i]!, p.z0), at(poly[k]!, p.z0), at(poly[j]!, p.z0), { x: 0, y: 0, z: -1 });
  }
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l === 0) continue;
    const n = { x: (b.y - a.y) / l, y: -(b.x - a.x) / l, z: 0 };
    buf.tri(at(a, p.z0), at(b, p.z0), at(b, p.z1), n);
    buf.tri(at(a, p.z0), at(b, p.z1), at(a, p.z1), n);
  }
}

/** Face plane → triangles, orientation de ses sommets (normale de Newell). */
function addFacet(buf: TriBuffer, f: Facet): void {
  const n = newellNormal(f.corners);
  // Projection sur le plan de plus grande composante de la normale, puis triangulation 2D.
  const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
  const flat: Vec2[] = f.corners.map((c) => (az >= ax && az >= ay ? { x: c.x, y: c.y } : ax >= ay ? { x: c.y, y: c.z } : { x: c.z, y: c.x }));
  for (const [i, j, k] of triangulate(flat)) {
    const a = f.corners[i]!, b = f.corners[j]!, c = f.corners[k]!;
    // Orientation du triangle alignée sur la normale de la face (la projection peut l'inverser).
    const tn = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
    const tm = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
    const tz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (tn * n.x + tm * n.y + tz * n.z >= 0) buf.tri(a, b, c, n);
    else buf.tri(a, c, b, n);
  }
}

const NO_LOOK: SurfaceLook = { key: '', tileMm: null, grain: 'vertical' };

/** Lots de triangles et de traits de la géométrie, ordre déterministe (ordre de la géométrie). */
export function meshBatches(g: Geometry3D, o: MeshOptions = {}): { meshes: MeshBatch[]; lines: LineBatch[] } {
  const conflicted = o.conflicted ?? new Set<string>();
  const bufs = new Map<string, { slot: SurfaceSlot; doubleSided: boolean; wallId: string | null; conflict: boolean; look: string; buf: TriBuffer }>();
  // Un module en conflit garde la couleur de conflit (information de sécurité) : son aspect est ignoré.
  const get = (slot: SurfaceSlot, doubleSided: boolean, wallId: string | null, conflict: boolean, look: SurfaceLook | null) => {
    const lk = conflict || !look ? '' : look.key;
    const key = `${slot}|${doubleSided ? 2 : 1}|${wallId ?? ''}|${conflict ? 'c' : ''}${lk ? `|${lk}` : ''}`;
    let b = bufs.get(key);
    if (!b) bufs.set(key, (b = { slot, doubleSided, wallId, conflict, look: lk, buf: new TriBuffer() }));
    return { key, b };
  };
  const lookOf = o.lookOf;
  const wallOf = (ownerId: string, kind: OwnerKind) => (kind === 'wall' ? ownerId : kind === 'opening' ? (o.openingWall?.get(ownerId) ?? null) : null);
  for (const p of g.prisms) {
    const look = lookOf ? lookOf(p) : null;
    const { b } = get(p.slot, false, wallOf(p.ownerId, p.ownerKind), p.ownerKind === 'module' && conflicted.has(p.ownerId), look);
    b.buf.begin(p.ownerId, p.ownerKind);
    b.buf.frame = lookOf ? frameOf(p.id, p.polygon[0]!, p.polygon[1] ?? p.polygon[0]!, look ?? NO_LOOK) : null;
    addPrism(b.buf, p);
  }
  for (const f of g.facets) {
    const look = lookOf ? lookOf(f) : null;
    const { b } = get(f.slot, true, wallOf(f.ownerId, f.ownerKind), f.ownerKind === 'module' && conflicted.has(f.ownerId), look);
    b.buf.begin(f.ownerId, f.ownerKind);
    b.buf.frame = lookOf ? frameOf(f.id, f.corners[0]!, f.corners[1] ?? f.corners[0]!, look ?? NO_LOOK) : null;
    addFacet(b.buf, f);
  }
  const meshes: MeshBatch[] = [];
  for (const [key, b] of bufs) {
    b.buf.end();
    if (!b.buf.triangles) continue;
    meshes.push({ key, slot: b.slot, doubleSided: b.doubleSided, wallId: b.wallId, conflict: b.conflict, look: b.look, uvs: lookOf ? new Float32Array(b.buf.uv) : null,
      positions: new Float32Array(b.buf.pos), normals: new Float32Array(b.buf.nor), owners: b.buf.owners });
  }
  const seg: number[] = [];
  for (const t of g.traces) for (const [a, b] of t.segments) seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
  const lines: LineBatch[] = seg.length ? [{ key: 'appliance|lines', slot: 'appliance', positions: new Float32Array(seg) }] : [];
  return { meshes, lines };
}

/** Propriétaire du triangle `t` d'un lot (recherche dichotomique), null hors plage. */
export function ownerAt(batch: Pick<MeshBatch, 'owners'>, t: number): OwnerRange | null {
  const r = batch.owners;
  let lo = 0, hi = r.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const x = r[mid]!;
    if (t < x.firstTriangle) hi = mid - 1;
    else if (t >= x.firstTriangle + x.triangleCount) lo = mid + 1;
    else return x;
  }
  return null;
}

/** Arêtes d'un prisme (contours bas et haut + montants) : contour de sélection ou de conflit, 6 flottants par arête. */
export function prismEdges(p: Pick<Prism, 'polygon' | 'z0' | 'z1'>): Float32Array {
  const out: number[] = [];
  const n = p.polygon.length;
  for (let i = 0; i < n; i++) {
    const a = p.polygon[i]!;
    const b = p.polygon[(i + 1) % n]!;
    out.push(a.x, a.y, p.z0, b.x, b.y, p.z0, a.x, a.y, p.z1, b.x, b.y, p.z1, a.x, a.y, p.z0, a.x, a.y, p.z1);
  }
  return new Float32Array(out);
}

/**
 * Arêtes des enveloppes de modules (`<id>#body`) dans UN seul tampon : joints visibles entre meubles adjacents pour un
 * seul appel de dessin. `only` restreint aux modules listés (contour des conflits). O(sommets).
 */
export function moduleEdges(g: Pick<Geometry3D, 'prisms'>, only?: ReadonlySet<string>): Float32Array {
  const parts = g.prisms.filter((p) => p.ownerKind === 'module' && p.id === `${p.ownerId}#body` && (!only || only.has(p.ownerId))).map((p) => prismEdges(p));
  const out = new Float32Array(parts.reduce((s, a) => s + a.length, 0));
  let k = 0;
  for (const a of parts) { out.set(a, k); k += a.length; }
  return out;
}
