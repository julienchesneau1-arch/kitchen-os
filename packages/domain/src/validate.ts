/**
 * Validation structurelle du contenu projet (frontière d'entrée : import JSON, stockage local,
 * future API). Une erreur ici = 422. Les contradictions géométriques (fermeture, ouverture
 * hors mur…) ne sont PAS des erreurs de schéma : elles relèvent du moteur de règles.
 */
import { COMPOSITION_IDS, GRAIN_DIRECTIONS, HANDLE_SYSTEMS, LIGHT_MOODS, MAX_SCHEMES, PRESENTATION_GROUPS, PRESENTATION_SURFACES, ROOM_SURFACES, SCHEMA_VERSION, SURFACE_FINISHES } from './model';
import type { ProjectContent } from './model';

export interface Issue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly Issue[] };

/** Bornes de sanité de saisie (pas des règles métier) : rejettent des valeurs physiquement absurdes. */
export const LIMITS = {
  maxWalls: 64,
  minWalls: 3,
  maxLengthMm: 100_000,
  maxHeightMm: 10_000,
  maxNameLength: 200,
  maxEntities: 200,
  maxTextLength: 1_000,
  maxUrlLength: 2_048,
  maxPeoplePerHousehold: 20,
  /** Borne de sanité du modèle ; les quotas réels sont appliqués par le serveur (SERVER_QUOTAS). */
  maxFileBytes: 50 * 1024 * 1024,
} as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const SOURCE_TYPES = ['user_input', 'preset_assumption', 'fixture_synthetic', 'file_reference', 'catalog_generic', 'assistant_proposal'];
const ENTERED_BY = ['client', 'concepteur', 'system', 'fixture'];
const VERIF = ['declared', 'verified_by_professional', 'contested'];
const UNKNOWN_REASONS = ['not_measured', 'client_does_not_know', 'not_yet_asked', 'contested'];
const OPENING_TYPES = ['door', 'window', 'french_window', 'passage'];
const SWING_SIDES = ['into_room', 'out_of_room', 'sliding', 'none'];
const HINGES = ['wall_start', 'wall_end', 'na'];
const OBSTACLE_KINDS = ['radiator', 'column', 'boiler', 'duct', 'meter', 'existing_sink', 'other'];
const MOBILITY = ['fixed', 'movable', 'unknown'];
const UTILITY_KINDS = ['water_supply', 'drain', 'electric', 'gas', 'ventilation'];
const TAX = ['TTC', 'HT'];
const SCOPE = ['furniture', 'appliances', 'sink_tap', 'worktop', 'installation', 'delivery', 'other_works'];
const PROJECT_KINDS = ['new_build', 'renovation'];
const HORIZONS = ['lt_3_months', '3_6_months', '6_12_months', 'gt_12_months'];
const USAGES = ['daily_cooking', 'quick_meals', 'batch_cooking', 'baking', 'hosting', 'kids_participate', 'work_at_table'];
const STORAGE = ['more_than_now', 'same_as_now', 'less_than_now'];
const BACK_KITCHEN = ['wanted', 'not_wanted', 'existing_kept'];
const PRIORITIES = ['must_have', 'nice_to_have', 'optional', 'unknown'];
const PREF_TYPES = ['wish', 'appliance', 'constraint', 'style'];
const APPLIANCE_ACTIONS = ['keep', 'replace', 'add'];
const FILE_KINDS = ['photo', 'plan_pdf', 'sketch', 'other_document'];
const MODULE_FAMILIES = ['base', 'wall', 'tall', 'island', 'filler'];
const FRONT_KINDS = ['door', 'drawers', 'appliance_door', 'open', 'none'];
const TAG_RE = /^[a-z][a-z_]{0,31}$/;
/** Champs commerciaux interdits dans un module (D01 : aucun prix ; PRD AI-02 : aucun SKU inventé). */
const FORBIDDEN_MODULE_KEYS = ['price', 'priceCents', 'sku', 'ean', 'manufacturerRef', 'discount', 'partnerId', 'saleStatus'];
export const ALLOWED_MIMES: readonly string[] = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const SHA256_RE = /^[0-9a-f]{64}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

class V {
  readonly issues: Issue[] = [];
  readonly ids = new Set<string>();
  err(path: string, code: string, message: string): void {
    this.issues.push({ path, code, message });
  }
  str(o: Obj, k: string, path: string, max: number = LIMITS.maxNameLength): void {
    const v = o[k];
    if (typeof v !== 'string') this.err(`${path}.${k}`, 'type', 'chaîne attendue');
    else if (v.length > max) this.err(`${path}.${k}`, 'too_long', `> ${max} caractères`);
  }
  oneOf(o: Obj, k: string, allowed: readonly string[], path: string): void {
    if (typeof o[k] !== 'string' || !allowed.includes(o[k] as string)) {
      this.err(`${path}.${k}`, 'enum', `valeur attendue parmi ${allowed.join('|')}`);
    }
  }
  id(o: Obj, path: string): string | null {
    const v = o['id'];
    if (typeof v !== 'string' || v.length === 0 || v.length > 64 || !/^[A-Za-z0-9_-]+$/.test(v)) {
      this.err(`${path}.id`, 'id', 'identifiant [A-Za-z0-9_-]{1,64} attendu');
      return null;
    }
    if (this.ids.has(v)) this.err(`${path}.id`, 'duplicate_id', `identifiant « ${v} » dupliqué`);
    this.ids.add(v);
    return v;
  }
  provenance(v: unknown, path: string): void {
    if (!isObj(v)) return this.err(path, 'type', 'provenance attendue');
    this.oneOf(v, 'sourceType', SOURCE_TYPES, path);
    this.oneOf(v, 'enteredBy', ENTERED_BY, path);
    this.oneOf(v, 'verificationStatus', VERIF, path);
    if (!(v['sourceRef'] === null || typeof v['sourceRef'] === 'string')) {
      this.err(`${path}.sourceRef`, 'type', 'chaîne ou null attendu');
    }
    if (typeof v['enteredAt'] !== 'string' || !ISO_RE.test(v['enteredAt'] as string)) {
      this.err(`${path}.enteredAt`, 'datetime', 'date ISO-8601 UTC attendue');
    }
  }
  /** Mesure générique : `check` valide la valeur connue. */
  measured(v: unknown, path: string, check: (value: unknown, p: string) => void): void {
    if (!isObj(v)) return this.err(path, 'type', 'mesure {kind,…} attendue');
    this.provenance(v['provenance'], `${path}.provenance`);
    if (v['kind'] === 'known') {
      if (!('value' in v)) return this.err(`${path}.value`, 'missing', 'valeur absente');
      check(v['value'], `${path}.value`);
    } else if (v['kind'] === 'unknown') {
      if ('value' in v) this.err(`${path}.value`, 'unknown_with_value', 'une inconnue ne porte pas de valeur');
      this.oneOf(v, 'unknownReason', UNKNOWN_REASONS, path);
    } else {
      this.err(`${path}.kind`, 'enum', 'known|unknown attendu');
    }
  }
  text(v: unknown, path: string, min: number, max: number): void {
    if (typeof v !== 'string') this.err(path, 'type', 'chaîne attendue');
    else if (v.trim().length < min) this.err(path, 'empty', 'texte vide');
    else if (v.length > max) this.err(path, 'too_long', `> ${max} caractères`);
  }
  bool(o: Obj, k: string, path: string): void {
    if (typeof o[k] !== 'boolean') this.err(`${path}.${k}`, 'type', 'booléen attendu');
  }
  enumValue(allowed: readonly string[]) {
    return (value: unknown, p: string): void => {
      if (typeof value !== 'string' || !allowed.includes(value)) this.err(p, 'enum', `valeur attendue parmi ${allowed.join('|')}`);
    };
  }
  intMm(min: number, max: number) {
    return (value: unknown, p: string): void => {
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) this.err(p, 'integer_mm', 'entier (mm) attendu');
      else if (value < min || value > max) this.err(p, 'range', `hors bornes [${min};${max}] mm`);
    };
  }
}

export function parseProjectContent(input: unknown): ParseResult<ProjectContent> {
  const v = new V();
  if (!isObj(input)) return { ok: false, issues: [{ path: '$', code: 'type', message: 'objet attendu' }] };
  if (input['schemaVersion'] !== SCHEMA_VERSION) {
    v.err('$.schemaVersion', 'schema_version', `version ${SCHEMA_VERSION} attendue`);
  }
  v.str(input, 'name', '$');
  const room = input['room'];
  const wallIds = new Set<string>();
  if (!isObj(room)) {
    v.err('$.room', 'type', 'pièce attendue');
  } else {
    v.id(room, '$.room');
    v.str(room, 'name', '$.room');
    const walls = room['walls'];
    if (!Array.isArray(walls)) v.err('$.room.walls', 'type', 'liste attendue');
    else {
      if (walls.length < LIMITS.minWalls || walls.length > LIMITS.maxWalls) {
        v.err('$.room.walls', 'count', `${LIMITS.minWalls} à ${LIMITS.maxWalls} murs attendus`);
      }
      walls.forEach((w, i) => {
        const p = `$.room.walls[${i}]`;
        if (!isObj(w)) return v.err(p, 'type', 'mur attendu');
        const id = v.id(w, p);
        if (id) wallIds.add(id);
        v.str(w, 'label', p);
        v.measured(w['lengthMm'], `${p}.lengthMm`, v.intMm(1, LIMITS.maxLengthMm));
        v.measured(w['interiorAngleDeg'], `${p}.interiorAngleDeg`, (a, ap) => {
          if (typeof a !== 'number' || !Number.isFinite(a) || a <= 0 || a >= 360) v.err(ap, 'angle', 'angle ]0;360[ attendu');
          else if (a === 180) v.err(ap, 'angle_flat', '180° : deux murs alignés = un seul mur');
        });
      });
    }
    v.measured(room['ceilingHeightMm'], '$.room.ceilingHeightMm', v.intMm(1, LIMITS.maxHeightMm));
    const list = (k: string): unknown[] => {
      const a = room[k];
      if (!Array.isArray(a)) {
        v.err(`$.room.${k}`, 'type', 'liste attendue');
        return [];
      }
      if (a.length > LIMITS.maxEntities) v.err(`$.room.${k}`, 'count', `> ${LIMITS.maxEntities}`);
      return a;
    };
    const wallRef = (o: Obj, p: string): void => {
      if (typeof o['wallId'] !== 'string' || !wallIds.has(o['wallId'] as string)) {
        v.err(`${p}.wallId`, 'dangling_wall', 'mur référencé inexistant');
      }
    };
    list('openings').forEach((o, i) => {
      const p = `$.room.openings[${i}]`;
      if (!isObj(o)) return v.err(p, 'type', 'ouverture attendue');
      v.id(o, p);
      v.oneOf(o, 'type', OPENING_TYPES, p);
      wallRef(o, p);
      v.measured(o['offsetMm'], `${p}.offsetMm`, v.intMm(0, LIMITS.maxLengthMm));
      v.measured(o['widthMm'], `${p}.widthMm`, v.intMm(1, LIMITS.maxLengthMm));
      v.measured(o['heightMm'], `${p}.heightMm`, v.intMm(1, LIMITS.maxHeightMm));
      v.measured(o['sillHeightMm'], `${p}.sillHeightMm`, v.intMm(0, LIMITS.maxHeightMm));
      v.measured(o['swing'], `${p}.swing`, (s, sp) => {
        if (!isObj(s)) return v.err(sp, 'type', 'sens attendu');
        v.oneOf(s, 'side', SWING_SIDES, sp);
        v.oneOf(s, 'hinge', HINGES, sp);
      });
    });
    list('obstacles').forEach((o, i) => {
      const p = `$.room.obstacles[${i}]`;
      if (!isObj(o)) return v.err(p, 'type', 'obstacle attendu');
      v.id(o, p);
      v.oneOf(o, 'kind', OBSTACLE_KINDS, p);
      v.str(o, 'label', p);
      v.oneOf(o, 'mobility', MOBILITY, p);
      v.oneOf(o, 'state', ['existing', 'projected'], p);
      const pl = o['placement'];
      if (!isObj(pl) || pl['mode'] !== 'wall') v.err(`${p}.placement`, 'placement', 'placement {mode:"wall"} attendu');
      else {
        wallRef(pl, `${p}.placement`);
        v.measured(pl['offsetMm'], `${p}.placement.offsetMm`, v.intMm(0, LIMITS.maxLengthMm));
      }
      v.measured(o['widthMm'], `${p}.widthMm`, v.intMm(1, LIMITS.maxLengthMm));
      v.measured(o['depthMm'], `${p}.depthMm`, v.intMm(1, LIMITS.maxLengthMm));
      v.measured(o['heightMm'], `${p}.heightMm`, v.intMm(1, LIMITS.maxHeightMm));
      v.measured(o['elevationMm'], `${p}.elevationMm`, v.intMm(0, LIMITS.maxHeightMm));
    });
    list('utilities').forEach((u, i) => {
      const p = `$.room.utilities[${i}]`;
      if (!isObj(u)) return v.err(p, 'type', 'réseau attendu');
      v.id(u, p);
      v.oneOf(u, 'kind', UTILITY_KINDS, p);
      v.measured(u['location'], `${p}.location`, (loc, lp) => {
        if (!isObj(loc)) return v.err(lp, 'type', 'position attendue');
        wallRef(loc, lp);
        v.intMm(0, LIMITS.maxLengthMm)(loc['offsetMm'], `${lp}.offsetMm`);
      });
    });
    list('levelChanges').forEach((l, i) => {
      const p = `$.room.levelChanges[${i}]`;
      if (!isObj(l)) return v.err(p, 'type', 'changement de niveau attendu');
      v.id(l, p);
      v.str(l, 'description', p, 500);
      v.measured(l['heightDifferenceMm'], `${p}.heightDifferenceMm`, v.intMm(1, 2_000));
    });
  }
  const budget = input['budget'];
  if (!isObj(budget)) v.err('$.budget', 'type', 'budget attendu');
  else {
    v.measured(budget['envelope'], '$.budget.envelope', (b, bp) => {
      if (!isObj(b)) return v.err(bp, 'type', 'enveloppe attendue');
      v.oneOf(b, 'taxBasis', TAX, bp);
      const cents = (k: string): number | null => {
        const c = b[k];
        if (typeof c !== 'number' || !Number.isSafeInteger(c) || c < 0) {
          v.err(`${bp}.${k}`, 'cents', 'centimes entiers ≥ 0 attendus');
          return null;
        }
        return c;
      };
      if (b['mode'] === 'amount') cents('amountCents');
      else if (b['mode'] === 'range') {
        const lo = cents('minCents');
        const hi = cents('maxCents');
        if (lo !== null && hi !== null && lo > hi) v.err(bp, 'range_order', 'min > max');
      } else v.err(`${bp}.mode`, 'enum', 'amount|range attendu');
    });
    const scope = budget['scopeIncluded'];
    if (!Array.isArray(scope) || !scope.every((s) => typeof s === 'string' && SCOPE.includes(s))) {
      v.err('$.budget.scopeIncluded', 'enum', `liste parmi ${SCOPE.join('|')} attendue`);
    } else if (new Set(scope).size !== scope.length) {
      v.err('$.budget.scopeIncluded', 'duplicate', 'poste dupliqué');
    }
  }
  validateDiscovery(v, input['discovery']);
  validateSources(v, input['sources']);
  validateLayout(v, input['layout']);
  if ('presentation' in input) validatePresentation(v, input['presentation'], input['layout']);
  if (v.issues.length > 0) return { ok: false, issues: v.issues };
  return { ok: true, value: input as unknown as ProjectContent };
}

/** Valide une URL d'inspiration : http(s) uniquement, sans identifiants. Ne la récupère jamais. */
export function checkInspirationUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return 'URL attendue';
  if (raw.length > LIMITS.maxUrlLength) return `URL > ${LIMITS.maxUrlLength} caractères`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return 'URL invalide';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'seuls http et https sont acceptés';
  if (u.username || u.password) return 'URL avec identifiants refusée';
  return null;
}

function list(v: V, o: Obj, k: string, path: string): unknown[] {
  const a = o[k];
  if (!Array.isArray(a)) {
    v.err(`${path}.${k}`, 'type', 'liste attendue');
    return [];
  }
  if (a.length > LIMITS.maxEntities) v.err(`${path}.${k}`, 'count', `> ${LIMITS.maxEntities}`);
  return a;
}

function validateDiscovery(v: V, d: unknown): void {
  const P = '$.discovery';
  if (!isObj(d)) return v.err(P, 'type', 'découverte attendue');
  v.measured(d['motivation'], `${P}.motivation`, (x, p) => v.text(x, p, 1, LIMITS.maxTextLength));
  v.measured(d['household'], `${P}.household`, (h, p) => {
    if (!isObj(h)) return v.err(p, 'type', 'foyer {adults, children} attendu');
    const n = (k: string): number => {
      const x = h[k];
      if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 0 || x > LIMITS.maxPeoplePerHousehold) {
        v.err(`${p}.${k}`, 'range', `entier 0..${LIMITS.maxPeoplePerHousehold} attendu`);
        return 0;
      }
      return x;
    };
    if (n('adults') + n('children') < 1) v.err(p, 'empty_household', 'au moins une personne');
  });
  v.measured(d['usages'], `${P}.usages`, (u, p) => {
    if (!Array.isArray(u) || u.length === 0) return v.err(p, 'type', 'liste non vide attendue (sinon : inconnu)');
    u.forEach((x, i) => v.enumValue(USAGES)(x, `${p}[${i}]`));
    if (new Set(u).size !== u.length) v.err(p, 'duplicate', 'usage dupliqué');
  });
  v.measured(d['projectKind'], `${P}.projectKind`, v.enumValue(PROJECT_KINDS));
  v.measured(d['horizon'], `${P}.horizon`, v.enumValue(HORIZONS));
  v.measured(d['storage'], `${P}.storage`, v.enumValue(STORAGE));
  v.measured(d['backKitchen'], `${P}.backKitchen`, v.enumValue(BACK_KITCHEN));
  list(v, d, 'preferences', P).forEach((x, i) => {
    const p = `${P}.preferences[${i}]`;
    if (!isObj(x)) return v.err(p, 'type', 'préférence attendue');
    v.id(x, p);
    v.oneOf(x, 'type', PREF_TYPES, p);
    v.text(x['label'], `${p}.label`, 1, LIMITS.maxNameLength);
    v.oneOf(x, 'priority', PRIORITIES, p);
    if (x['type'] === 'appliance') v.oneOf(x, 'applianceAction', APPLIANCE_ACTIONS, p);
    else if (x['applianceAction'] !== null) v.err(`${p}.applianceAction`, 'not_appliance', 'null attendu hors appareil');
    v.text(x['note'], `${p}.note`, 0, LIMITS.maxTextLength);
    v.provenance(x['provenance'], `${p}.provenance`);
    const r = x['revision'];
    if (typeof r !== 'number' || !Number.isSafeInteger(r) || r < 1) v.err(`${p}.revision`, 'revision', 'entier ≥ 1 attendu');
  });
  list(v, d, 'tradeoffs', P).forEach((x, i) => {
    const p = `${P}.tradeoffs[${i}]`;
    if (!isObj(x)) return v.err(p, 'type', 'arbitrage attendu');
    v.id(x, p);
    v.text(x['statement'], `${p}.statement`, 1, 500);
    v.provenance(x['provenance'], `${p}.provenance`);
  });
}

function validateSources(v: V, s: unknown): void {
  const P = '$.sources';
  if (!isObj(s)) return v.err(P, 'type', 'sources attendues');
  const fileIds = new Set<string>();
  list(v, s, 'files', P).forEach((x, i) => {
    const p = `${P}.files[${i}]`;
    if (!isObj(x)) return v.err(p, 'type', 'fichier attendu');
    v.id(x, p);
    const fid = x['fileId'];
    if (typeof fid !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(fid)) v.err(`${p}.fileId`, 'id', 'identifiant de fichier attendu');
    else if (fileIds.has(fid)) v.err(`${p}.fileId`, 'duplicate_file', 'fichier référencé deux fois');
    else fileIds.add(fid);
    v.oneOf(x, 'kind', FILE_KINDS, p);
    v.str(x, 'label', p);
    v.oneOf(x, 'mime', ALLOWED_MIMES, p);
    const n = x['sizeBytes'];
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1 || n > LIMITS.maxFileBytes) v.err(`${p}.sizeBytes`, 'range', 'taille invalide');
    if (typeof x['sha256'] !== 'string' || !SHA256_RE.test(x['sha256'] as string)) v.err(`${p}.sha256`, 'sha256', 'empreinte hexadécimale attendue');
    v.bool(x, 'shareWithRecipient', p);
    v.provenance(x['provenance'], `${p}.provenance`);
  });
  list(v, s, 'inspirations', P).forEach((x, i) => {
    const p = `${P}.inspirations[${i}]`;
    if (!isObj(x)) return v.err(p, 'type', 'inspiration attendue');
    v.id(x, p);
    const bad = checkInspirationUrl(x['url']);
    if (bad) v.err(`${p}.url`, 'url', bad);
    v.str(x, 'label', p);
    v.text(x['note'], `${p}.note`, 0, LIMITS.maxTextLength);
    v.bool(x, 'shareWithRecipient', p);
    v.provenance(x['provenance'], `${p}.provenance`);
  });
}

function validateLayout(v: V, l: unknown): void {
  const P = '$.layout';
  if (!isObj(l)) return v.err(P, 'type', 'implantation attendue');
  v.measured(l['worktopOverhangMm'], `${P}.worktopOverhangMm`, v.intMm(0, 500));
  const refused = l['refusedProposals'];
  if (!Array.isArray(refused) || refused.length > LIMITS.maxEntities || !refused.every((x) => typeof x === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(x))) {
    v.err(`${P}.refusedProposals`, 'type', 'liste de signatures [A-Za-z0-9:_-]{1,128} attendue');
  }
  if ('frontSystem' in l) {
    const fs = l['frontSystem'];
    if (!isObj(fs) || Object.keys(fs).sort().join() !== 'handle,source') v.err(`${P}.frontSystem`, 'type', 'système de prise {handle, source} attendu');
    else {
      v.oneOf(fs, 'handle', HANDLE_SYSTEMS as readonly string[], `${P}.frontSystem`);
      v.oneOf(fs, 'source', ['user_generic'], `${P}.frontSystem`);
    }
  }
  list(v, l, 'modules', P).forEach((m, i) => {
    const p = `${P}.modules[${i}]`;
    if (!isObj(m)) return v.err(p, 'type', 'module attendu');
    v.id(m, p);
    v.str(m, 'label', p);
    for (const k of FORBIDDEN_MODULE_KEYS) if (k in m) v.err(`${p}.${k}`, 'forbidden_field', 'champ commercial interdit (aucun prix, SKU ni statut de vente)');
    const ref = m['catalogRef'];
    if (ref !== null) {
      if (!isObj(ref)) v.err(`${p}.catalogRef`, 'type', 'référence {catalogId, catalogVersion, variantId} ou null attendue');
      else for (const k of ['catalogId', 'catalogVersion', 'variantId']) v.text(ref[k], `${p}.catalogRef.${k}`, 1, 64);
    }
    v.oneOf(m, 'family', MODULE_FAMILIES, p);
    const tags = m['tags'];
    if (!Array.isArray(tags) || tags.length > 8 || !tags.every((t) => typeof t === 'string' && TAG_RE.test(t))) v.err(`${p}.tags`, 'type', 'au plus 8 étiquettes [a-z_] attendues');
    v.intMm(1, 10_000)(m['widthMm'], `${p}.widthMm`);
    v.intMm(1, 10_000)(m['depthMm'], `${p}.depthMm`);
    v.intMm(1, LIMITS.maxHeightMm)(m['heightMm'], `${p}.heightMm`);
    v.intMm(0, LIMITS.maxHeightMm)(m['elevationMm'], `${p}.elevationMm`);
    v.intMm(-LIMITS.maxLengthMm, LIMITS.maxLengthMm)(m['xMm'], `${p}.xMm`);
    v.intMm(-LIMITS.maxLengthMm, LIMITS.maxLengthMm)(m['yMm'], `${p}.yMm`);
    const r = m['rotationDeg'];
    // Tolérance flottante : 0.07 × 100 = 7.000000000000001 doit rester accepté (centième exact au sens décimal).
    if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r >= 360 || Math.abs(Math.round(r * 100) - r * 100) > 1e-6) {
      v.err(`${p}.rotationDeg`, 'angle', 'angle [0;360[ au centième attendu');
    }
    const f = m['front'];
    if (!isObj(f)) v.err(`${p}.front`, 'type', 'façade attendue');
    else {
      v.oneOf(f, 'kind', FRONT_KINDS, `${p}.front`);
      v.measured(f['clearanceMm'], `${p}.front.clearanceMm`, v.intMm(0, 2_000));
      const from = f['spanFromMm'];
      const to = f['spanToMm'];
      const w = m['widthMm'];
      if (!Number.isInteger(from) || !Number.isInteger(to) || typeof w !== 'number' || (from as number) < 0 || (to as number) <= (from as number) || (to as number) > w) {
        v.err(`${p}.front.spanFromMm`, 'span', 'partie ouvrante [from ; to] entière, 0 ≤ from < to ≤ largeur attendue');
      }
      // Extension additive (D-R11-55) : absente = non renseignée ; présente = stricte.
      if ('composition' in f) {
        const c = f['composition'];
        if (!isObj(c) || Object.keys(c).sort().join() !== 'id,source') v.err(`${p}.front.composition`, 'type', 'composition {id, source} attendue');
        else if (f['kind'] !== 'door' && f['kind'] !== 'drawers') v.err(`${p}.front.composition`, 'kind', 'composition seulement sur une façade à portes ou à tiroirs');
        else {
          v.oneOf(c, 'id', COMPOSITION_IDS as readonly string[], `${p}.front.composition`);
          v.oneOf(c, 'source', ['user_generic'], `${p}.front.composition`);
        }
      }
    }
    v.bool(m, 'hasWorktop', p);
    v.oneOf(m, 'state', ['existing', 'projected'], p);
    v.oneOf(m, 'mobility', MOBILITY, p);
    v.provenance(m['provenance'], `${p}.provenance`);
  });
}

/** Identifiant d'aspect : forme seulement ; l'appartenance à la bibliothèque est vérifiée par les commandes et au rendu. */
export const APPEARANCE_ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
const MODULE_SCOPE_RE = /^module:(.+)$/;

/** Présentation (D-R11-55, additive) : stricte quand présente ; une portée `module:` doit viser un meuble existant. */
function validatePresentation(v: V, pr: unknown, layout: unknown): void {
  const P = '$.presentation';
  if (!isObj(pr) || Object.keys(pr).sort().join() !== 'active,light,schemes,version') return v.err(P, 'type', 'présentation {version, light, active, schemes} attendue');
  if (pr['version'] !== 1) v.err(`${P}.version`, 'version', 'version 1 attendue');
  v.oneOf(pr, 'light', LIGHT_MOODS as readonly string[], P);
  const schemes = pr['schemes'];
  if (!Array.isArray(schemes) || schemes.length < 1 || schemes.length > MAX_SCHEMES) return v.err(`${P}.schemes`, 'type', `1 à ${MAX_SCHEMES} variantes attendues`);
  const a = pr['active'];
  if (!Number.isInteger(a) || (a as number) < 0 || (a as number) >= schemes.length) v.err(`${P}.active`, 'range', 'indice de variante active hors bornes');
  const mods = isObj(layout) && Array.isArray(layout['modules']) ? new Set(layout['modules'].filter(isObj).map((m) => m['id'])) : new Set<unknown>();
  const groups = new Set(PRESENTATION_GROUPS.map((g) => `group:${g}`));
  schemes.forEach((sc, i) => {
    const p = `${P}.schemes[${i}]`;
    if (!isObj(sc) || Object.keys(sc).sort().join() !== 'assign,name') return v.err(p, 'type', 'variante {name, assign} attendue');
    v.text(sc['name'], `${p}.name`, 1, 40);
    const as = sc['assign'];
    if (!Array.isArray(as) || as.length > LIMITS.maxEntities) return v.err(`${p}.assign`, 'type', `au plus ${LIMITS.maxEntities} affectations attendues`);
    const seen = new Set<string>();
    as.forEach((x, j) => {
      const q = `${p}.assign[${j}]`;
      if (!isObj(x) || Object.keys(x).sort().join() !== 'choice,scope,surface') return v.err(q, 'type', 'affectation {surface, scope, choice} attendue');
      v.oneOf(x, 'surface', PRESENTATION_SURFACES as readonly string[], q);
      const scope = x['scope'];
      const mod = typeof scope === 'string' ? MODULE_SCOPE_RE.exec(scope) : null;
      if (typeof scope !== 'string' || !(scope === 'all' || groups.has(scope) || mod)) v.err(`${q}.scope`, 'scope', 'portée all, group:<base|wall|tall|island> ou module:<id> attendue');
      else if (mod && !mods.has(mod[1])) v.err(`${q}.scope`, 'unknown_module', 'portée sur un meuble absent de l’implantation');
      else if (scope !== 'all' && (ROOM_SURFACES as readonly unknown[]).includes(x['surface'])) v.err(`${q}.scope`, 'scope', 'sol et murs : portée « all » seulement');
      const key = `${String(x['surface'])}|${String(scope)}`;
      if (seen.has(key)) v.err(q, 'duplicate', 'affectation en double pour cette surface et cette portée');
      seen.add(key);
      const c = x['choice'];
      if (!isObj(c) || !Object.keys(c).every((k) => k === 'appearance' || k === 'finish' || k === 'grain')) return v.err(`${q}.choice`, 'type', 'choix {appearance, finish?, grain?} attendu');
      if (typeof c['appearance'] !== 'string' || !APPEARANCE_ID_RE.test(c['appearance'])) v.err(`${q}.choice.appearance`, 'type', 'identifiant d’aspect [a-z0-9-] attendu');
      if ('finish' in c) v.oneOf(c, 'finish', SURFACE_FINISHES as readonly string[], `${q}.choice`);
      if ('grain' in c) v.oneOf(c, 'grain', GRAIN_DIRECTIONS as readonly string[], `${q}.choice`);
    });
  });
}
