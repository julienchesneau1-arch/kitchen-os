/** Assemblage : base migrée + dépendances + API + file de tâches. Utilisé par main.ts et par les tests. */
import { SERVER_QUOTAS } from './config';
import type { Quotas } from './config';
import { newServerKey } from './crypto';
import { migrate, openDb } from './db';
import type { Db } from './db';
import { createWorker } from './jobs';
import type { Worker } from './jobs';
import { createLogger } from './log';
import type { Logger } from './log';
import { sandboxOutbox } from './mail';
import { createApi } from './api';
import type { Clock, Deps } from './service';

export interface App {
  readonly deps: Deps;
  readonly worker: Worker;
  readonly handle: (req: Request) => Promise<Response>;
}

export async function createApp(opts: {
  db?: Db;
  dataDir?: string;
  serverKey?: Uint8Array;
  clock?: Clock;
  logger?: Logger;
  quotas?: Quotas;
  publicBaseUrl?: string;
} = {}): Promise<App> {
  const db = opts.db ?? (await openDb(opts.dataDir));
  await migrate(db);
  const deps: Deps = {
    db,
    clock: opts.clock ?? { now: () => new Date() },
    serverKey: opts.serverKey ?? newServerKey(),
    mail: sandboxOutbox,
    logger: opts.logger ?? createLogger((l) => process.stdout.write(l + '\n')),
    quotas: opts.quotas ?? SERVER_QUOTAS,
    publicBaseUrl: opts.publicBaseUrl ?? 'http://127.0.0.1:3100',
  };
  const worker = createWorker(deps);
  return { deps, worker, handle: createApi(deps, worker) };
}
