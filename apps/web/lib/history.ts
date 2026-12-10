/**
 * Historique annuler/rétablir générique à instantanés (extrait du réducteur du relevé, comportement inchangé).
 * PUR. Un geste = une entrée ; les saisies successives d'un même champ dans la fenêtre de regroupement fusionnent.
 * Mémoire bornée : HISTORY_LIMIT instantanés au plus de chaque côté du présent.
 */
export const HISTORY_LIMIT = 100;
/** Fenêtre de regroupement des saisies d'un même champ (ms). */
export const COALESCE_MS = 1500;

export interface History<T> {
  readonly content: T;
  readonly past: readonly T[];
  readonly future: readonly T[];
  /** Dernière saisie regroupable (clé de champ + horodatage) ; null = pas de regroupement possible. */
  readonly lastEdit: { readonly key: string; readonly atMs: number } | null;
}

export const historyInit = <T>(content: T): History<T> => ({ content, past: [], future: [], lastEdit: null });

/**
 * Enregistre un nouvel état. `coalesce` (clé + horodatage ISO) fusionne avec l'entrée précédente si même clé
 * dans la fenêtre ; le futur est toujours effacé (nouvelle branche).
 */
export function historyPush<T>(h: History<T>, next: T, coalesce: { readonly key: string; readonly at: string } | null = null): History<T> {
  const atMs = coalesce ? Date.parse(coalesce.at) : Number.NaN;
  const lastEdit = coalesce && Number.isFinite(atMs) ? { key: coalesce.key, atMs } : null;
  if (lastEdit && h.lastEdit && h.lastEdit.key === lastEdit.key && atMs - h.lastEdit.atMs >= 0 && atMs - h.lastEdit.atMs < COALESCE_MS) {
    return { content: next, past: h.past, future: [], lastEdit };
  }
  return { content: next, past: [...h.past, h.content].slice(-HISTORY_LIMIT), future: [], lastEdit };
}

export function historyUndo<T>(h: History<T>): History<T> {
  const prev = h.past[h.past.length - 1];
  return prev === undefined ? h : { content: prev, past: h.past.slice(0, -1), future: [h.content, ...h.future].slice(0, HISTORY_LIMIT), lastEdit: null };
}

export function historyRedo<T>(h: History<T>): History<T> {
  const [next, ...rest] = h.future;
  return next === undefined ? h : { content: next, past: [...h.past, h.content].slice(-HISTORY_LIMIT), future: rest, lastEdit: null };
}

export const canUndo = (h: History<unknown>): boolean => h.past.length > 0;
export const canRedo = (h: History<unknown>): boolean => h.future.length > 0;
