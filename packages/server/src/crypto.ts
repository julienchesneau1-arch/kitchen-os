/**
 * Jetons et identifiants. Les jetons ne sont jamais stockés en clair : seule leur empreinte SHA-256 l'est.
 * Jeton propriétaire = HMAC(clé serveur, identifiant de credential) : rejouable à l'identique après une
 * requête idempotente rejouée, sans conservation du secret en base.
 */
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { sha256Hex } from '@kitchenos/domain';

export const OWNER_PREFIX = 'kos_o_';
export const SHARE_PREFIX = 'kos_s_';

export const newId = (prefix: string): string => `${prefix}_${randomUUID()}`;

export const ownerToken = (serverKey: Uint8Array, credentialId: string): string =>
  OWNER_PREFIX + createHmac('sha256', serverKey).update(`owner|${credentialId}`).digest('base64url');

export const newShareToken = (): string => SHARE_PREFIX + randomBytes(32).toString('base64url');

export const tokenHash = async (token: string): Promise<string> => `sha256:${await sha256Hex(token)}`;

export const newServerKey = (): Uint8Array => new Uint8Array(randomBytes(32));

/** Extrait un jeton `Bearer` d'un préfixe attendu ; null si absent ou mal formé. */
export function bearer(req: Request, prefix: string): string | null {
  const h = req.headers.get('authorization');
  if (!h) return null;
  const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(h);
  if (!m || !m[1]!.startsWith(prefix)) return null;
  return m[1]!;
}
