/**
 * Tamponnage des révisions de préférences (Atelier 02 §2 : « révision » d'une préférence).
 * Une préférence garde la révision où elle a été créée ou modifiée en dernier ; toute autre valeur
 * fournie par le client est ignorée. Pur, O(n) avec index par identifiant.
 */
import { canonicalJson } from './canonical';
import type { Preference, ProjectContent } from './model';

const body = (p: Preference): string => {
  const { revision: _r, ...rest } = p;
  return canonicalJson(rest);
};

export function stampPreferenceRevisions(previous: ProjectContent | null, next: ProjectContent, nextRevision: number): ProjectContent {
  const prev = new Map<string, Preference>();
  for (const p of previous?.discovery.preferences ?? []) prev.set(p.id, p);
  const preferences = next.discovery.preferences.map((p) => {
    const old = prev.get(p.id);
    const revision = old && body(old) === body(p) ? old.revision : nextRevision;
    return revision === p.revision ? p : { ...p, revision };
  });
  return { ...next, discovery: { ...next.discovery, preferences } };
}
