/**
 * Contenu publiable d'un Passport : seules les sources dont le client a autorisé le partage
 * (`shareWithRecipient`) y figurent. Les autres sont RETENUES (comptées, jamais exposées).
 * Sans élément retenu, le contenu publié est canoniquement identique au contenu de la révision.
 */
import type { ProjectContent } from '@kitchenos/domain';

export interface Withheld {
  readonly files: number;
  readonly inspirations: number;
}

export function publishableContent(content: ProjectContent): { readonly content: ProjectContent; readonly withheld: Withheld } {
  const files = content.sources.files.filter((f) => f.shareWithRecipient);
  const inspirations = content.sources.inspirations.filter((i) => i.shareWithRecipient);
  return {
    content: { ...content, sources: { files, inspirations } },
    withheld: {
      files: content.sources.files.length - files.length,
      inspirations: content.sources.inspirations.length - inspirations.length,
    },
  };
}
