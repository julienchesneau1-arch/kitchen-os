/**
 * Clé serveur hors base (fichier 0600, à côté du répertoire de données et non dedans) :
 * une sauvegarde de la base ne contient aucun secret. Chemin calculé en un seul endroit.
 */
import { chmodSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { newServerKey } from './crypto';

/** `<parent>/<nom>.server.key` ; insensible au « / » final du répertoire de données. */
export function keyFilePath(dataDir: string): string {
  const abs = path.resolve(dataDir);
  return path.join(path.dirname(abs), `${path.basename(abs)}.server.key`);
}

export function loadKey(dataDir: string): Uint8Array {
  const keyFile = keyFilePath(dataDir);
  if (!existsSync(keyFile)) {
    writeFileSync(keyFile, Buffer.from(newServerKey()).toString('base64'), { mode: 0o600 });
    chmodSync(keyFile, 0o600);
  }
  if ((statSync(keyFile).mode & 0o077) !== 0) throw new Error(`clé serveur lisible par d'autres utilisateurs : ${keyFile} (attendu 0600)`);
  const key = new Uint8Array(Buffer.from(readFileSync(keyFile, 'utf8'), 'base64'));
  if (key.length !== 32) throw new Error(`clé serveur invalide : ${keyFile}`);
  return key;
}

export function removeKey(dataDir: string): void {
  rmSync(keyFilePath(dataDir), { force: true });
}
