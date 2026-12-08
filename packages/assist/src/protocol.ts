/**
 * Protocole de proposition d'implantation (PRD AI-01, AI-02, PAR-D).
 *
 * Toute proposition — produite par le générateur déterministe ou, plus tard, par un modèle de langage — passe par
 * le MÊME validateur strict :
 * - schéma fermé (champ inconnu refusé) ;
 * - aucun prix, SKU, remise, partenaire, statut de vente, validation ou certification (AI-02, D01) ;
 * - aucune opération sur la pièce : ni suppression ni déplacement d'élément fixe, ni modification de cote (A06) ;
 * - toute variante doit exister dans le catalogue générique : jamais inventée (T11, M02-14, M05-08) ;
 * - tout nombre écrit dans un texte doit provenir d'une CITATION EXACTE d'un champ du projet (AI-01).
 * L'application d'une proposition exige une confirmation explicite ; un refus est mémorisé (M02-03, M03-06).
 */
import type { ProjectContent } from '@kitchenos/domain';
import { canonicalJson, sha256Hex, valueOrNull } from '@kitchenos/domain';
import type { Catalog } from '@kitchenos/catalog';
import { variantById } from '@kitchenos/catalog';

export const PROPOSAL_FORMAT = 'kitchenos.layout-proposal/1' as const;
export type Strategy = 'linear' | 'l_shape' | 'parallel';
export const STRATEGIES: readonly Strategy[] = ['linear', 'l_shape', 'parallel'];

export interface Citation {
  /** Chemin dans le contenu du projet, ex. `room.walls[1].lengthMm.value`. */
  readonly path: string;
  readonly value: unknown;
}

export interface Statement {
  readonly text: string;
  readonly citations: readonly Citation[];
}

export interface ProposedModule {
  readonly variantId: string;
  readonly wallId: string;
  /** Abscisse du coin arrière gauche le long du mur (mm, depuis son début). */
  readonly offsetMm: number;
}

export interface LayoutProposal {
  readonly format: typeof PROPOSAL_FORMAT;
  readonly strategy: Strategy;
  readonly title: string;
  readonly modules: readonly ProposedModule[];
  readonly reasons: readonly Statement[];
  readonly constraints: readonly Statement[];
  /** Empreinte de (stratégie, modules) : identifie la proposition, y compris pour mémoriser un refus. */
  readonly signature: string;
}

export interface ProposalIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export type ProposalCheck = { readonly ok: true; readonly value: LayoutProposal } | { readonly ok: false; readonly issues: readonly ProposalIssue[] };

/** Clés interdites à toute profondeur (insensible à la casse). */
export const FORBIDDEN_PROPOSAL_KEYS: readonly string[] = Object.freeze([
  'price', 'pricecents', 'prix', 'tarif', 'cost', 'sku', 'ean', 'manufacturerref', 'discount', 'remise', 'partner', 'partnerid',
  'salestatus', 'validated', 'validation', 'certified', 'certification', 'pmr', 'quote', 'devis',
  'removeobstacle', 'deleteobstacle', 'obstaclechanges', 'wallchanges', 'roomchanges', 'dimensionchanges', 'delete', 'remove',
]);

export async function proposalSignature(strategy: Strategy, modules: readonly ProposedModule[]): Promise<string> {
  const h = await sha256Hex(canonicalJson({ strategy, modules }));
  return `prop-${h.slice(0, 32)}`;
}

/** Résout un chemin `a.b[2].c` dans un objet. Renvoie `{ found: false }` si absent. O(longueur du chemin). */
export function resolvePath(root: unknown, path: string): { found: true; value: unknown } | { found: false } {
  if (!/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d{1,4}\])*$/.test(path)) return { found: false };
  let cur: unknown = root;
  for (const tok of path.match(/[A-Za-z_][A-Za-z0-9_]*|\[\d+\]/g) ?? []) {
    if (cur === null || typeof cur !== 'object') return { found: false };
    if (tok.startsWith('[')) {
      if (!Array.isArray(cur)) return { found: false };
      const i = Number(tok.slice(1, -1));
      if (i >= cur.length) return { found: false };
      cur = cur[i];
    } else {
      if (Array.isArray(cur) || !Object.prototype.hasOwnProperty.call(cur, tok)) return { found: false };
      cur = (cur as Record<string, unknown>)[tok];
    }
  }
  return { found: true, value: cur };
}

/** Nombres écrits dans un texte (« 4 200 », « 2,5 », « Mur 2 »). */
export function numbersIn(text: string): number[] {
  return (text.match(/\d+(?:[   ]\d{3})*(?:[.,]\d+)?/g) ?? []).map((t) => Number(t.replace(/[   ]/g, '').replace(',', '.')));
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function scanForbidden(x: unknown, path: string, out: ProposalIssue[]): void {
  if (Array.isArray(x)) x.forEach((v, i) => scanForbidden(v, `${path}[${i}]`, out));
  else if (isObj(x)) {
    for (const [k, v] of Object.entries(x)) {
      if (FORBIDDEN_PROPOSAL_KEYS.includes(k.toLowerCase())) out.push({ path: `${path}.${k}`, code: 'forbidden_field', message: 'champ interdit (prix, SKU, remise, partenaire, validation ou modification de la pièce)' });
      scanForbidden(v, `${path}.${k}`, out);
    }
  }
}

function exactKeys(o: Record<string, unknown>, allowed: readonly string[], path: string, out: ProposalIssue[]): void {
  for (const k of Object.keys(o)) {
    if (!allowed.includes(k) && !FORBIDDEN_PROPOSAL_KEYS.includes(k.toLowerCase())) out.push({ path: `${path}.${k}`, code: 'unexpected_field', message: 'champ hors schéma' });
  }
}

/**
 * Valide une proposition contre le projet et le catalogue. Pure, sans effet de bord.
 * Complexité O(taille de la proposition × profondeur des chemins cités).
 */
export async function validateProposal(raw: unknown, content: ProjectContent, catalog: Catalog): Promise<ProposalCheck> {
  const issues: ProposalIssue[] = [];
  const P = '$';
  if (!isObj(raw)) return { ok: false, issues: [{ path: P, code: 'type', message: 'objet attendu' }] };
  scanForbidden(raw, P, issues);
  exactKeys(raw, ['format', 'strategy', 'title', 'modules', 'reasons', 'constraints', 'signature'], P, issues);
  if (raw['format'] !== PROPOSAL_FORMAT) issues.push({ path: `${P}.format`, code: 'format', message: `format ${PROPOSAL_FORMAT} attendu` });
  if (!STRATEGIES.includes(raw['strategy'] as Strategy)) issues.push({ path: `${P}.strategy`, code: 'enum', message: 'stratégie inconnue' });
  if (typeof raw['title'] !== 'string' || raw['title'].length === 0 || raw['title'].length > 200) issues.push({ path: `${P}.title`, code: 'text', message: 'titre 1–200 caractères' });
  else if (numbersIn(raw['title']).length > 0) issues.push({ path: `${P}.title`, code: 'uncited_number', message: 'aucun nombre dans le titre' });

  const walls = new Map(content.room.walls.map((w) => [w.id, w]));
  const mods = raw['modules'];
  if (!Array.isArray(mods) || mods.length === 0 || mods.length > 60) issues.push({ path: `${P}.modules`, code: 'type', message: '1 à 60 modules attendus' });
  else {
    mods.forEach((m, i) => {
      const p = `${P}.modules[${i}]`;
      if (!isObj(m)) return void issues.push({ path: p, code: 'type', message: 'module attendu' });
      exactKeys(m, ['variantId', 'wallId', 'offsetMm'], p, issues);
      const v = typeof m['variantId'] === 'string' ? variantById(catalog, m['variantId']) : null;
      if (v === null) issues.push({ path: `${p}.variantId`, code: 'unknown_variant', message: 'variante absente du catalogue : jamais inventée' });
      const w = typeof m['wallId'] === 'string' ? walls.get(m['wallId']) : undefined;
      if (!w) issues.push({ path: `${p}.wallId`, code: 'unknown_wall', message: 'mur inconnu' });
      const off = m['offsetMm'];
      if (typeof off !== 'number' || !Number.isInteger(off) || off < 0) issues.push({ path: `${p}.offsetMm`, code: 'integer_mm', message: 'entier mm ≥ 0 attendu' });
      else if (w && v) {
        const L = valueOrNull(w.lengthMm);
        if (L === null) issues.push({ path: `${p}.wallId`, code: 'unknown_wall_length', message: 'longueur de mur inconnue : placement non vérifiable' });
        else if (off + v.widthMm > L) issues.push({ path: `${p}.offsetMm`, code: 'out_of_wall', message: 'module au-delà de la longueur du mur' });
      }
    });
  }

  for (const key of ['reasons', 'constraints'] as const) {
    const list = raw[key];
    if (!Array.isArray(list) || list.length > 30) {
      issues.push({ path: `${P}.${key}`, code: 'type', message: 'liste (≤ 30) attendue' });
      continue;
    }
    list.forEach((s, i) => {
      const p = `${P}.${key}[${i}]`;
      if (!isObj(s)) return void issues.push({ path: p, code: 'type', message: 'énoncé attendu' });
      exactKeys(s, ['text', 'citations'], p, issues);
      const text = s['text'];
      if (typeof text !== 'string' || text.length === 0 || text.length > 500) return void issues.push({ path: `${p}.text`, code: 'text', message: 'texte 1–500 caractères' });
      const cits = s['citations'];
      if (!Array.isArray(cits) || cits.length > 20) return void issues.push({ path: `${p}.citations`, code: 'type', message: 'citations (≤ 20) attendues' });
      const allowed = new Set<number>();
      cits.forEach((c, j) => {
        const cp = `${p}.citations[${j}]`;
        if (!isObj(c) || typeof c['path'] !== 'string') return void issues.push({ path: cp, code: 'type', message: 'citation {path, value} attendue' });
        exactKeys(c, ['path', 'value'], cp, issues);
        const r = resolvePath(content, c['path']);
        if (!r.found) return void issues.push({ path: `${cp}.path`, code: 'citation_not_found', message: 'champ cité introuvable dans le projet' });
        if (canonicalJson(r.value) !== canonicalJson(c['value'] ?? null)) return void issues.push({ path: `${cp}.value`, code: 'citation_mismatch', message: 'valeur citée différente de la valeur du projet' });
        if (typeof r.value === 'number') allowed.add(r.value);
        if (typeof r.value === 'string') for (const n of numbersIn(r.value)) allowed.add(n);
      });
      for (const n of numbersIn(text)) {
        if (!allowed.has(n)) issues.push({ path: `${p}.text`, code: 'uncited_number', message: `nombre ${n} non issu d’un champ cité` });
      }
    });
  }

  if (issues.length === 0) {
    const sig = await proposalSignature(raw['strategy'] as Strategy, raw['modules'] as ProposedModule[]);
    if (raw['signature'] !== sig) issues.push({ path: `${P}.signature`, code: 'signature_mismatch', message: 'signature incohérente avec la stratégie et les modules' });
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: raw as unknown as LayoutProposal };
}

/* ------------------------------- Garde de périmètre (M05-11, D01) ------------------------------- */

const PRICE_RE = /\b(prix|tarifs?|remises?|r[ée]ductions?|promos?|promotions?|soldes?|devis|co[uû]te?s?|combien|discount|price|cheaper|moins cher)\b/i;

export const PRICE_REFUSAL =
  'KitchenOS ne calcule ni prix, ni remise, ni devis : ils sont établis exclusivement par le magasin ou le professionnel. Votre question sera à poser lors du rendez-vous.';

/** Toute demande de prix ou de remise adressée à l'assistant est renvoyée au magasin, sans réponse chiffrée. */
export function scopeGuard(question: string): { readonly allowed: true } | { readonly allowed: false; readonly message: string } {
  return PRICE_RE.test(question) ? { allowed: false, message: PRICE_REFUSAL } : { allowed: true };
}
