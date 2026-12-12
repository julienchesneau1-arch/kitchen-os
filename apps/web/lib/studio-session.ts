/**
 * Session d'édition du Studio : toute modification passe par une commande (enveloppe @kitchenos/domain), chaque
 * commit accepté est UNE entrée d'historique (un geste = une entrée), annuler/rétablir avancent la révision et
 * périment les commandes préparées avant. PUR (horloge passée dans la charge utile).
 *
 * Les handlers réutilisent les opérations éprouvées de `studio-state` ; les cadres de murs sont recalculés depuis
 * le document (jamais fournis par l'appelant). Une proposition assistée exige la confirmation `proposal` et ne
 * peut modifier que l'implantation (jamais le relevé).
 */
import type { CommandEnvelope, CommandHandlers, CommandOutcome, CommandState, HandlerResult, ProjectContent } from '@kitchenos/domain';
import { applyCommand, canonicalJson, COMMAND_SCHEMA_VERSION, commandState, contentPatch, replaceDoc } from '@kitchenos/domain';
import { analyzeRoom } from '@kitchenos/rules';
import { vec } from '@kitchenos/geometry';
import type { Edit } from './studio-state';
import { addFree, addOnWall, changeVariant, nudge, removeModule, rotate, setDims, setFrontComposition, setFrontSystem, setOverhang, setPose } from './studio-state';
import { isCompositionId } from '@kitchenos/catalog';
import { HANDLE_SYSTEMS } from '@kitchenos/domain';
import type { PresentationEdit } from '@kitchenos/materials';
import { addScheme, applyPreset, purgeMissingModules, removeScheme, renameScheme, selectScheme, setAppearance, setLight } from '@kitchenos/materials';
import type { History } from './history';
import { historyInit, historyPush, historyRedo, historyUndo } from './history';

type R = HandlerResult<ProjectContent>;
type P = Record<string, unknown>;

const bad = (error: string): R => ({ ok: false, code: 'payload', error });
const obj = (p: unknown): P | null => (p !== null && typeof p === 'object' && !Array.isArray(p) ? (p as P) : null);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fromEdit = (e: Edit): R => (e.ok ? { ok: true, next: e.content } : { ok: false, code: 'refused', error: e.error });
/** Présentation (D-R11-54) : la commande ne modifie que `content.presentation`. */
const fromPres = (e: PresentationEdit): R => (e.ok ? { ok: true, next: e.content } : { ok: false, code: 'refused', error: e.error });
const frames = (c: ProjectContent) => analyzeRoom(c.room).frames;

/** Contenu proposé par l'assistant : doit rester un ProjectContent identique hors implantation. */
function layoutOnly(doc: ProjectContent, p: unknown): R {
  const next = obj(p)?.content as ProjectContent | undefined;
  if (!next || typeof next !== 'object' || !next.layout || !next.room) return bad('Contenu attendu.');
  const { layout: _a, ...restA } = doc;
  const { layout: _b, ...restB } = next;
  if (canonicalJson(restA) !== canonicalJson(restB)) return { ok: false, code: 'scope', error: 'Une proposition ne modifie que l’implantation (relevé, découverte et budget inchangés).' };
  // Les choix « ce meuble » des meubles retirés par la proposition sont purgés explicitement (même règle que module.remove).
  return { ok: true, next: purgeMissingModules(next) };
}

export const STUDIO_HANDLERS: CommandHandlers<ProjectContent> = Object.freeze({
  'module.add_on_wall': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.variantId) || !Number.isInteger(o.wallIndex) || !isNum(o.offsetMm) || !isStr(o.at)) return bad('variantId, wallIndex, offsetMm, at attendus.');
    return fromEdit(addOnWall(doc, frames(doc), o.variantId, o.wallIndex as number, o.offsetMm, o.at));
  },
  'module.add_free': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.variantId) || !isNum(o.x) || !isNum(o.y) || !isNum(o.rotationDeg) || !isStr(o.at)) return bad('variantId, x, y, rotationDeg, at attendus.');
    return fromEdit(addFree(doc, o.variantId, vec(o.x, o.y), o.rotationDeg, o.at));
  },
  'module.set_pose': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.id)) return bad('id attendu.');
    const pose: { xMm?: number; yMm?: number; rotationDeg?: number } = {};
    for (const k of ['xMm', 'yMm', 'rotationDeg'] as const) {
      if (o[k] === undefined) continue;
      if (!isNum(o[k])) return bad(`${k} : nombre attendu.`);
      pose[k] = o[k];
    }
    return fromEdit(setPose(doc, o.id, pose));
  },
  'module.nudge': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.id) || !isNum(o.dx) || !isNum(o.dy)) return bad('id, dx, dy attendus.');
    return fromEdit(nudge(doc, o.id, o.dx, o.dy));
  },
  'module.rotate': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.id) || !isNum(o.deltaDeg)) return bad('id, deltaDeg attendus.');
    return fromEdit(rotate(doc, o.id, o.deltaDeg));
  },
  'module.set_dims': (doc, p) => {
    const o = obj(p);
    const d = obj(o?.dims);
    if (!o || !isStr(o.id) || !d) return bad('id, dims attendus.');
    return fromEdit(setDims(doc, o.id, d as Parameters<typeof setDims>[2]));
  },
  'module.change_variant': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.id) || !isStr(o.variantId) || !isStr(o.at)) return bad('id, variantId, at attendus.');
    return fromEdit(changeVariant(doc, o.id, o.variantId, o.at));
  },
  'module.remove': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.id)) return bad('id attendu.');
    const e = removeModule(doc, o.id);
    return fromEdit(e.ok ? { ...e, content: purgeMissingModules(e.content) } : e);
  },
  'module.set_front_composition': (doc, p) => {
    const o = obj(p);
    if (!o || !isStr(o.id) || !(o.compositionId === null || isCompositionId(o.compositionId)) || !isStr(o.at)) return bad('id, compositionId (ou null), at attendus.');
    return fromEdit(setFrontComposition(doc, o.id, o.compositionId as Parameters<typeof setFrontComposition>[2], o.at));
  },
  'layout.set_front_system': (doc, p) => {
    const o = obj(p);
    if (!o || !(o.handle === null || (HANDLE_SYSTEMS as readonly unknown[]).includes(o.handle))) return bad(`handle parmi ${HANDLE_SYSTEMS.join('|')} ou null attendu.`);
    return { ok: true, next: setFrontSystem(doc, o.handle as Parameters<typeof setFrontSystem>[1]) };
  },
  'layout.set_overhang': (doc, p) => {
    const o = obj(p);
    if (!o || !(o.value === null || (Number.isInteger(o.value) && (o.value as number) >= 0)) || !isStr(o.at)) return bad('value (entier ≥ 0 ou null), at attendus.');
    return { ok: true, next: setOverhang(doc, o.value as number | null, o.at) };
  },
  'presentation.set': (doc, p) => {
    const o = obj(p);
    if (!o || !('choice' in o)) return bad('surface, scope, choice (ou null) attendus.');
    return fromPres(setAppearance(doc, o.surface, o.scope, o.choice));
  },
  'presentation.apply_preset': (doc, p) => fromPres(applyPreset(doc, obj(p)?.presetId)),
  'presentation.set_light': (doc, p) => fromPres(setLight(doc, obj(p)?.light)),
  'presentation.scheme_add': (doc) => fromPres(addScheme(doc)),
  'presentation.scheme_select': (doc, p) => fromPres(selectScheme(doc, obj(p)?.index)),
  'presentation.scheme_rename': (doc, p) => fromPres(renameScheme(doc, obj(p)?.index, obj(p)?.name)),
  'presentation.scheme_remove': (doc, p) => fromPres(removeScheme(doc, obj(p)?.index)),
  'assistant.apply': (doc, p) => {
    const r = layoutOnly(doc, p);
    return r.ok ? { ...r, requiresConfirmation: ['proposal'] } : r;
  },
  'assistant.refuse': (doc, p) => layoutOnly(doc, p),
});

export interface StudioSession {
  readonly cmd: CommandState<ProjectContent>;
  /** `history.content` est toujours `cmd.doc`. */
  readonly history: History<ProjectContent>;
  readonly last: { readonly outcome: CommandOutcome; readonly label: string; readonly done?: string } | null;
}

export type StudioAction =
  | { readonly type: 'load'; readonly content: ProjectContent }
  | { readonly type: 'command'; readonly envelope: CommandEnvelope; readonly label: string; readonly done?: string }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' };

export function initSession(projectId: string, content: ProjectContent): StudioSession {
  return { cmd: commandState(projectId, content), history: historyInit(content), last: null };
}

export function studioReducer(s: StudioSession, a: StudioAction): StudioSession {
  switch (a.type) {
    case 'load':
      // Contenu adopté de l'extérieur (reprise serveur, autre écran) : nouvel historique, révision avancée.
      return a.content === s.cmd.doc ? s : { cmd: replaceDoc(s.cmd, a.content), history: historyInit(a.content), last: null };
    case 'command': {
      const r = applyCommand(s.cmd, a.envelope, STUDIO_HANDLERS, contentPatch);
      const history = r.outcome.committed && !r.outcome.duplicate ? historyPush(s.history, r.state.doc) : s.history;
      return { cmd: r.state, history, last: { outcome: r.outcome, label: a.label, ...(a.done !== undefined ? { done: a.done } : {}) } };
    }
    case 'undo':
    case 'redo': {
      const h = a.type === 'undo' ? historyUndo(s.history) : historyRedo(s.history);
      return h === s.history ? s : { cmd: replaceDoc(s.cmd, h.content), history: h, last: null };
    }
  }
}

/** Enveloppe de commit sur la révision courante de la session. */
export function envelope(s: StudioSession, commandId: string, kind: string, payload: unknown, opts: { readonly confirmedFields?: readonly string[]; readonly actor?: CommandEnvelope['actor'] } = {}): CommandEnvelope {
  return {
    schemaVersion: COMMAND_SCHEMA_VERSION, projectId: s.cmd.projectId, baseRevision: s.cmd.revision, commandId,
    actor: opts.actor ?? 'client', kind, payload, confirmedFields: opts.confirmedFields ?? [], mode: 'commit',
  };
}

/** Identifiant du module concerné par un résultat (ajout : nouvel identifiant ; retrait : null). */
export function touchedModule(o: CommandOutcome, payload: unknown): string | null {
  const add = o.patchPreview.find((p) => p.op === 'add' && p.path.startsWith('layout.modules['));
  if (add) return add.path.slice('layout.modules['.length, -1);
  if (o.patchPreview.some((p) => p.op === 'remove')) return null;
  const id = obj(payload)?.id;
  return typeof id === 'string' ? id : null;
}

/** Texte utilisateur d'un résultat de commande (jamais un succès supposé). */
export function outcomeText(label: string, o: CommandOutcome, done?: string): string {
  switch (o.status) {
    case 'accepted':
      return o.committed || o.duplicate ? done ?? `${label} : fait.` : `${label} : aucun changement.`;
    case 'rejected':
      return `${label} refusé : ${o.diagnostics[0]?.message ?? 'motif inconnu'}`;
    case 'stale':
      return `${label} non appliqué : ${o.diagnostics[0]?.message ?? 'révision périmée'}`;
    case 'needs_confirmation':
      return `${label} en attente : ${o.diagnostics[0]?.message ?? 'confirmation requise'}`;
  }
}
