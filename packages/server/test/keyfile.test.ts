import { describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { keyFilePath, loadKey, removeKey } from '../src/index';

describe('clé serveur', () => {
  it('[L2-KEY-01][PRD-SEC-11] fichier 0600 hors du répertoire de données, stable, même chemin avec ou sans « / » final ; refus si lisible par d’autres', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kos-key-'));
    const data = path.join(root, 'data');
    expect(keyFilePath(`${data}/`)).toBe(keyFilePath(data));
    expect(keyFilePath(data).startsWith(data + path.sep)).toBe(false); // hors sauvegarde de la base
    const k1 = loadKey(`${data}/`);
    expect(k1).toHaveLength(32);
    expect(statSync(keyFilePath(data)).mode & 0o777).toBe(0o600);
    expect(Buffer.from(loadKey(data)).equals(Buffer.from(k1))).toBe(true);
    chmodSync(keyFilePath(data), 0o644);
    expect(() => loadKey(data)).toThrow('lisible par d');
    removeKey(`${data}/`);
    expect(existsSync(keyFilePath(data))).toBe(false);
  });
});
