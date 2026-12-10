/**
 * Application / refus d'une proposition. Jamais implicite :
 * - appliquer exige `confirmed: true` (confirmation explicite de l'utilisateur, PRD AI-01) ;
 * - la proposition est REVALIDÉE contre le contenu courant (une proposition périmée est refusée) ;
 * - seuls des modules sont AJOUTÉS : rien n'est supprimé ni déplacé (A06) ;
 * - refuser mémorise la signature : la même proposition n'est plus reproposée (M02-03, M03-06).
 */
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import type { Catalog } from '@kitchenos/catalog';
import { moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { WallFrame } from '@kitchenos/geometry';
import { placeOnWall } from '@kitchenos/layout';
import { analyzeRoom } from '@kitchenos/rules';
import type { ProposalIssue } from './protocol';
import { validateProposal } from './protocol';

export type ApplyResult =
  | { readonly ok: true; readonly content: ProjectContent; readonly added: readonly string[] }
  | { readonly ok: false; readonly error: 'confirmation_required' | 'invalid_proposal' | 'room_not_traceable'; readonly issues?: readonly ProposalIssue[] };

export async function applyProposal(
  content: ProjectContent,
  raw: unknown,
  catalog: Catalog,
  opts: { readonly confirmed: boolean; readonly at: string },
): Promise<ApplyResult> {
  if (opts.confirmed !== true) return { ok: false, error: 'confirmation_required' };
  const check = await validateProposal(raw, content, catalog);
  if (!check.ok) return { ok: false, error: 'invalid_proposal', issues: check.issues };
  const analysis = analyzeRoom(content.room);
  const idx = new Map(content.room.walls.map((w, i) => [w.id, i]));
  const taken = new Set(content.layout.modules.map((m) => m.id));
  const added: PlacedModule[] = [];
  let n = 1;
  for (const pm of check.value.modules) {
    const f = analysis.frames[idx.get(pm.wallId) ?? -1] as WallFrame | null | undefined;
    if (!f) return { ok: false, error: 'room_not_traceable' };
    while (taken.has(`mod-${n}`)) n++;
    const id = `mod-${n}`;
    taken.add(id);
    const variant = variantById(catalog, pm.variantId)!;
    added.push(moduleFromVariant({
      catalog, variant, id, at: opts.at,
      placement: placeOnWall(f, pm.offsetMm, 0, variant.widthMm), origin: 'assistant_proposal', proposalRef: check.value.signature,
    }));
  }
  return {
    ok: true,
    content: { ...content, layout: { ...content.layout, modules: [...content.layout.modules, ...added] } },
    added: added.map((m) => m.id),
  };
}

export function refuseProposal(content: ProjectContent, signature: string): ProjectContent {
  if (content.layout.refusedProposals.includes(signature)) return content;
  return { ...content, layout: { ...content.layout, refusedProposals: [...content.layout.refusedProposals, signature] } };
}
