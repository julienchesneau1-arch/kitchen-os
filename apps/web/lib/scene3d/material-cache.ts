/**
 * Cache des matières de la vue 3D (P3b2b, PRD-G5-12) : une matière par (emplacement, aspect, finition, veinage, palier),
 * UNE texture par fichier partagée par toutes les matières qui l'utilisent (un seul envoi au GPU ; le veinage et
 * l'échelle sont portés par les UV, jamais par une copie de texture). Synchronisation par marquage : ce qui n'est plus
 * utilisé est libéré (matières, puis textures orphelines) → aucune fuite après des centaines de bascules.
 *
 * Chargement progressif : la première image est en couleurs moyennes (temps d'affichage préservé) ; puis les textures
 * des seuls aspects affichés, aperçu 512 avant 1024 au palier 0, deux téléchargements à la fois, annulés au démontage.
 * Fichiers statiques de même origine (`/materials/…`), chargés par `ImageBitmapLoader` de three : aucun appel réseau
 * écrit dans le code de l'application, aucun serveur GPU, aucune IA.
 */
import type { ResolvedAppearance, TextureMap } from '@kitchenos/materials';
import { roughnessFactor, TEXTURE_SETS } from '@kitchenos/materials';
import type { MaterialSpec } from './appearance';
import type { QualityTier } from './quality';
import { TEXTURE_LEVELS } from './quality';

type Three = typeof import('three');
type Mat = import('three').MeshStandardMaterial;
type Tex = import('three').Texture;

export interface MaterialRequest {
  readonly slot: string;
  readonly doubleSided: boolean;
  /** Décalage de profondeur (polygon offset) de l'emplacement. */
  readonly offset: number;
  /** Matière neutre (ou de conflit) quand `look` est nul. */
  readonly neutral: MaterialSpec & { readonly fill?: number };
  readonly look: ResolvedAppearance | null;
}

export interface TextureStats {
  /** Fichiers voulus pour l'affichage final, et ceux prêts. */
  readonly wanted: number;
  readonly ready: number;
  readonly errors: number;
  readonly textures: number;
  readonly materials: number;
  /** Mémoire GPU estimée des textures prêtes (RGBA8 + mipmaps). */
  readonly gpuBytes: number;
}

interface TexEntry {
  url: string;
  map: TextureMap;
  tex: Tex | null;
  state: 'queued' | 'loading' | 'ready' | 'error';
  bytes: number;
}

interface MatEntry {
  mat: Mat;
  look: ResolvedAppearance | null;
  /** Carte → fichier final voulu et aperçu éventuel. */
  slots: Partial<Record<TextureMap, { final: string; preview: string | null }>>;
  used: boolean;
}

const CONCURRENCY = 2;

export class MaterialCache {
  private mats = new Map<string, MatEntry>();
  private texs = new Map<string, TexEntry>();
  private queue: string[] = [];
  private active = 0;
  private loader: import('three').ImageBitmapLoader;
  private disposed = false;

  constructor(private readonly three: Three, private readonly onChange: () => void, private tier: QualityTier, private readonly anisotropy: number) {
    this.loader = new three.ImageBitmapLoader();
    this.loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
  }

  /** Palier courant (change les fichiers voulus) ; les matières sont reconstruites à la prochaine synchronisation. */
  setTier(t: QualityTier): void {
    if (t === this.tier) return;
    this.tier = t;
    for (const [k, m] of this.mats) { this.releaseMat(m); this.mats.delete(k); }
    this.sweepTextures();
  }

  /** Début d'une synchronisation : tout est marqué inutilisé. */
  begin(): void {
    for (const m of this.mats.values()) m.used = false;
  }

  /** Matière pour un lot (créée ou réutilisée). */
  acquire(r: MaterialRequest): Mat {
    const key = `${r.slot}|${r.doubleSided ? 2 : 1}|${r.offset}|${r.look ? r.look.key : `neutral:${r.neutral.id}:${r.neutral.fill ?? ''}`}|t${this.tier}`;
    let e = this.mats.get(key);
    if (!e) { e = this.create(r); this.mats.set(key, e); }
    e.used = true;
    return e.mat;
  }

  /** Fin de synchronisation : libère les matières non utilisées puis les textures orphelines ; lance les chargements. */
  end(): void {
    for (const [k, m] of this.mats) if (!m.used) { this.releaseMat(m); this.mats.delete(k); }
    this.sweepTextures();
    this.pump();
  }

  /** Recompile toutes les matières (ombres activées ou non). */
  touch(): void {
    for (const m of this.mats.values()) m.mat.needsUpdate = true;
  }

  stats(): TextureStats {
    const wanted = new Set<string>();
    for (const m of this.mats.values()) for (const s of Object.values(m.slots)) if (s) wanted.add(s.final);
    let ready = 0, errors = 0, gpu = 0;
    for (const u of wanted) { const t = this.texs.get(u); if (t?.state === 'ready') ready++; else if (t?.state === 'error') errors++; }
    for (const t of this.texs.values()) if (t.state === 'ready') gpu += t.bytes;
    return { wanted: wanted.size, ready, errors, textures: [...this.texs.values()].filter((t) => t.state === 'ready').length, materials: this.mats.size, gpuBytes: gpu };
  }

  /** Textures en attente ou en cours de chargement (la mesure de fluidité marque une pause pendant ce temps). O(textures). */
  pending(): number {
    let n = 0;
    for (const t of this.texs.values()) if (t.state === 'queued' || t.state === 'loading') n++;
    return n;
  }

  /** Purge complète (perte de contexte, démontage) : chargements annulés, ressources GPU libérées. */
  dispose(): void {
    this.loader.abort();
    for (const m of this.mats.values()) m.mat.dispose();
    this.mats.clear();
    for (const t of this.texs.values()) this.dropTexture(t);
    this.texs.clear();
    this.queue = [];
    this.active = 0;
    this.disposed = true;
  }

  private create(r: MaterialRequest): MatEntry {
    const three = this.three;
    const side = r.doubleSided ? three.DoubleSide : three.FrontSide;
    const po = { polygonOffset: r.offset > 0, polygonOffsetFactor: r.offset, polygonOffsetUnits: r.offset };
    if (!r.look) {
      const n = r.neutral;
      const mat = new three.MeshStandardMaterial({ color: n.fill ?? n.color, roughness: n.roughness, metalness: n.metalness, transparent: n.opacity < 1, opacity: n.opacity, side, ...po });
      return { mat, look: null, slots: {}, used: true };
    }
    const a = r.look.aspect;
    const level = TEXTURE_LEVELS[this.tier];
    const mat = new three.MeshStandardMaterial({ color: a.color, roughness: roughnessFactor(a, r.look.finish, false), metalness: a.metalness, side, ...po });
    mat.name = r.look.key;
    const slots: MatEntry['slots'] = {};
    const set = a.texture ? TEXTURE_SETS[a.texture.set] : undefined;
    if (a.texture && set && level.size) {
      for (const map of a.texture.maps) {
        if (map === 'nor_gl' && !level.normals) continue;
        const final = set[map]?.[level.size]?.url ?? null;
        if (!final) continue;
        // Aperçu 512 de la diffuse au palier 0 : la texture apparaît vite, la 1024 la remplace ensuite.
        const preview = map === 'diff' && level.size === 1024 ? (set.diff?.[512]?.url ?? null) : null;
        slots[map] = { final, preview };
        this.want(final, map, false);
        if (preview) this.want(preview, map, true);
      }
    }
    const e: MatEntry = { mat, look: r.look, slots, used: true };
    this.apply(e);
    return e;
  }

  private want(url: string, map: TextureMap, priority: boolean): void {
    if (this.texs.has(url)) return;
    this.texs.set(url, { url, map, tex: null, state: 'queued', bytes: 0 });
    if (priority) this.queue.unshift(url);
    else this.queue.push(url);
  }

  /** Branche sur la matière les textures prêtes (finale, sinon aperçu) ; couleur et rugosité ajustées en conséquence. */
  private apply(e: MatEntry): void {
    const look = e.look;
    if (!look) return;
    const pick = (m: TextureMap): Tex | null => {
      const s = e.slots[m];
      if (!s) return null;
      const f = this.texs.get(s.final);
      if (f?.state === 'ready') return f.tex;
      const p = s.preview ? this.texs.get(s.preview) : undefined;
      return p?.state === 'ready' ? p.tex : null;
    };
    const map = pick('diff'), nor = pick('nor_gl'), rough = pick('rough');
    const mat = e.mat;
    const changed = (mat.map !== map) || (mat.normalMap !== nor) || (mat.roughnessMap !== rough);
    if (!changed) return;
    const hadMaps = [mat.map, mat.normalMap, mat.roughnessMap].map(Boolean).join();
    mat.map = map;
    mat.normalMap = nor;
    mat.roughnessMap = rough;
    mat.color.set(map ? look.aspect.tint : look.aspect.color);
    mat.roughness = roughnessFactor(look.aspect, look.finish, rough !== null);
    if (hadMaps !== [map, nor, rough].map(Boolean).join()) mat.needsUpdate = true;
  }

  private pump(): void {
    while (!this.disposed && this.active < CONCURRENCY && this.queue.length) {
      const url = this.queue.shift()!;
      const t = this.texs.get(url);
      if (!t || t.state !== 'queued') continue;
      t.state = 'loading';
      this.active++;
      this.loader.load(url, (bmp) => this.loaded(t, bmp), undefined, () => this.failed(t));
    }
  }

  private loaded(t: TexEntry, bmp: ImageBitmap): void {
    if (this.disposed || this.texs.get(t.url) !== t) { bmp.close?.(); return; }
    this.active--;
    const three = this.three;
    const tex = new three.Texture(bmp);
    tex.colorSpace = t.map === 'diff' ? three.SRGBColorSpace : three.NoColorSpace;
    tex.wrapS = tex.wrapT = three.RepeatWrapping;
    tex.flipY = false;
    tex.anisotropy = this.anisotropy;
    tex.needsUpdate = true;
    t.tex = tex;
    t.state = 'ready';
    t.bytes = Math.round(bmp.width * bmp.height * 4 * 4 / 3);
    for (const m of this.mats.values()) this.apply(m);
    this.sweepTextures();
    this.onChange();
    this.pump();
  }

  private failed(t: TexEntry): void {
    if (this.disposed || this.texs.get(t.url) !== t) return;
    this.active--;
    // Échec : la couleur moyenne de l'aspect reste affichée (jamais une image de remplacement), compté dans les statistiques.
    t.state = 'error';
    this.onChange();
    this.pump();
  }

  private releaseMat(m: MatEntry): void {
    m.mat.dispose();
  }

  /** Textures plus référencées par aucune matière (aperçu remplacé par sa finale comprise) : libérées. */
  private sweepTextures(): void {
    const keep = new Set<string>();
    for (const m of this.mats.values()) {
      for (const s of Object.values(m.slots)) {
        if (!s) continue;
        keep.add(s.final);
        if (s.preview && this.texs.get(s.final)?.state !== 'ready') keep.add(s.preview);
      }
    }
    for (const [u, t] of this.texs) {
      if (keep.has(u) || t.state === 'loading') continue;
      this.dropTexture(t);
      this.texs.delete(u);
    }
    this.queue = this.queue.filter((u) => this.texs.has(u));
  }

  private dropTexture(t: TexEntry): void {
    if (t.tex) {
      const img = t.tex.image as ImageBitmap | undefined;
      t.tex.dispose();
      img?.close?.();
    }
    t.tex = null;
  }
}
