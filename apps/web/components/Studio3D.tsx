'use client';
/**
 * Vue 3D WebGL (three.js 0.187, MIT — ADR-003), chargée à la demande. PROJECTION de la scène canonique, jamais une
 * seconde source de vérité : scène → géométrie métier en mm exacts (`sceneGeometry3d`) → lots de triangles purs
 * (`meshBatches`) → three. Apparence (`appearance.ts`) et décor (`decor.ts`, vide en P3a2) sont des couches séparées,
 * sans effet sur la géométrie, la nomenclature ni la W0.
 *
 * - Caméras : maison de poupée orthographique (défaut, murs face caméra masqués), perspective, dessus, élévation par mur,
 *   cadrage de la sélection ; orbite contrainte (jamais sous le sol, cible bornée à la pièce) ; souris, tactile, clavier.
 * - Sélection : clic → même état que le plan 2D ; sélection et conflit marqués par un CONTOUR (jamais la couleur seule).
 * - Rendu à la demande ; boucle continue seulement pendant un geste ou une transition ; paliers de qualité descendants.
 * - Perte du contexte WebGL : message, projet intact, reconstruction automatique à la restauration.
 * - Sans WebGL : axonométrie SVG (même géométrie) + description textuelle.
 * - Caméra et point de vue conservés entre deux affichages (`poseRef`, tenu par le Studio).
 * - Présentation (P3b2b) : aspects résolus par élément (`looks.ts`), UV par pièce, matières et textures partagées
 *   (`MaterialCache`), ambiances Jour / Fin de journée / Soir (`lighting.ts`). Sans présentation : rendu neutre de P3b1,
 *   identique (mêmes lots, mêmes lumières, sans mappage tonal).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MutableRefObject } from 'react';
import type { LightMood, Presentation } from '@kitchenos/domain';
import type { Scene, WallAxis } from '@kitchenos/layout';
import { wallAxes } from '@kitchenos/layout';
import { ArrowLeft, Eye, Focus, Grid2x2, House, PanelTop, RotateCcw, RotateCw } from 'lucide-react';
import { sceneGeometry3d } from '../lib/scene3d/geometry';
import type { Geometry3D, Vec3 } from '../lib/scene3d/geometry';
import { meshBatches, moduleEdges, ownerAt, prismEdges } from '../lib/scene3d/mesh';
import type { LineBatch, MeshBatch } from '../lib/scene3d/mesh';
import { BACKGROUND_3D, DISPLAY_STATES, materialFor, NEUTRAL_APPEARANCE, NEUTRAL_LIGHTING } from '../lib/scene3d/appearance';
import { boxCorners, elevationPose, frameCorners, hiddenWalls, occlusionInput, PRESET_DIRECTIONS, presetPose, toWorld } from '../lib/scene3d/camera';
import type { FrameOptions, OcclusionInput, V3, ViewPose, ViewPreset } from '../lib/scene3d/camera';
import { axonometricView } from '../lib/scene3d/axonometric';
import { detailedGeometry, partStyleFor, styleOverridesFromSearch } from '../lib/scene3d/parts';
import type { PartStyle } from '../lib/scene3d/parts';
import { FrameMonitor, forcedTier, initialTier, pixelRatioFor, TEXTURE_LEVELS, TIERS } from '../lib/scene3d/quality';
import { lookTable } from '../lib/scene3d/looks';
import { MaterialCache } from '../lib/scene3d/material-cache';
import type { TextureStats } from '../lib/scene3d/material-cache';
import { moodLighting } from '../lib/scene3d/lighting';
import type { QualityTier } from '../lib/scene3d/quality';
import { IconButton } from './StudioChrome';

type Mode = 'loading' | 'webgl' | 'fallback';

/** Capture PNG de la vue 3D telle que rendue (scène dont l'empreinte est `digest`) ; null si WebGL indisponible. */
export type Capture3D = () => { readonly png: Uint8Array; readonly digest: string } | null;

/** Point de vue conservé par le Studio entre deux affichages de la vue 3D. */
export interface SavedPose {
  readonly preset: ViewPreset;
  readonly wallId: string | null;
  readonly projection: ViewPose['projection'];
  readonly position: V3;
  readonly target: V3;
  /** Orthographique : demi-hauteur visible effective (m), zoom compris. */
  readonly halfHeight: number;
}

type Three = typeof import('three');
type Controls = import('three/examples/jsm/controls/OrbitControls.js').OrbitControls;

interface Engine {
  three: Three;
  renderer: import('three').WebGLRenderer;
  canvas: HTMLCanvasElement;
  world: import('three').Scene;
  root: import('three').Group;
  persp: import('three').PerspectiveCamera;
  ortho: import('three').OrthographicCamera;
  cam: import('three').PerspectiveCamera | import('three').OrthographicCamera;
  controls: Controls;
  meshes: { mesh: import('three').Mesh; batch: MeshBatch }[];
  extras: import('three').Object3D[];
  outline: import('three').Object3D | null;
  view: { preset: ViewPreset; wallId: string | null; halfHeight: number };
  anim: { t0: number; dur: number; p0: import('three').Vector3; p1: import('three').Vector3; q0: import('three').Vector3; q1: import('three').Vector3; h0: number; h1: number } | null;
  size: { w: number; h: number };
  monitor: FrameMonitor;
  lost: boolean;
  /** Aucun geste depuis le dernier préréglage : un redimensionnement recadre. */
  pristine: boolean;
  geo: Geometry3D | null;
  axes: readonly WallAxis[];
  centre: { x: number; y: number };
  occ: OcclusionInput | null;
  requestRender: () => void;
  cache: MaterialCache;
  /** Lumières en place (neutres ou d'ambiance) et environnement d'ambiance (PMREM), recréés à la demande. */
  lights: import('three').Object3D[];
  env: import('three').WebGLRenderTarget | null;
  shadows: boolean;
  /**
   * Carte d'ombre calculée une fois par état, pas à chaque image : l'ombre d'un soleil ne dépend pas du point de vue.
   * `shadowGen` change avec les lumières ou les maillages ; avec les murs masqués, il forme la clé du dernier état rendu.
   */
  shadowGen: number;
  shadowKey: string;
  shadowUpdates: number;
}

const FOV = 45;
const isOrtho = (c: import('three').Camera): c is import('three').OrthographicCamera => (c as import('three').OrthographicCamera).isOrthographicCamera === true;
const reducedMotion = () => (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) || false;

function dataUrlBytes(url: string): Uint8Array {
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function frameOpts(e: Pick<Engine, 'size'>): FrameOptions {
  return { aspect: e.size.w / Math.max(1, e.size.h), fovYDeg: FOV, verticalInset: 0.02, near: 0.05 };
}

function setOrtho(o: import('three').OrthographicCamera, halfHeight: number, aspect: number): void {
  o.left = -halfHeight * aspect;
  o.right = halfHeight * aspect;
  o.top = halfHeight;
  o.bottom = -halfHeight;
}

/** Pose d'un préréglage (élévation : mur demandé ou premier mur). */
function poseFor(e: Engine, preset: ViewPreset, wallId: string | null): ViewPose | null {
  const g = e.geo;
  if (!g) return null;
  if (preset !== 'elevation') return presetPose(g, preset, frameOpts(e));
  const ax = e.axes.find((a) => a.wallId === wallId) ?? e.axes[0];
  if (!ax) return null;
  return elevationPose(ax, g.bounds?.max.z ?? 2500, frameOpts(e));
}

function currentPose(e: Engine): SavedPose {
  const p = e.cam.position;
  const t = e.controls.target;
  const ortho = isOrtho(e.cam);
  return { preset: e.view.preset, wallId: e.view.wallId, projection: ortho ? 'orthographic' : 'perspective', position: [p.x, p.y, p.z], target: [t.x, t.y, t.z], halfHeight: ortho ? e.view.halfHeight / (e.cam.zoom || 1) : 0 };
}

function poseToSaved(v: ViewPose): SavedPose {
  return { preset: v.preset, wallId: v.wallId ?? null, projection: v.projection, position: v.position, target: v.target, halfHeight: v.halfHeight };
}

/** Applique une pose ; transition courte seulement si même projection et mouvement non réduit. */
function applyPose(e: Engine, p: SavedPose, near: number, far: number, animate: boolean): void {
  const three = e.three;
  const cam = p.projection === 'orthographic' ? e.ortho : e.persp;
  const aspect = e.size.w / Math.max(1, e.size.h);
  const same = cam === e.cam;
  const fromHh = isOrtho(e.cam) ? e.view.halfHeight / (e.cam.zoom || 1) : p.halfHeight;
  e.view = { preset: p.preset, wallId: p.wallId, halfHeight: p.halfHeight };
  cam.near = near;
  cam.far = far;
  if (isOrtho(cam)) { cam.zoom = 1; setOrtho(cam, animate && same ? fromHh : p.halfHeight, aspect); } else cam.aspect = aspect;
  cam.updateProjectionMatrix();
  e.controls.enableRotate = p.preset === 'dollhouse' || p.preset === 'perspective';
  e.controls.minPolarAngle = 0;
  e.controls.maxPolarAngle = p.preset === 'elevation' ? Math.PI / 2 : Math.PI / 2 - 0.03;
  if (animate && same) {
    e.anim = { t0: performance.now(), dur: 260, p0: cam.position.clone(), p1: new three.Vector3(...p.position), q0: e.controls.target.clone(), q1: new three.Vector3(...p.target), h0: fromHh, h1: p.halfHeight };
    e.view.halfHeight = fromHh;
  } else {
    e.anim = null;
    cam.position.set(...p.position);
    e.controls.target.set(...p.target);
  }
  e.cam = cam;
  e.controls.object = cam;
  e.controls.update();
}

/** Murs masqués : maison de poupée et perspective (murs face caméra) ; élévation : tous sauf le mur visé. */
function updateHidden(e: Engine): string[] {
  let hid: Set<string>;
  if (e.view.preset === 'elevation') hid = new Set(e.axes.map((a) => a.wallId).filter((id) => id !== e.view.wallId));
  else {
    const p = e.cam.position;
    const t = e.controls.target;
    hid = hiddenWalls(e.axes, { position: [p.x, p.y, p.z], target: [t.x, t.y, t.z], preset: e.view.preset }, e.centre, e.occ ?? undefined);
  }
  for (const m of e.meshes) if (m.batch.wallId) m.mesh.visible = !hid.has(m.batch.wallId);
  return [...hid].sort();
}

/** Une image : murs masqués selon le point de vue ; carte d'ombre recalculée seulement si son état a changé. */
/**
 * Géométries distinctes présentes dans la scène (visibles ou masquées). three ne
 * compte en mémoire GPU que les géométries déjà dessinées une fois : un mur masqué
 * au démarrage est envoyé au premier regard. Une géométrie GPU absente de la scène
 * serait une fuite ; d'où l'invariant `géométries GPU <= géométries de scène`.
 */
function sceneGeometries(root: import('three').Object3D): number {
  const seen = new Set<string>();
  root.traverse((o) => {
    const g = (o as import('three').Object3D & { geometry?: { uuid: string } }).geometry;
    if (g) seen.add(g.uuid);
  });
  return seen.size;
}

function renderFrame(e: Engine): string[] {
  const hid = updateHidden(e);
  const key = `${e.shadowGen}|${hid.join()}`;
  if (key !== e.shadowKey) {
    e.shadowKey = key;
    e.renderer.shadowMap.needsUpdate = true;
    if (e.renderer.shadowMap.enabled) e.shadowUpdates++;
  }
  e.renderer.render(e.world, e.cam);
  return hid;
}

function disposeObject(o: import('three').Object3D): void {
  o.traverse((x) => {
    (x as import('three').Mesh).geometry?.dispose();
    const m = (x as import('three').Mesh).material as import('three').Material | import('three').Material[] | undefined;
    if (Array.isArray(m)) m.forEach((k) => k.dispose());
    else m?.dispose();
  });
}

/**
 * Recrée les maillages depuis les lots purs ; matières tirées du cache (réutilisées, textures partagées) ; traits
 * d'appareils et contours de conflit. Les matières des maillages appartiennent au cache : seule la géométrie est libérée ici.
 */
function syncMeshes(e: Engine, batches: { meshes: readonly MeshBatch[]; lines: readonly LineBatch[] }, conflictEdges: Float32Array, jointEdges: Float32Array, looks: ReadonlyMap<string, import('@kitchenos/materials').ResolvedAppearance> | null): void {
  const three = e.three;
  for (const m of e.meshes) { e.root.remove(m.mesh); m.mesh.geometry.dispose(); }
  for (const x of e.extras) { e.root.remove(x); disposeObject(x); }
  e.meshes = [];
  e.extras = [];
  e.cache.begin();
  for (const b of batches.meshes) {
    const geo = new three.BufferGeometry();
    geo.setAttribute('position', new three.BufferAttribute(b.positions, 3));
    geo.setAttribute('normal', new three.BufferAttribute(b.normals, 3));
    if (b.uvs) geo.setAttribute('uv', new three.BufferAttribute(b.uvs, 2));
    const spec = materialFor(NEUTRAL_APPEARANCE, b.slot);
    // Décalage de profondeur : sol derrière tout, volumes derrière les surfaces posées (façade, plan), traits devant.
    const offset = b.slot === 'floor' ? 3 : b.doubleSided ? 1 : b.slot === 'carcass' || b.slot === 'plinth' || b.slot === 'obstacle' ? 2 : 0;
    const neutral = b.conflict ? { ...spec, fill: DISPLAY_STATES.conflict.fill } : spec;
    const mat = e.cache.acquire({ slot: b.slot, doubleSided: b.doubleSided, offset, neutral, look: b.look ? (looks?.get(b.look) ?? null) : null });
    const mesh = new three.Mesh(geo, mat);
    mesh.name = b.key;
    mesh.castShadow = mesh.receiveShadow = e.shadows;
    e.root.add(mesh);
    e.meshes.push({ mesh, batch: b });
  }
  e.cache.end();
  const lines = (pos: Float32Array, mat: import('three').LineBasicMaterial | import('three').LineDashedMaterial, name: string) => {
    const geo = new three.BufferGeometry();
    geo.setAttribute('position', new three.BufferAttribute(pos, 3));
    const seg = new three.LineSegments(geo, mat);
    seg.name = name;
    e.root.add(seg);
    e.extras.push(seg);
    return seg;
  };
  for (const l of batches.lines) lines(l.positions, new three.LineBasicMaterial({ color: materialFor(NEUTRAL_APPEARANCE, l.slot).color }), l.key);
  // Joints : un seul tampon pour tous les meubles (1 appel de dessin), sous les traits de conflit et de sélection.
  if (jointEdges.length) lines(jointEdges, new three.LineBasicMaterial({ color: DISPLAY_STATES.joint.color, transparent: true, opacity: DISPLAY_STATES.joint.opacity, depthWrite: false }), 'modules|joints');
  if (conflictEdges.length) lines(conflictEdges, new three.LineDashedMaterial({ color: DISPLAY_STATES.conflict.color, dashSize: 60, gapSize: 40 }), 'conflict|edges').computeLineDistances();
}

/** Contour de sélection : trait plein (masqué par les volumes) + trait atténué visible à travers. */
function setOutline(e: Engine, edges: Float32Array | null): void {
  const three = e.three;
  if (e.outline) { e.root.remove(e.outline); disposeObject(e.outline); e.outline = null; }
  if (!edges) return;
  const g = new three.Group();
  g.name = 'selection|edges';
  for (const through of [false, true]) {
    const geo = new three.BufferGeometry();
    geo.setAttribute('position', new three.BufferAttribute(edges, 3));
    const seg = new three.LineSegments(geo, new three.LineBasicMaterial({ color: DISPLAY_STATES.selection.color, depthTest: !through, transparent: through, opacity: through ? 0.35 : 1 }));
    seg.renderOrder = through ? 10 : 11;
    g.add(seg);
  }
  e.root.add(g);
  e.outline = g;
}

/**
 * Lumières : sans présentation, l'éclairage neutre de P3a2/P3b1 à l'identique (sans mappage tonal ni environnement) ;
 * avec présentation, l'ambiance choisie (environnement RoomEnvironment pré-filtré une fois, soleil orienté, points du
 * soir) en mappage tonal neutre. Ombres portées : palier 0 et ambiance de jour seulement.
 */
function applyLighting(e: Engine, scene: Scene, b: Geometry3D['bounds'], mood: LightMood | null, tier: QualityTier, RoomEnv: (new () => import('three').Scene & { dispose(): void }) | null): void {
  const three = e.three;
  for (const l of e.lights) {
    e.world.remove(l);
    (l as import('three').DirectionalLight).shadow?.dispose();
    (l as import('three').Light).dispose?.();
  }
  e.lights = [];
  const add = (o: import('three').Object3D) => { e.world.add(o); e.lights.push(o); };
  let shadows = false;
  if (!mood || !RoomEnv) {
    const L = NEUTRAL_LIGHTING;
    add(new three.HemisphereLight(L.hemisphere.sky, L.hemisphere.ground, L.hemisphere.intensity));
    const sun = new three.DirectionalLight(0xffffff, L.sun.intensity);
    sun.position.set(...L.sun.direction);
    add(sun);
    e.world.background = new three.Color(BACKGROUND_3D);
    e.world.environment = null;
    e.renderer.toneMapping = three.NoToneMapping;
    e.renderer.toneMappingExposure = 1;
  } else {
    const M = moodLighting(scene, mood);
    if (!e.env) {
      const pm = new three.PMREMGenerator(e.renderer);
      // La pièce source ne sert qu'au pré-filtrage : ses géométries et matériaux sont libérés
      // aussitôt (sinon une géométrie GPU orpheline persiste, relevée par l'endurance P3b2).
      const room = new RoomEnv();
      e.env = pm.fromScene(room, 0.04);
      room.dispose();
      pm.dispose();
    }
    e.world.background = new three.Color(M.background);
    e.world.environment = e.env.texture;
    e.world.environmentIntensity = M.environment;
    add(new three.HemisphereLight(M.hemisphere.sky, M.hemisphere.ground, M.hemisphere.intensity));
    const c = b ? { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: 0 } : { x: 0, y: 0, z: 0 };
    const diag = b ? Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 1000 : 8;
    if (M.sun) {
      const sun = new three.DirectionalLight(M.sun.color, M.sun.intensity);
      const t = toWorld(c);
      const d = M.sun.direction;
      sun.position.set(t[0] + d.x * diag, t[1] + d.z * diag, t[2] - d.y * diag);
      sun.target.position.set(...t);
      shadows = M.shadows && TEXTURE_LEVELS[tier].shadows;
      if (shadows) {
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        const h = diag / 2 + 0.5;
        Object.assign(sun.shadow.camera, { left: -h, right: h, top: h, bottom: -h, near: 0.1, far: diag * 2.5 });
        sun.shadow.camera.updateProjectionMatrix();
        sun.shadow.bias = -0.0004;
        sun.shadow.normalBias = 0.02;
      }
      add(sun);
      add(sun.target);
    }
    for (const pt of M.points) {
      const l = new three.PointLight(pt.color, pt.intensity, pt.distanceMm / 1000, 2);
      l.position.set(...toWorld(pt.position));
      add(l);
    }
    e.renderer.toneMapping = three.NeutralToneMapping;
    e.renderer.toneMappingExposure = M.exposure;
  }
  e.renderer.shadowMap.enabled = shadows;
  // PCFSoftShadowMap est retiré de three 0.187 (remplacé par PCF avec un avertissement) : PCF directement.
  e.renderer.shadowMap.type = three.PCFShadowMap;
  e.shadowGen++;
  if (e.shadows !== shadows) {
    e.shadows = shadows;
    for (const m of e.meshes) m.mesh.castShadow = m.mesh.receiveShadow = shadows;
    e.cache.touch();
  }
}

const texState = (t: TextureStats | null) => (!t || t.wanted === 0 ? 'none' : t.ready + t.errors < t.wanted ? 'loading' : t.errors ? 'partial' : 'ready');

function bodyOf(g: Geometry3D | null, id: string) {
  return g?.prisms.find((p) => p.id === `${id}#body`) ?? null;
}

/** Centre de l'emprise, élévation médiane et cap de chaque module (m, repère three) : contrat `data-meshes` inchangé. */
function moduleMarks(scene: Scene) {
  return scene.modules.map((m) => {
    const f = m.footprint;
    const cx = f.reduce((s, p) => s + p.x, 0) / f.length;
    const cy = f.reduce((s, p) => s + p.y, 0) / f.length;
    return { id: m.id, x: cx / 1000, y: (m.zMin + m.zMax) / 2000, z: -cy / 1000, ry: Math.atan2(f[1]!.y - f[0]!.y, f[1]!.x - f[0]!.x), cx, cy };
  });
}

const PRESETS: readonly { id: ViewPreset; label: string; short: string; Icon: typeof House }[] = [
  { id: 'dollhouse', label: 'Vue maison de poupée', short: 'Maison', Icon: House },
  { id: 'perspective', label: 'Vue en perspective', short: 'Perspective', Icon: Eye },
  { id: 'top', label: 'Vue de dessus', short: 'Dessus', Icon: Grid2x2 },
  { id: 'elevation', label: 'Élévation d’un mur', short: 'Élévation', Icon: PanelTop },
];

export function Studio3D({ scene, digest, flagged, selected, onSelect, onShowPlan, captureRef, poseRef, presentation }: {
  scene: Scene; digest: string; flagged: ReadonlyMap<string, 'FAIL' | 'UNKNOWN'>; selected: string | null;
  /** Présentation esthétique (`content.presentation`) ; absente = rendu neutre. Aucun effet sur la géométrie. */
  presentation?: Presentation;
  onSelect?: (id: string | null) => void;
  /** Écran étroit : la 3D remplace le plan ; ce bouton y ramène (la sélection et le point de vue sont conservés). */
  onShowPlan?: () => void;
  captureRef?: MutableRefObject<Capture3D | null>;
  poseRef?: MutableRefObject<SavedPose | null>;
}) {
  // Enveloppes canoniques : vérification, sélection, cadrage, joints et repli. Pièces : représentation seulement.
  const geo = useMemo(() => sceneGeometry3d(scene), [scene]);
  // Style : système de prise CHOISI (canonique, `layout.frontSystem`), puis surcharges de recette `?poignee3d=` (priorité).
  const [styleOverrides] = useState<Partial<PartStyle>>(() => (typeof window === 'undefined' ? {} : styleOverridesFromSearch(window.location.search)));
  const partStyle = useMemo(() => partStyleFor(scene.frontSystem, styleOverrides), [scene.frontSystem, styleOverrides]);
  const detail = useMemo(() => detailedGeometry(scene, partStyle), [scene, partStyle]);
  // `?pieces3d=0` (recette, mesures avant / après sur le même build) : rendu par enveloppes, celui de P3a2.
  const [pieces] = useState(() => typeof window === 'undefined' || new URLSearchParams(window.location.search).get('pieces3d') !== '0');
  const rendered = pieces ? detail.geometry : geo;
  const unknownFronts = useMemo(() => new Set(detail.parts.filter((p) => p.composition === 'unknown').map((p) => p.moduleId)), [detail]);
  const genericFronts = useMemo(() => new Set(detail.parts.filter((p) => p.composition === 'generic').map((p) => p.moduleId)), [detail]);
  const axes = useMemo(() => wallAxes(scene), [scene]);
  const occ = useMemo(() => occlusionInput(scene), [scene]);
  const conflicted = useMemo(() => new Set([...flagged].filter(([, v]) => v === 'FAIL').map(([k]) => k)), [flagged]);
  const looks = useMemo(() => lookTable(scene, presentation), [scene, presentation]);
  const batches = useMemo(() => meshBatches(rendered, { conflicted, openingWall: new Map(scene.openings.map((o) => [o.id, o.wallId])), ...(looks ? { lookOf: looks.lookOf } : {}) }), [rendered, conflicted, scene.openings, looks]);
  const mood: LightMood | null = presentation ? presentation.light : null;
  const conflictEdges = useMemo(() => moduleEdges(geo, conflicted), [conflicted, geo]);
  const jointEdges = useMemo(() => moduleEdges(geo), [geo]);
  const marks = useMemo(() => moduleMarks(scene), [scene]);

  const host = useRef<HTMLDivElement | null>(null);
  const eng = useRef<Engine | null>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [reason, setReason] = useState('');
  const [lost, setLost] = useState(false);
  const [gen, setGen] = useState(0);
  const [preset, setPreset] = useState<ViewPreset>(poseRef?.current?.preset ?? 'dollhouse');
  const [wallId, setWallId] = useState<string | null>(poseRef?.current?.wallId ?? null);
  const [tier, setTier] = useState<QualityTier>(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [axo, setAxo] = useState(0);
  const [texStats, setTexStats] = useState<TextureStats | null>(null);
  const roomEnv = useRef<(new () => import('three').Scene & { dispose(): void }) | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Initialisation unique : contexte, caméras, contrôles, boucle à la demande, perte de contexte, redimensionnement.
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    (async () => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      if (!gl) {
        setReason('WebGL indisponible dans ce navigateur : vue axonométrique indicative (non cotée) et description textuelle ci-dessous.');
        setMode('fallback');
        return;
      }
      const three = await import('three');
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
      const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
      roomEnv.current = RoomEnvironment;
      if (cancelled || !host.current) return;
      let renderer: import('three').WebGLRenderer;
      try {
        renderer = new three.WebGLRenderer({ canvas, context: gl as WebGL2RenderingContext, antialias: true });
      } catch (err) {
        setReason(`Initialisation WebGL refusée (${err instanceof Error ? err.message : 'erreur'}) : vue axonométrique et description textuelle ci-dessous.`);
        setMode('fallback');
        return;
      }
      const el = host.current;
      const forced = forcedTier(window.location.search);
      // Palier de départ : imposé par l'URL, sinon selon les capacités annoncées (H-49), lues localement.
      const nav = navigator as Navigator & { deviceMemory?: number };
      const start = forced ?? initialTier({
        maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0,
        hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
        deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
        coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
      });
      const monitor = new FrameMonitor(start);
      const size = { w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) };
      renderer.setPixelRatio(pixelRatioFor(monitor.tier, window.devicePixelRatio));
      renderer.setSize(size.w, size.h, false);
      canvas.setAttribute('aria-hidden', 'true');
      canvas.dataset['testid'] = 'studio3d-canvas';
      canvas.className = 'absolute inset-0 block h-full w-full';
      el.appendChild(canvas);
      const world = new three.Scene();
      world.background = new three.Color(BACKGROUND_3D);
      // Repère pièce (mm, z haut) → monde three (m, Y haut) : UNE transformation, aucun arrondi.
      const root = new three.Group();
      root.rotation.x = -Math.PI / 2;
      root.scale.setScalar(0.001);
      world.add(root);
      const persp = new three.PerspectiveCamera(FOV, size.w / size.h, 0.05, 100);
      const ortho = new three.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
      const controls = new OrbitControls(ortho, canvas);
      controls.enableDamping = !reducedMotion();
      controls.dampingFactor = 0.15;
      const e: Engine = {
        three, renderer, canvas, world, root, persp, ortho, cam: ortho, controls, meshes: [], extras: [], outline: null,
        view: { preset: 'dollhouse', wallId: null, halfHeight: 3 }, anim: null, size, monitor, lost: false, pristine: true,
        geo: null, axes: [], centre: { x: 0, y: 0 }, occ: null, requestRender: () => undefined,
        cache: null as unknown as MaterialCache, lights: [], env: null, shadows: false, shadowGen: 0, shadowKey: '', shadowUpdates: 0,
      };
      renderer.shadowMap.autoUpdate = false;
      const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      const newCache = () => new MaterialCache(three, () => { setTexStats(e.cache.stats()); e.requestRender(); }, monitor.tier, maxAniso);
      e.cache = newCache();
      let raf = 0;
      let last: number | null = null;
      let interacting = false;
      const frame = (t: number) => {
        raf = 0;
        if (e.lost) { last = null; return; }
        if (last !== null && forced === null) {
          if (e.cache.pending() > 0) e.monitor.settle();
          const before = e.monitor.tier;
          const now = e.monitor.push(t - last);
          if (now !== before) {
            renderer.setPixelRatio(pixelRatioFor(now, window.devicePixelRatio));
            renderer.setSize(e.size.w, e.size.h, false);
            setTier(now);
            e.monitor.settle();
          }
        }
        if (e.anim) {
          const a = e.anim;
          const k = Math.min(1, (t - a.t0) / a.dur);
          const s = k * (2 - k);
          e.cam.position.lerpVectors(a.p0, a.p1, s);
          controls.target.lerpVectors(a.q0, a.q1, s);
          if (isOrtho(e.cam)) { e.view.halfHeight = a.h0 + (a.h1 - a.h0) * s; setOrtho(e.cam, e.view.halfHeight, e.size.w / e.size.h); e.cam.updateProjectionMatrix(); }
          if (k >= 1) e.anim = null;
        }
        controls.update();
        const hid = renderFrame(e);
        setHidden((h) => (h.join() === hid.join() ? h : hid));
        // Image suivante : geste ou transition en cours, ou amortissement (déjà programmé par « change »).
        if (interacting || e.anim) e.requestRender();
        last = raf ? t : null;
      };
      e.requestRender = () => { if (!raf && !e.lost) raf = requestAnimationFrame(frame); };
      controls.addEventListener('change', () => e.requestRender());
      controls.addEventListener('start', () => { interacting = true; e.pristine = false; e.anim = null; e.requestRender(); });
      controls.addEventListener('end', () => { interacting = false; if (poseRef) poseRef.current = currentPose(e); e.requestRender(); });

      // Sélection au clic (sans glisser) : rayon → triangle → propriétaire. Murs masqués exclus.
      const ray = new three.Raycaster();
      let down: { x: number; y: number; t: number } | null = null;
      const onDown = (ev: PointerEvent) => { down = ev.button === 0 ? { x: ev.clientX, y: ev.clientY, t: performance.now() } : null; };
      const onUp = (ev: PointerEvent) => {
        const d = down;
        down = null;
        if (!d || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 6 || performance.now() - d.t > 700) return;
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(new three.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), e.cam);
        for (const h of ray.intersectObjects(e.meshes.filter((m) => m.mesh.visible).map((m) => m.mesh), false)) {
          const b = e.meshes.find((m) => m.mesh === h.object)?.batch;
          const o = b && h.faceIndex != null ? ownerAt(b, h.faceIndex) : null;
          if (!o) continue;
          onSelectRef.current?.(o.ownerKind === 'module' ? o.ownerId : null);
          return;
        }
        onSelectRef.current?.(null);
      };
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointerup', onUp);

      // Perte / restauration du contexte : three gère son état interne ; la vue reconstruit ses maillages.
      const onLost = (ev: Event) => { ev.preventDefault(); e.lost = true; if (raf) cancelAnimationFrame(raf); raf = 0; setLost(true); };
      // Restauration : cache et environnement purgés puis rechargés (textures renvoyées au nouveau contexte).
      const onRestored = () => {
        e.cache.dispose();
        e.cache = newCache();
        e.env?.dispose();
        e.env = null;
        e.lost = false;
        setLost(false);
        setGen((g) => g + 1);
      };
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);

      const ro = new ResizeObserver(() => {
        const w = Math.max(1, el.clientWidth);
        const h = Math.max(1, el.clientHeight);
        if (w === e.size.w && h === e.size.h) return;
        e.size = { w, h };
        renderer.setSize(w, h, false);
        e.persp.aspect = w / h;
        e.persp.updateProjectionMatrix();
        setOrtho(e.ortho, e.view.halfHeight, w / h);
        e.ortho.updateProjectionMatrix();
        if (e.pristine) {
          const v = poseFor(e, e.view.preset, e.view.wallId);
          if (v) applyPose(e, poseToSaved(v), v.near, v.far, false);
        }
        e.requestRender();
      });
      ro.observe(el);

      // Crochets de recette (`?verif3d=1`) : passe d'identifiants et projection écran, aucune donnée projet exposée.
      const verif = new URLSearchParams(window.location.search).get('verif3d') === '1';
      if (verif) (window as unknown as { __kosVerif3d: unknown }).__kosVerif3d = verifHooks(e);

      cleanup = () => {
        if (raf) cancelAnimationFrame(raf);
        ro.disconnect();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
        if (poseRef && e.geo) poseRef.current = currentPose(e);
        controls.dispose();
        for (const m of e.meshes) m.mesh.geometry.dispose();
        for (const x of e.extras) disposeObject(x);
        if (e.outline) disposeObject(e.outline);
        e.cache.dispose();
        e.env?.dispose();
        renderer.dispose();
        // Libère le contexte tout de suite (nombre de contextes limité par le navigateur).
        renderer.forceContextLoss();
        canvas.remove();
        if (verif) delete (window as unknown as { __kosVerif3d?: unknown }).__kosVerif3d;
      };
      eng.current = e;
      setTier(monitor.tier);
      setMode('webgl');
    })().catch((err: unknown) => {
      if (!cancelled) {
        setReason(`Vue 3D indisponible (${err instanceof Error ? err.message : 'erreur'}) : vue axonométrique et description textuelle ci-dessous.`);
        setMode('fallback');
      }
    });
    return () => {
      cancelled = true;
      cleanup?.();
      eng.current = null;
    };
    // Initialisation unique ; scène, sélection et point de vue passent par les effets suivants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lumières : ambiance de la présentation (ou neutre), palier (ombres), reconstruites après restauration du contexte.
  useEffect(() => {
    const e = eng.current;
    if (mode !== 'webgl' || !e || e.lost) return;
    applyLighting(e, scene, geo.bounds, mood, tier, roomEnv.current);
    e.requestRender();
  }, [mode, gen, mood, scene, tier, geo]);

  // Scène → maillages (et reconstruction après restauration du contexte). Premier passage : cadrage ou pose conservée.
  useEffect(() => {
    const e = eng.current;
    if (mode !== 'webgl' || !e || e.lost) return;
    const first = e.geo === null;
    e.geo = geo;
    e.axes = axes;
    e.occ = occ;
    e.centre = geo.bounds ? { x: (geo.bounds.min.x + geo.bounds.max.x) / 2, y: (geo.bounds.min.y + geo.bounds.max.y) / 2 } : { x: 0, y: 0 };
    e.cache.setTier(tier);
    syncMeshes(e, batches, conflictEdges, jointEdges, looks?.looks ?? null);
    e.shadowGen++;
    setTexStats(e.cache.stats());
    if (geo.bounds) {
      // Cible bornée à la pièce (demi-diagonale + 0,5 m), distances et zooms bornés.
      const b = geo.bounds;
      const diag = Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 1000;
      e.controls.cursor.set(...toWorld({ x: e.centre.x, y: e.centre.y, z: (b.min.z + b.max.z) / 2 }));
      e.controls.maxTargetRadius = diag / 2 + 0.5;
      e.controls.minDistance = 0.3;
      e.controls.maxDistance = Math.max(4, diag * 4);
      e.controls.minZoom = 0.25;
      e.controls.maxZoom = 12;
    }
    if (first) {
      const saved = poseRef?.current ?? null;
      const v = poseFor(e, saved?.preset ?? preset, saved?.wallId ?? wallId);
      if (saved) { applyPose(e, saved, v?.near ?? 0.05, Math.max(v?.far ?? 100, 100), false); e.pristine = false; }
      else if (v) applyPose(e, poseToSaved(v), v.near, v.far, false);
    }
    e.requestRender();
    if (captureRef) {
      captureRef.current = () => {
        if (e.lost) return null;
        renderFrame(e);
        const url = e.canvas.toDataURL('image/png');
        return url.startsWith('data:image/png') ? { png: dataUrlBytes(url), digest } : null;
      };
    }
    // `preset`/`wallId` : lus au premier passage seulement (ensuite pilotés par `goTo`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batches, conflictEdges, jointEdges, geo, axes, occ, mode, gen, captureRef, digest, tier, looks]);

  // Contour de sélection (forme, pas seulement couleur).
  useEffect(() => {
    const e = eng.current;
    if (mode !== 'webgl' || !e || e.lost) return;
    const b = selected ? bodyOf(geo, selected) : null;
    setOutline(e, b ? prismEdges(b) : null);
    e.requestRender();
  }, [selected, geo, mode, gen, batches]);

  // Sans WebGL (ou démonté, ou contexte perdu) : aucune capture possible, jamais d'image de remplacement.
  useEffect(() => {
    if (!captureRef) return;
    if (mode !== 'webgl' || lost) captureRef.current = null;
    return () => { captureRef.current = null; };
  }, [mode, lost, captureRef]);

  const goTo = (p: ViewPreset, wall: string | null = wallId) => {
    const e = eng.current;
    const w = p === 'elevation' ? (wall ?? axes[0]?.wallId ?? null) : wall;
    setPreset(p);
    setWallId(w);
    if (!e) return;
    const v = poseFor(e, p, w);
    if (!v) return;
    applyPose(e, poseToSaved(v), v.near, v.far, !reducedMotion());
    e.pristine = true;
    if (poseRef) poseRef.current = poseToSaved(v);
    e.requestRender();
  };

  /** Cadre le module sélectionné dans la direction de vue courante (même projection). */
  const frameSelection = () => {
    const e = eng.current;
    const b = selected ? bodyOf(geo, selected) : null;
    if (!e || !b) return;
    const xs = b.polygon.map((p) => p.x);
    const ys = b.polygon.map((p) => p.y);
    const corners = boxCorners({ x: Math.min(...xs) - 300, y: Math.min(...ys) - 300, z: b.z0 }, { x: Math.max(...xs) + 300, y: Math.max(...ys) + 300, z: b.z1 + 100 });
    const d = e.cam.position.clone().sub(e.controls.target);
    const dir: V3 = e.view.preset === 'top' ? PRESET_DIRECTIONS.top : [d.x, d.y, d.z];
    const ortho = isOrtho(e.cam);
    const v = frameCorners(corners, dir, ortho ? 'orthographic' : 'perspective', frameOpts(e), e.view.preset);
    applyPose(e, { ...poseToSaved(v), wallId: e.view.wallId }, ortho ? v.near : 0.05, ortho ? v.far : 100, !reducedMotion());
    e.pristine = false;
    if (poseRef) poseRef.current = { ...poseToSaved(v), wallId: e.view.wallId };
    e.requestRender();
  };

  /** Clavier sur la vue : flèches = tourner (ou déplacer en dessus/élévation), + / − = zoomer, Origine = recadrer. */
  const onKey = (ev: ReactKeyboardEvent) => {
    const e = eng.current;
    if (!e) return;
    const c = e.controls;
    const rot = c.enableRotate;
    const k = ev.key;
    if (k === 'Home') { ev.preventDefault(); goTo(preset); return; }
    if (k === 'ArrowLeft') { if (rot) c.rotateLeft(0.2); else c.pan(40, 0); }
    else if (k === 'ArrowRight') { if (rot) c.rotateLeft(-0.2); else c.pan(-40, 0); }
    else if (k === 'ArrowUp') { if (rot) c.rotateUp(0.12); else c.pan(0, 40); }
    else if (k === 'ArrowDown') { if (rot) c.rotateUp(-0.12); else c.pan(0, -40); }
    else if (k === '+' || k === '=') c.dollyIn(1.2);
    else if (k === '-' || k === '_') c.dollyOut(1.2);
    else return;
    ev.preventDefault();
    e.pristine = false;
    e.anim = null;
    c.update();
    if (poseRef) poseRef.current = currentPose(e);
    e.requestRender();
  };

  const axoView = useMemo(() => {
    if (mode !== 'fallback' && !lost) return null;
    const th = Math.PI / 4 + (axo % 4) * (Math.PI / 2);
    const c = geo.bounds ? { x: (geo.bounds.min.x + geo.bounds.max.x) / 2, y: (geo.bounds.min.y + geo.bounds.max.y) / 2 } : { x: 0, y: 0 };
    // Observateur de l'axonométrie (loin, côté y' négatif, élévation tan = 0,5 comme sa projection sy = −y'/2 − z) :
    // mêmes règles de murs masqués qu'en maison de poupée, occultation des murs rentrants comprise.
    const pos: V3 = [(c.x - Math.sin(th) * 50_000) / 1000, 25, -(c.y - Math.cos(th) * 50_000) / 1000];
    return axonometricView(geo, axo, hiddenWalls(axes, { position: pos, target: [c.x / 1000, 0, -c.y / 1000], preset: 'dollhouse' }, c, occ));
  }, [mode, lost, geo, axes, occ, axo]);

  const meshesAttr = JSON.stringify(marks.map(({ id, x, y, z, ry }) => ({ id, x, y, z, ry })));
  const elevWall = preset === 'elevation' ? (wallId ?? axes[0]?.wallId ?? null) : null;
  return (
    <section className="panel flex h-full min-h-0 flex-col gap-2" aria-labelledby="v3d-h" data-testid="studio3d" data-render={mode} data-scene-digest={digest}
      data-meshes={meshesAttr} data-preset={preset} data-tier={tier} data-context={lost ? 'lost' : 'ok'} data-hidden-walls={hidden.join(',')}
      data-parts={pieces ? detail.parts.reduce((s, p) => s + p.parts.length, 0) : 0} data-parts-unknown={unknownFronts.size} data-parts-generic={genericFronts.size}
      data-part-style={`${partStyle.handle}|${partStyle.gorge ? 'gorge' : '-'}|${partStyle.splashback ? 'credence' : '-'}`}
      data-light={mood ?? 'neutral'} data-looks={looks ? looks.looks.size : 0} data-textures={texStats ? `${texStats.ready}/${texStats.wanted}` : '0/0'}
      data-textures-ready={texState(texStats)} data-gpu-textures={texStats?.textures ?? 0}>
      <div className="flex flex-wrap items-center gap-2">
        {onShowPlan && (
          <button type="button" onClick={onShowPlan} data-testid="view3d-plan"
            className="ko-target inline-flex items-center gap-1 rounded-lg border border-ko-sand bg-ko-surface px-2 text-sm text-ko-ink hover:bg-ko-sand-soft lg:hidden">
            <ArrowLeft size={18} aria-hidden="true" />Plan 2D
          </button>
        )}
        <h2 id="v3d-h" className="mr-auto text-sm font-semibold max-sm:sr-only">Vue 3D <span className="font-normal text-ko-muted">(même scène que le plan)</span></h2>
        {mode === 'webgl' && (
          <div role="group" aria-label="Point de vue 3D" className="flex flex-wrap items-center gap-1" data-testid="view3d-presets">
            {PRESETS.map(({ id, label, short, Icon }) => (
              <button key={id} type="button" aria-pressed={preset === id} title={label} onClick={() => goTo(id)} data-testid={`view3d-${id}`}
                className={`ko-target inline-flex items-center justify-center gap-1 rounded-lg border px-2 text-sm ${preset === id ? 'border-ko-ink bg-ko-ink text-ko-surface' : 'border-ko-sand bg-ko-surface text-ko-ink hover:bg-ko-sand-soft'}`}>
                <Icon size={18} aria-hidden="true" /><span className="max-md:sr-only">{short}</span>
              </button>
            ))}
            {elevWall !== null && (
              <label className="inline-flex items-center gap-1 text-sm">
                <span className="sr-only">Mur en élévation</span>
                <select className="ko-target rounded-lg border border-ko-sand bg-ko-surface px-2" value={elevWall} onChange={(ev) => goTo('elevation', ev.target.value)} data-testid="view3d-wall">
                  {axes.map((a, i) => <option key={a.wallId} value={a.wallId}>Mur {i + 1}</option>)}
                </select>
              </label>
            )}
            <IconButton label="Cadrer la sélection" onClick={frameSelection} disabled={!selected} testId="view3d-frame" className="border border-ko-sand"><Focus size={18} aria-hidden="true" /></IconButton>
          </div>
        )}
      </div>
      <p className="text-[11px] text-ko-muted"><span className="max-sm:hidden">{presentation
          ? 'Meubles génériques, aspects et lumière indicatifs : intentions esthétiques, ni matière réelle ni validation ; socle, joints et épaisseurs sont des conventions d’affichage.'
          : 'Meubles génériques (socle, façades, poignées, plan), couleurs neutres : représentation indicative, ni matière ni validation ; socle, joints et épaisseurs sont des conventions d’affichage.'} Glisser : tourner ; molette ou pincement : zoomer ; clic : sélectionner ; clavier : flèches, + et −.</span>
        <span className="sm:hidden">Meubles génériques indicatifs, sans validation. Glisser : tourner ; pincer : zoomer ; toucher : sélectionner.</span>
        {scene.unplaced.length > 0 && <> {scene.unplaced.length} élément(s) non représenté(s) faute de position ou de dimension connue (jamais supposées).</>}
        {unknownFronts.size > 0 && <> {unknownFronts.size} meuble(s) à composition de façade non renseignée : façade d’un seul tenant, à préciser avec votre concepteur.</>}
        {genericFronts.size > 0 && <> {genericFronts.size} meuble(s) à composition générique choisie : proportions génériques, à valider par votre concepteur dans son catalogue.</>}
        {geo.markers.length > 0 && <> {geo.markers.length} ouverture(s) sans hauteur ou allège connue : repère « à vérifier », aucun trou supposé.</>}
        {mode === 'webgl' && tier > 0 && <> Qualité d’affichage réduite automatiquement ({TIERS[tier].label}) pour rester fluide.</>}</p>
      {mode === 'loading' && <p className="text-xs" aria-busy="true">Chargement de la vue 3D…</p>}
      {lost && <p role="status" className="rounded-lg border border-ko-sand bg-ko-warning-soft px-3 py-2 text-sm text-ko-warning" data-testid="studio3d-lost">Vue 3D interrompue — votre projet est intact. Elle reprend automatiquement ; le plan 2D reste utilisable.</p>}
      {mode === 'fallback' && <p role="status" className="text-xs text-ko-warning" data-testid="studio3d-fallback">{reason}</p>}
      <div className={`relative min-h-[200px] w-full sm:min-h-[220px] ${mode === 'fallback' ? 'hidden' : 'flex-1'}`}>
        {/* Contexte perdu : canevas masqué (Chromium y dessine une image cassée), axonométrie SVG de la même géométrie à la place. */}
        <div ref={host} tabIndex={mode === 'webgl' ? 0 : -1} onKeyDown={onKey} role={mode === 'webgl' ? 'group' : undefined}
          aria-label={mode === 'webgl' ? 'Vue 3D : flèches pour tourner, plus et moins pour zoomer, Origine pour recadrer' : undefined}
          className={`absolute inset-0 overflow-hidden rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-ko-focus ${lost ? 'invisible' : ''}`} />
        {lost && axoView && (
          <div className="absolute inset-0 overflow-auto rounded-lg">
            <AxoFallback view={axoView} angle={axo} onRotate={(d) => setAxo((a) => (a + d + 4) % 4)}
              caption="Vue indicative pendant l’interruption, même géométrie que la 3D ; la 3D reprend automatiquement." fill />
          </div>
        )}
      </div>
      {mode === 'fallback' && axoView && <AxoFallback view={axoView} angle={axo} onRotate={(d) => setAxo((a) => (a + d + 4) % 4)}
        caption="Vue indicative sans WebGL, même géométrie que la 3D ; murs face à l’observateur masqués." />}
      <details className="text-xs" open={mode === 'fallback'}>
        <summary className="min-h-[44px] cursor-pointer py-2.5 leading-6">Description textuelle de la vue 3D ({scene.modules.length} module(s))</summary>
        <ul className="mt-1 space-y-0.5" data-testid="studio3d-list">
          {scene.modules.map((m, i) => (
            <li key={m.id} data-selected={m.id === selected ? 'true' : undefined}>
              {m.id === selected ? <strong>{m.id} (sélectionné)</strong> : m.id} : {Math.round(m.widthMm)} × {Math.round(m.depthMm)} × {Math.round(m.zMax - m.zMin)} mm, centre ({Math.round(marks[i]!.cx)} ; {Math.round(marks[i]!.cy)}) mm, haut à {Math.round(m.zMax)} mm
              {flagged.get(m.id) === 'FAIL' ? ' — en conflit' : ''}{unknownFronts.has(m.id) ? ' — composition de façade non renseignée' : ''}{genericFronts.has(m.id) ? ' — composition générique (à valider)' : ''}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** Repli sans WebGL : faces triées (peintre), ombrage par orientation, rotation par quart de tour. */
function AxoFallback({ view, angle, onRotate, caption, fill = false }: { view: ReturnType<typeof axonometricView>; angle: number; onRotate: (d: number) => void; caption: string; fill?: boolean }) {
  const [x, y, w, h] = view.viewBox;
  const shade = (color: number, s: number) => {
    const k = 1 - s * 0.35;
    return `rgb(${Math.round(((color >> 16) & 255) * k)},${Math.round(((color >> 8) & 255) * k)},${Math.round((color & 255) * k)})`;
  };
  const stroke = `#${materialFor(NEUTRAL_APPEARANCE, 'appliance').color.toString(16).padStart(6, '0')}`;
  return (
    <figure className={`m-0 ${fill ? 'flex h-full flex-col gap-1' : 'space-y-1'}`} data-testid="studio3d-axo" data-angle={angle}>
      <svg viewBox={`${x} ${y} ${w} ${h}`} role="img" aria-label={`Vue axonométrique indicative, non cotée, orientation ${angle + 1} sur 4 : les cotes du plan font foi`}
        className={`${fill ? 'min-h-0 w-full flex-1' : 'h-auto max-h-[60vh] w-full'} rounded-lg`} style={{ background: `#${BACKGROUND_3D.toString(16).padStart(6, '0')}` }}>
        {view.faces.map((f) => (
          <polygon key={f.key} points={f.points.map((p) => `${p.x},${p.y}`).join(' ')} data-owner={f.ownerId}
            fill={shade(materialFor(NEUTRAL_APPEARANCE, f.slot).color, f.shade)} stroke={stroke} strokeOpacity={0.45} strokeWidth={Math.max(w, h) / 900} strokeLinejoin="round" />
        ))}
      </svg>
      <figcaption className="flex items-center gap-1 text-xs text-ko-muted">
        <IconButton label="Tourner la vue vers la gauche" onClick={() => onRotate(-1)} testId="axo-left" className="border border-ko-sand"><RotateCcw size={18} aria-hidden="true" /></IconButton>
        <IconButton label="Tourner la vue vers la droite" onClick={() => onRotate(1)} testId="axo-right" className="border border-ko-sand"><RotateCw size={18} aria-hidden="true" /></IconButton>
        <span>{caption}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Crochets de recette (`?verif3d=1` uniquement) :
 * - `mask(id, région, mm/px)` : rendu orthographique de dessus du SEUL volume du module, depuis les tampons affichés
 *   (même transformation de groupe), relu en pixels → masque binaire (base64, 1 octet par pixel, ligne 0 = bas) ;
 * - `project(id)` : position écran (px client) du centre du dessus du module, pour un clic de recette ;
 * - `state()` : préréglage, palier, murs masqués, appels de dessin du dernier rendu.
 */
function verifHooks(e: Engine) {
  const three = e.three;
  return {
    mask(ownerId: string, region: { minX: number; minY: number; maxX: number; maxY: number }, mmPerPx: number) {
      const w = Math.round((region.maxX - region.minX) / mmPerPx);
      const h = Math.round((region.maxY - region.minY) / mmPerPx);
      const rt = new three.WebGLRenderTarget(w, h);
      const ts = new three.Scene();
      ts.background = new three.Color(0x000000);
      const g = new three.Group();
      g.rotation.copy(e.root.rotation);
      g.scale.copy(e.root.scale);
      ts.add(g);
      // Passe d'identifiants : blanc pur, hors mappage tonal (ambiances P3b2b).
      const white = new three.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const tmp: import('three').BufferGeometry[] = [];
      for (const { mesh, batch } of e.meshes) {
        // Masque de vérification : toutes les pièces du module sauf les poignées (saillie de style, D-R11-50).
        if (batch.slot === 'handles') continue;
        for (const r of batch.owners) {
          if (r.ownerId !== ownerId) continue;
          const bg = new three.BufferGeometry();
          bg.setAttribute('position', mesh.geometry.getAttribute('position'));
          bg.setDrawRange(r.firstTriangle * 3, r.triangleCount * 3);
          tmp.push(bg);
          g.add(new three.Mesh(bg, white));
        }
      }
      const W = (w * mmPerPx) / 1000;
      const H = (h * mmPerPx) / 1000;
      const cx = (region.minX + (w * mmPerPx) / 2) / 1000;
      const cy = (region.minY + (h * mmPerPx) / 2) / 1000;
      const cam = new three.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, 100);
      cam.up.set(0, 0, -1);
      cam.position.set(cx, 50, -cy);
      cam.lookAt(cx, 0, -cy);
      cam.updateMatrixWorld();
      const buf = new Uint8Array(w * h * 4);
      e.renderer.setRenderTarget(rt);
      e.renderer.render(ts, cam);
      e.renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      e.renderer.setRenderTarget(null);
      rt.dispose();
      white.dispose();
      tmp.forEach((x) => x.dispose());
      const bits = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) bits[i] = buf[i * 4]! > 127 ? 1 : 0;
      let s = '';
      for (let i = 0; i < bits.length; i += 0x8000) s += String.fromCharCode(...bits.subarray(i, i + 0x8000));
      e.requestRender();
      return { w, h, bits: btoa(s), triangles: tmp.reduce((n, x) => n + x.drawRange.count / 3, 0) };
    },
    project(ownerId: string) {
      const b = bodyOf(e.geo, ownerId);
      if (!b) return null;
      const cx = b.polygon.reduce((s, p) => s + p.x, 0) / b.polygon.length;
      const cy = b.polygon.reduce((s, p) => s + p.y, 0) / b.polygon.length;
      const top: Vec3 = { x: cx, y: cy, z: b.z1 };
      const v = new three.Vector3(...toWorld(top)).project(e.cam);
      const r = e.canvas.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    },
    state() {
      const p = e.cam.position;
      return {
        preset: e.view.preset, wallId: e.view.wallId, projection: isOrtho(e.cam) ? 'orthographic' : 'perspective', position: [p.x, p.y, p.z],
        tier: e.monitor.tier, lost: e.lost, calls: e.renderer.info.render.calls, triangles: e.renderer.info.render.triangles,
        textures: e.renderer.info.memory.textures, geometries: e.renderer.info.memory.geometries, cache: e.cache.stats(),
        toneMapping: e.renderer.toneMapping, shadows: e.renderer.shadowMap.enabled, shadowUpdates: e.shadowUpdates, frame: e.renderer.info.render.frame,
        meshes: e.meshes.length, outline: e.outline !== null, hidden: updateHidden(e), sceneGeometries: sceneGeometries(e.world),
      };
    },
  };
}
