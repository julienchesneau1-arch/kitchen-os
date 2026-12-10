import { describe, expect, it } from 'vitest';
import { backup, createApp, latestMigration, migrate, MIGRATIONS, openDb, restore } from '../src/index';
import { harness, jpegWithExif, sampleContent } from './helpers';

describe('base PostgreSQL embarquée', () => {
  it('[L2-DB-01][PRD-SEC-02][PRD-ARC-02] montée de version 001 → 002 : données conservées, rejouable, empreinte vérifiée', async () => {
    const db = await openDb();
    try {
      expect(await migrate(db, { upTo: '001_core' })).toEqual({ applied: ['001_core'], alreadyApplied: [] });
      await db.exec(`insert into tenants values ('ten_1','personal',now());
        insert into projects (id, tenant_id, origin, status, revision, created_at, updated_at) values ('prj_1','ten_1','unknown','draft',1,now(),now());
        insert into revisions values ('prj_1',1,2,'{"name":"avant migration"}'::jsonb,'sha256:x',now());`);
      await expect(db.query('select 1 from files')).rejects.toThrow();
      const r = await migrate(db);
      expect(r).toEqual({ applied: ['002_sources_passports_sharing'], alreadyApplied: ['001_core'] });
      expect((await db.query<{ name: string }>(`select content->>'name' as name from revisions where project_id='prj_1'`)).rows[0]!.name).toBe('avant migration');
      expect((await db.query('select count(*) from files')).rows).toHaveLength(1);
      expect(await migrate(db)).toEqual({ applied: [], alreadyApplied: MIGRATIONS.map((m) => m.id) });
      const tampered = MIGRATIONS.map((m, i) => (i === 0 ? { ...m, sql: m.sql + '\n-- modifié' } : m));
      await expect(migrate(db, { migrations: tampered })).rejects.toThrow('migration_tampered: 001_core');
      await expect(migrate(db, { migrations: MIGRATIONS.slice(0, 1) })).rejects.toThrow('unknown_migration_in_db');
      expect(latestMigration()).toBe('002_sources_passports_sharing');
    } finally {
      await db.close();
    }
  });

  it('[L2-DB-02][PRD-API-03] révisions immuables au niveau base (déclencheur) ; statut et origine contraints', async () => {
    const h = await harness();
    try {
      const { id } = await h.createProject();
      await expect(h.app.deps.db.query(`update revisions set content='{}'::jsonb where project_id=$1`, [id])).rejects.toThrow(/immutable_row/);
      await expect(h.app.deps.db.query(`update projects set status='faisable' where id=$1`, [id])).rejects.toThrow();
      await expect(h.app.deps.db.query(`update projects set origin='scraping' where id=$1`, [id])).rejects.toThrow();
    } finally {
      await h.app.deps.db.close();
    }
  });

  it('[L2-DB-03][PRD-SEC-01][V6-T15] sauvegarde puis restauration dans une base neuve : projet, fichier, Passport et jeton restent valides', async () => {
    const h = await harness();
    let restored: Awaited<ReturnType<typeof restore>> | null = null;
    try {
      const { id, token } = await h.createProject();
      const up = await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/jpeg' });
      const file = ((await up.json()) as any).file;
      await h.call('POST', `/api/projects/${id}/passports`, { token, body: {} });
      await h.app.worker.drain();
      const dump = await backup(h.app.deps.db);
      expect(dump.size).toBeGreaterThan(1000);
      restored = await restore(dump);
      const app2 = await createApp({ db: restored, serverKey: new Uint8Array(32).fill(9), logger: { info() {}, warn() {}, error() {} } });
      const get = await app2.handle(new Request(`http://127.0.0.1/api/projects/${id}`, { headers: { authorization: `Bearer ${token}` } }));
      expect(get.status).toBe(200);
      expect(((await get.json()) as any).project.content.name).toBe(sampleContent().name);
      const f = await app2.handle(new Request(`http://127.0.0.1/api/projects/${id}/files/${file.fileId}`, { headers: { authorization: `Bearer ${token}` } }));
      expect(new Uint8Array(await f.arrayBuffer()).length).toBe(file.sizeBytes);
      const pp = await app2.handle(new Request(`http://127.0.0.1/api/projects/${id}/passports`, { headers: { authorization: `Bearer ${token}` } }));
      expect(((await pp.json()) as any).passports[0].status).toBe('ready');
    } finally {
      await h.app.deps.db.close();
      await restored?.close();
    }
  });
});
