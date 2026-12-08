/**
 * Tâches asynchrones simples (PRD ARC-03) : rendu de Passport, dépôt d'e-mail bac à sable.
 * File en base (table `jobs`), exécution en processus, une tâche à la fois, au plus 3 tentatives.
 */
import type { Deps } from './service';
import { renderPassportJob, sendShareMailJob } from './service';

export const MAX_ATTEMPTS = 3;

export interface Worker {
  /** Planifie un passage (non bloquant). */
  kick(): void;
  /** Traite toutes les tâches en attente ; renvoie le nombre traité. */
  drain(): Promise<number>;
}

export function createWorker(deps: Deps): Worker {
  // Exécution sérialisée : chaque passage attend la fin du précédent (jamais deux tâches en parallèle).
  let chain: Promise<unknown> = Promise.resolve();
  const runOnce = async (): Promise<number> => {
    let n = 0;
    for (;;) {
      const job = (
        await deps.db.query<{ id: string; kind: 'render_passport' | 'send_mail'; ref_id: string; attempts: number }>(
          `update jobs set status='running', attempts=attempts+1, updated_at=$1
           where id = (select id from jobs where status='queued' order by created_at, id limit 1)
           returning id, kind, ref_id, attempts`,
          [deps.clock.now().toISOString()],
        )
      ).rows[0];
      if (!job) return n;
      n++;
      try {
        if (job.kind === 'render_passport') await renderPassportJob(deps, job.ref_id);
        else await sendShareMailJob(deps, job.ref_id);
        await deps.db.query(`update jobs set status='done', updated_at=$2 where id=$1`, [job.id, deps.clock.now().toISOString()]);
        deps.logger.info('job_done', { job: job.id, kind: job.kind });
      } catch (e) {
        const code = e instanceof Error ? e.name : 'error';
        const retry = job.attempts < MAX_ATTEMPTS;
        await deps.db.query(`update jobs set status=$2, last_error=$3, updated_at=$4 where id=$1`, [job.id, retry ? 'queued' : 'failed', code, deps.clock.now().toISOString()]);
        if (!retry && job.kind === 'render_passport') {
          await deps.db.query(`update passports set status='failed', error=$2 where id=$1`, [job.ref_id, code]);
        }
        deps.logger.error('job_failed', { job: job.id, kind: job.kind, attempts: job.attempts, code });
      }
    }
  };
  const drain = (): Promise<number> => {
    const p = chain.then(runOnce);
    chain = p.catch(() => 0);
    return p;
  };
  return {
    kick: () => {
      setImmediate(() => {
        drain().catch((e) => deps.logger.error('worker_crash', { code: e instanceof Error ? e.name : 'error' }));
      });
    },
    drain,
  };
}
