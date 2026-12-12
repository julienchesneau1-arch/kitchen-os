/**
 * Enveloppe de commande (PRD V7 §8, V9 §interaction) : toute édition passe par une commande nommée, liée à une
 * révision de base, identifiée pour l'idempotence. PUR : aucune horloge, aucun aléa, aucune E/S.
 *
 * - `preview` calcule l'effet sans rien modifier ; `commit` l'applique et avance la révision.
 * - Révision de base ≠ révision courante → `stale` : rien n'est rejoué en silence, un rebase explicite est proposé.
 * - Même `commandId` + même contenu → résultat d'origine renvoyé (`duplicate`), effet logique unique.
 *   Même `commandId` + contenu différent → `rejected` (réutilisation d'identifiant).
 * - Un handler peut exiger la confirmation de champs (ex. cotes saisies à la main) → `needs_confirmation`.
 */
import { canonicalJson } from './canonical';
import type { ProjectContent } from './model';

export const COMMAND_SCHEMA_VERSION = 1 as const;
/** Nombre de commandes acceptées mémorisées pour l'idempotence (FIFO, O(1) par commande). */
export const COMMAND_LEDGER_LIMIT = 1000;

export type CommandActor = 'client' | 'concepteur' | 'assistant' | 'system';
export type CommandMode = 'preview' | 'commit';
export type CommandStatus = 'accepted' | 'rejected' | 'needs_confirmation' | 'stale';

export interface CommandEnvelope<P = unknown> {
  readonly schemaVersion: typeof COMMAND_SCHEMA_VERSION;
  readonly projectId: string;
  readonly baseRevision: number;
  readonly commandId: string;
  readonly actor: CommandActor;
  readonly kind: string;
  readonly payload: P;
  readonly confirmedFields: readonly string[];
  readonly mode: CommandMode;
}

export interface Diagnostic {
  readonly code: string;
  readonly message: string;
}

/** Entrée de diff : chemin logique et nature du changement (aucune valeur recopiée). */
export interface PatchEntry {
  readonly path: string;
  readonly op: 'add' | 'remove' | 'replace';
}

export interface CommandOutcome {
  readonly status: CommandStatus;
  readonly commandId: string;
  readonly kind: string;
  /** Identifiant de trace déterministe : projet, commande, révision de base. */
  readonly traceId: string;
  readonly baseRevision: number;
  /** Révision produite (commit accepté) ; null sinon. */
  readonly newRevision: number | null;
  readonly committed: boolean;
  readonly duplicate: boolean;
  readonly diagnostics: readonly Diagnostic[];
  readonly patchPreview: readonly PatchEntry[];
  /** Champs à confirmer (statut needs_confirmation). */
  readonly confirmationRequired: readonly string[];
  /** Rebase proposé (statut stale) : jamais appliqué automatiquement. */
  readonly rebase: { readonly currentRevision: number } | null;
}

export type HandlerResult<S> =
  | { readonly ok: true; readonly next: S; readonly requiresConfirmation?: readonly string[] }
  | { readonly ok: false; readonly code: string; readonly error: string };

export type CommandHandler<S> = (doc: S, payload: unknown) => HandlerResult<S>;
export type CommandHandlers<S> = Readonly<Record<string, CommandHandler<S>>>;

export interface CommandState<S> {
  readonly projectId: string;
  readonly revision: number;
  readonly doc: S;
  /** commandId → empreinte de la commande et résultat d'origine (commits acceptés uniquement). */
  readonly applied: ReadonlyMap<string, { readonly fingerprint: string; readonly outcome: CommandOutcome }>;
}

export function commandState<S>(projectId: string, doc: S, revision = 0): CommandState<S> {
  return { projectId, revision, doc, applied: new Map() };
}

/** Empreinte de ce que la commande demande (hors mode) : détecte la réutilisation d'un identifiant. */
export function commandFingerprint(e: CommandEnvelope): string {
  return canonicalJson({ p: e.projectId, b: e.baseRevision, k: e.kind, a: e.actor, d: e.payload ?? null, c: [...e.confirmedFields].sort() });
}

export const traceIdOf = (e: Pick<CommandEnvelope, 'projectId' | 'commandId' | 'baseRevision'>): string => `${e.projectId}:${e.commandId}:r${e.baseRevision}`;

function outcome(e: CommandEnvelope, o: Partial<CommandOutcome> & Pick<CommandOutcome, 'status'>): CommandOutcome {
  return {
    commandId: e.commandId, kind: e.kind, traceId: traceIdOf(e), baseRevision: e.baseRevision,
    newRevision: null, committed: false, duplicate: false, diagnostics: [], patchPreview: [], confirmationRequired: [], rebase: null, ...o,
  };
}

function validEnvelope(e: CommandEnvelope): Diagnostic | null {
  if (e.schemaVersion !== COMMAND_SCHEMA_VERSION) return { code: 'schema_version', message: `Version d'enveloppe ${String(e.schemaVersion)} non prise en charge.` };
  if (typeof e.commandId !== 'string' || e.commandId.length === 0 || e.commandId.length > 200) return { code: 'command_id', message: 'Identifiant de commande absent ou trop long.' };
  if (!Number.isInteger(e.baseRevision) || e.baseRevision < 0) return { code: 'base_revision', message: 'Révision de base : entier positif ou nul attendu.' };
  if (e.mode !== 'preview' && e.mode !== 'commit') return { code: 'mode', message: 'Mode : preview ou commit.' };
  if (!Array.isArray(e.confirmedFields)) return { code: 'confirmed_fields', message: 'Liste des champs confirmés attendue.' };
  return null;
}

/**
 * Applique une commande. O(coût du handler + coût du diff). Ne lève jamais pour une commande invalide :
 * le refus est un résultat typé avec diagnostic.
 */
export function applyCommand<S>(
  state: CommandState<S>,
  e: CommandEnvelope,
  handlers: CommandHandlers<S>,
  diff: (a: S, b: S) => readonly PatchEntry[],
): { readonly state: CommandState<S>; readonly outcome: CommandOutcome } {
  const bad = validEnvelope(e);
  if (bad) return { state, outcome: outcome(e, { status: 'rejected', diagnostics: [bad] }) };
  if (e.projectId !== state.projectId) {
    return { state, outcome: outcome(e, { status: 'rejected', diagnostics: [{ code: 'wrong_project', message: 'Commande adressée à un autre projet.' }] }) };
  }
  const fp = commandFingerprint(e);
  const seen = state.applied.get(e.commandId);
  if (seen) {
    if (seen.fingerprint === fp) return { state, outcome: { ...seen.outcome, duplicate: true } };
    return { state, outcome: outcome(e, { status: 'rejected', diagnostics: [{ code: 'command_id_reuse', message: 'Identifiant de commande déjà utilisé pour une autre demande.' }] }) };
  }
  if (e.baseRevision !== state.revision) {
    return {
      state,
      outcome: outcome(e, {
        status: 'stale',
        rebase: { currentRevision: state.revision },
        diagnostics: [{ code: 'stale_revision', message: `Commande préparée sur la révision ${e.baseRevision} ; révision courante ${state.revision}. Rien n'a été appliqué : relancez explicitement sur la révision ${state.revision}.` }],
      }),
    };
  }
  const handler = Object.prototype.hasOwnProperty.call(handlers, e.kind) ? handlers[e.kind] : undefined;
  if (!handler) return { state, outcome: outcome(e, { status: 'rejected', diagnostics: [{ code: 'unknown_kind', message: `Commande « ${e.kind} » inconnue.` }] }) };
  const r = handler(state.doc, e.payload);
  if (!r.ok) return { state, outcome: outcome(e, { status: 'rejected', diagnostics: [{ code: r.code, message: r.error }] }) };
  const patchPreview = diff(state.doc, r.next);
  const missing = (r.requiresConfirmation ?? []).filter((f) => !e.confirmedFields.includes(f));
  if (missing.length > 0) {
    return {
      state,
      outcome: outcome(e, {
        status: 'needs_confirmation', patchPreview, confirmationRequired: missing,
        diagnostics: [{ code: 'confirmation_required', message: `Confirmation requise : ${missing.join(', ')}.` }],
      }),
    };
  }
  if (e.mode === 'preview') return { state, outcome: outcome(e, { status: 'accepted', patchPreview }) };
  if (patchPreview.length === 0) {
    // Aucun effet : accepté, aucune révision consommée (pas d'entrée vide dans l'historique).
    return { state, outcome: outcome(e, { status: 'accepted', patchPreview, diagnostics: [{ code: 'no_change', message: 'Aucun changement.' }] }) };
  }
  const newRevision = state.revision + 1;
  const out = outcome(e, { status: 'accepted', committed: true, newRevision, patchPreview });
  const applied = new Map(state.applied);
  applied.set(e.commandId, { fingerprint: fp, outcome: out });
  if (applied.size > COMMAND_LEDGER_LIMIT) applied.delete(applied.keys().next().value as string);
  return { state: { ...state, revision: newRevision, doc: r.next, applied }, outcome: out };
}

/**
 * Remplace le document hors commande (annuler/rétablir, reprise du serveur) : la révision avance, ce qui
 * périme toute commande préparée sur l'état précédent. Le registre d'idempotence est conservé.
 */
export function replaceDoc<S>(state: CommandState<S>, doc: S): CommandState<S> {
  return doc === state.doc ? state : { ...state, revision: state.revision + 1, doc };
}

/* ------------------------------- Diff du contenu projet ------------------------------- */

const same = (a: unknown, b: unknown): boolean => a === b || canonicalJson(a) === canonicalJson(b);

function diffById<T extends { readonly id: string }>(path: string, a: readonly T[], b: readonly T[], out: PatchEntry[]): void {
  if (a === b) return;
  const before = new Map(a.map((x) => [x.id, x]));
  const seen = new Set<string>();
  for (const x of b) {
    seen.add(x.id);
    const y = before.get(x.id);
    if (!y) out.push({ path: `${path}[${x.id}]`, op: 'add' });
    else if (!same(x, y)) out.push({ path: `${path}[${x.id}]`, op: 'replace' });
  }
  for (const x of a) if (!seen.has(x.id)) out.push({ path: `${path}[${x.id}]`, op: 'remove' });
}

/** Diff logique de deux contenus projet : O(n) en nombre d'éléments, identifiants stables. */
export function contentPatch(a: ProjectContent, b: ProjectContent): PatchEntry[] {
  const out: PatchEntry[] = [];
  if (a === b) return out;
  for (const k of ['schemaVersion', 'name', 'discovery', 'budget', 'sources'] as const) if (!same(a[k], b[k])) out.push({ path: k, op: 'replace' });
  if (a.room !== b.room) {
    diffById('room.walls', a.room.walls, b.room.walls, out);
    diffById('room.openings', a.room.openings, b.room.openings, out);
    diffById('room.obstacles', a.room.obstacles, b.room.obstacles, out);
    diffById('room.utilities', a.room.utilities, b.room.utilities, out);
    diffById('room.levelChanges', a.room.levelChanges, b.room.levelChanges, out);
    for (const k of ['id', 'name', 'ceilingHeightMm'] as const) if (!same(a.room[k], b.room[k])) out.push({ path: `room.${k}`, op: 'replace' });
  }
  if (a.layout !== b.layout) {
    diffById('layout.modules', a.layout.modules, b.layout.modules, out);
    const { modules: _a, ...ra } = a.layout;
    const { modules: _b, ...rb } = b.layout;
    if (!same(ra, rb)) out.push({ path: 'layout', op: 'replace' });
  }
  // Présentation esthétique (D-R11-54, additive) : une entrée unique, jamais confondue avec l'implantation.
  if (a.presentation !== b.presentation && (a.presentation === undefined || b.presentation === undefined || !same(a.presentation, b.presentation))) {
    out.push({ path: 'presentation', op: 'replace' });
  }
  return out;
}

/** Identifiant de révision opaque et vérifiable : `projet@rN#empreinte12`. */
export function revisionIdOf(projectId: string, revision: number, contentChecksum: string): string {
  const hex = contentChecksum.startsWith('sha256:') ? contentChecksum.slice(7) : contentChecksum;
  return `${projectId}@r${revision}#${hex.slice(0, 12)}`;
}
