/** Identifiants aléatoires côté navigateur (Web Crypto). Aucun identifiant prédictible. */
export function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}
export const newLocalId = (prefix: string): string => `${prefix}-${randomHex(6)}`;
/** Clé d'idempotence (PRD API-03) : générée AVANT l'appel et conservée jusqu'à réponse définitive. */
export const newIdempotencyKey = (): string => `idk-${randomHex(16)}`;
export const nowIso = (): string => new Date().toISOString();
