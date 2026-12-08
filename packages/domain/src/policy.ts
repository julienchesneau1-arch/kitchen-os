/**
 * Politiques partagées client ↔ serveur (source unique). Valeurs = HYPOTHÈSES H-31 (partage) et H-32 (quotas) :
 * décisions de Julien, modifiables sans migration de données.
 */
export const SHARE_POLICY = Object.freeze({
  defaultExpiryDays: 14,
  maxExpiryDays: 30,
  /** Version du texte de consentement affiché au client ; enregistrée avec chaque partage. */
  consentVersion: 'consent-share/0.1',
  consentStatement:
    'J’accepte de partager ce dossier (révision figée indiquée) avec le destinataire ci-dessus. Le lien expire à la date indiquée et je peux le révoquer à tout moment.',
});

export interface Quotas {
  readonly maxFileBytes: number;
  readonly maxFilesPerProject: number;
  readonly maxBytesPerProject: number;
  readonly maxJsonBodyBytes: number;
}

export const SERVER_QUOTAS: Quotas = Object.freeze({
  maxFileBytes: 10 * 1024 * 1024,
  maxFilesPerProject: 30,
  maxBytesPerProject: 100 * 1024 * 1024,
  maxJsonBodyBytes: 1024 * 1024,
});
