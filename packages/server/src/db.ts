/**
 * Accès base : PostgreSQL embarqué (PGlite, Apache-2.0) pour le bac à sable — ADR-002.
 * `openDb(undefined)` = base en mémoire (tests) ; `openDb(dir)` = persistance fichier locale.
 */
import { PGlite } from '@electric-sql/pglite';
import { sha256Hex } from '@kitchenos/domain';
import { MIGRATIONS } from './migrations';
import type { Migration } from './migrations';

export type Db = PGlite;
export type Tx = Parameters<Parameters<PGlite['transaction']>[0]>[0];
export type Queryable = Pick<PGlite, 'query'> | Tx;

export async function openDb(dataDir?: string, opts: { loadDataDir?: Blob | File } = {}): Promise<Db> {
  const db = dataDir ? new PGlite(dataDir, opts) : new PGlite(opts);
  await db.waitReady;
  return db;
}

export interface MigrationReport {
  readonly applied: readonly string[];
  readonly alreadyApplied: readonly string[];
}

/** Applique les migrations manquantes dans l'ordre, chacune dans sa transaction. `upTo` : arrêt (tests de montée de version). */
export async function migrate(db: Db, opts: { upTo?: string; migrations?: readonly Migration[] } = {}): Promise<MigrationReport> {
  const list = opts.migrations ?? MIGRATIONS;
  await db.exec(
    'create table if not exists schema_migrations (id text primary key, checksum text not null, applied_at timestamptz not null default now())',
  );
  const done = new Map((await db.query<{ id: string; checksum: string }>('select id, checksum from schema_migrations')).rows.map((r) => [r.id, r.checksum]));
  const applied: string[] = [];
  const alreadyApplied: string[] = [];
  for (const m of list) {
    const checksum = `sha256:${await sha256Hex(m.sql)}`;
    const prev = done.get(m.id);
    if (prev !== undefined) {
      if (prev !== checksum) throw new Error(`migration_tampered: ${m.id}`);
      alreadyApplied.push(m.id);
    } else {
      await db.transaction(async (tx) => {
        await tx.exec(m.sql);
        await tx.query('insert into schema_migrations (id, checksum) values ($1, $2)', [m.id, checksum]);
      });
      applied.push(m.id);
    }
    if (opts.upTo === m.id) break;
  }
  const known = new Set(list.map((m) => m.id));
  for (const id of done.keys()) if (!known.has(id)) throw new Error(`unknown_migration_in_db: ${id}`);
  return { applied, alreadyApplied };
}

export const latestMigration = (): string => MIGRATIONS[MIGRATIONS.length - 1]!.id;

/** Sauvegarde complète (répertoire de données compressé). PRD SEC-01. */
export async function backup(db: Db): Promise<Blob> {
  return db.dumpDataDir('gzip');
}

/** Restaure une sauvegarde dans une NOUVELLE base (mémoire ou répertoire vide). */
export async function restore(dump: Blob, dataDir?: string): Promise<Db> {
  return openDb(dataDir, { loadDataDir: dump });
}
