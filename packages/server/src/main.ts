/**
 * Point d'entrée du bac à sable local.
 *   serve   --data <dir> [--port 3100] [--static apps/web/out] [--fresh]
 *   backup  --data <dir> --out <fichier.tgz>
 *   restore --in <fichier.tgz> --data <dir vide>
 * Aucun déploiement : écoute 127.0.0.1 seulement.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createApp } from './app';
import { SERVER_QUOTAS } from './config';
import { newServerKey } from './crypto';
import { backup, migrate, openDb, restore } from './db';
import { startServer } from './http';
import { createLogger } from './log';

function arg(name: string, fallback?: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : fallback;
  if (v === undefined) throw new Error(`argument manquant : --${name}`);
  return v;
}

/** Clé serveur hors base (fichier 0600) : une sauvegarde de la base ne contient aucun secret. */
function loadKey(dataDir: string): Uint8Array {
  const keyFile = path.join(path.dirname(path.resolve(dataDir)), `${path.basename(dataDir)}.server.key`);
  if (!existsSync(keyFile)) {
    writeFileSync(keyFile, Buffer.from(newServerKey()).toString('base64'), { mode: 0o600 });
    chmodSync(keyFile, 0o600);
  }
  return new Uint8Array(Buffer.from(readFileSync(keyFile, 'utf8'), 'base64'));
}

async function main(): Promise<void> {
  const cmd = process.argv[2];
  const logger = createLogger((l) => process.stdout.write(l + '\n'));
  if (cmd === 'serve') {
    const dataDir = arg('data');
    if (process.argv.includes('--fresh')) {
      rmSync(dataDir, { recursive: true, force: true });
      rmSync(`${dataDir}.server.key`, { force: true });
    }
    mkdirSync(path.dirname(path.resolve(dataDir)), { recursive: true });
    const port = Number(arg('port', '3100'));
    const app = await createApp({ dataDir, serverKey: loadKey(dataDir), logger, publicBaseUrl: `http://127.0.0.1:${port}` });
    const srv = await startServer({
      host: '127.0.0.1',
      port,
      staticDir: arg('static', 'apps/web/out'),
      maxBodyBytes: SERVER_QUOTAS.maxFileBytes + 1024,
      api: app.handle,
      logger,
    });
    app.worker.kick();
    logger.info('listening', { address: srv.url, mode: 'sandbox' });
    const stop = async () => {
      await srv.close();
      await app.deps.db.close();
      process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } else if (cmd === 'backup') {
    const db = await openDb(arg('data'));
    await migrate(db);
    const blob = await backup(db);
    writeFileSync(arg('out'), Buffer.from(await blob.arrayBuffer()));
    await db.close();
    logger.info('backup_written', { bytes: blob.size });
  } else if (cmd === 'restore') {
    const dir = arg('data');
    if (existsSync(dir)) throw new Error('restore_target_exists: le répertoire cible doit être neuf');
    const db = await restore(new Blob([readFileSync(arg('in'))]), dir);
    const report = await migrate(db);
    await db.close();
    logger.info('restored', { migrationsApplied: report.applied.length });
  } else {
    process.stderr.write('usage: serve | backup | restore (voir en-tête de main.ts)\n');
    process.exit(2);
  }
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
