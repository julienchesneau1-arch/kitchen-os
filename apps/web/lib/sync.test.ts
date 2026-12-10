/** Synchronisation brouillon → serveur : idempotence, hors ligne, conflit (PRD SEC-03, UX-01, API-03). API simulée en mémoire (test uniquement). */
import { describe, expect, it } from 'vitest';
import type { ProjectContent } from '@kitchenos/domain';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import type { ApiResult, ProjectView } from './api-client';
import { loadSession, originFromQuery, parseResumeFragment, parseShareFragment } from './session';
import type { SyncDeps } from './sync';
import { retryPending, syncNow, syncState } from './sync';
import type { KeyValueStorage } from './workspace';

class MemStorage implements KeyValueStorage {
  readonly m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
const AT = '2026-12-08T10:00:00.000Z';
const ORIGIN = { origin: 'kitchenos_acquisition' as const, originRef: null };

/** Faux serveur (FAKE, tests uniquement) : révision, clés d'idempotence rejouées, panne réseau commandée. */
function fakeServer() {
  let revision = 0;
  let head: ProjectContent | null = null;
  const seen = new Map<string, ApiResult<unknown>>();
  const calls: { op: string; idem: string }[] = [];
  let offline = false;
  let loseResponse = false;
  const view = (): ProjectView => ({ id: 'prj_1', origin: 'kitchenos_acquisition', originRef: null, status: 'draft', revision, createdAt: AT, updatedAt: AT, contentChecksum: `sha256:${revision}`, content: head! });
  const exec = <T>(op: string, idem: string, f: () => ApiResult<T>): ApiResult<T> => {
    if (offline) return { ok: false, status: 0, error: 'network' };
    calls.push({ op, idem });
    const prev = seen.get(idem);
    const res = prev ? ({ ...prev, replayed: true } as ApiResult<T>) : f();
    seen.set(idem, res);
    if (loseResponse) {
      loseResponse = false;
      return { ok: false, status: 0, error: 'network' };
    }
    return res;
  };
  const api: SyncDeps['api'] = {
    createProject: async (c, _o, idem) => exec('create', idem, () => {
      revision = 1;
      head = c;
      return { ok: true, status: 201, replayed: false, body: { project: view(), ownerToken: 'kos_o_xxxxxxxxxxxxxxxxxxxxxxxx', resumePath: '/reprendre/#k=…' } };
    }),
    commitRevision: async (_t, _id, expected, c, idem) => exec('commit', idem, () => {
      if (expected !== revision) return { ok: false, status: 409, error: 'stale_revision', detail: { currentRevision: revision } };
      revision += 1;
      head = c;
      return { ok: true, status: 200, replayed: false, body: { project: view() } };
    }),
    getProject: async () => ({ ok: true, status: 200, replayed: false, body: { project: view() } }),
  };
  return {
    api, calls,
    set offline(v: boolean) { offline = v; },
    loseNextResponse() { loseResponse = true; },
    bumpElsewhere(c: ProjectContent) { revision += 1; head = c; },
    get revision() { return revision; },
  };
}

let n = 0;
const deps = (srv: ReturnType<typeof fakeServer>, st: KeyValueStorage): SyncDeps => ({ api: srv.api, storage: st, now: () => AT, newKey: () => `idk-test-${++n}` });
const draft = content('F01', ROOM_FIXTURES.F01_RECT);

describe('synchronisation', () => {
  it('[L2-SYNC-01][PRD-SEC-03] création puis modification : une révision serveur par envoi, état « à jour » ensuite', async () => {
    const st = new MemStorage(); const srv = fakeServer();
    const a = await syncNow(deps(srv, st), { projectId: 'local-1', draft }, ORIGIN);
    expect(a.kind).toBe('synced');
    expect(syncState(loadSession(st), 'local-1', draft)).toBe('synced');
    const edited = { ...draft, name: 'Cuisine modifiée' };
    expect(syncState(loadSession(st), 'local-1', edited)).toBe('dirty');
    const b = await syncNow(deps(srv, st), { projectId: 'local-1', draft: edited }, ORIGIN);
    expect(b.kind).toBe('synced');
    expect(srv.revision).toBe(2);
    expect((await syncNow(deps(srv, st), { projectId: 'local-1', draft: edited }, ORIGIN)).kind).toBe('unchanged');
  });

  it('[L2-SYNC-02][PRD-SEC-03][PRD-API-03][V7-14] hors ligne : opération en attente, rejouée au retour du réseau avec la MÊME clé, sans doublon', async () => {
    const st = new MemStorage(); const srv = fakeServer();
    await syncNow(deps(srv, st), { projectId: 'l', draft }, ORIGIN);
    srv.offline = true;
    const edited = { ...draft, name: 'hors ligne' };
    const o = await syncNow(deps(srv, st), { projectId: 'l', draft: edited }, ORIGIN);
    expect(o.kind).toBe('offline');
    const pending = loadSession(st)!.pending!;
    expect(pending).toMatchObject({ kind: 'commit', expectedRevision: 1 });
    expect(syncState(loadSession(st), 'l', edited)).toBe('pending');
    srv.offline = false;
    const r = await retryPending(deps(srv, st));
    expect(r?.kind).toBe('synced');
    expect(srv.calls.filter((c) => c.op === 'commit').map((c) => c.idem)).toEqual([pending.idem]);
    expect(srv.revision).toBe(2);
  });

  it('[L2-SYNC-03][PRD-API-03][V6-T09] réponse perdue après exécution : le rejeu renvoie la réponse mémorisée, aucune seconde révision', async () => {
    const st = new MemStorage(); const srv = fakeServer();
    await syncNow(deps(srv, st), { projectId: 'l', draft }, ORIGIN);
    srv.loseNextResponse();
    const edited = { ...draft, name: 'réponse perdue' };
    expect((await syncNow(deps(srv, st), { projectId: 'l', draft: edited }, ORIGIN)).kind).toBe('offline');
    expect(srv.revision).toBe(2);
    const r = await retryPending(deps(srv, st));
    expect(r?.kind).toBe('synced');
    expect(srv.revision).toBe(2);
  });

  it('[L2-SYNC-04][PRD-UX-01][PRD-API-14][V6-T06][V7-14][V9-S17] conflit 409 : signalé, rien écrasé ; écrasement uniquement sur choix explicite', async () => {
    const st = new MemStorage(); const srv = fakeServer();
    await syncNow(deps(srv, st), { projectId: 'l', draft }, ORIGIN);
    srv.bumpElsewhere({ ...draft, name: 'autre onglet' });
    const mine = { ...draft, name: 'le mien' };
    const c = await syncNow(deps(srv, st), { projectId: 'l', draft: mine }, ORIGIN);
    expect(c).toMatchObject({ kind: 'conflict', currentRevision: 2 });
    expect(srv.revision).toBe(2);
    const forced = await syncNow(deps(srv, st), { projectId: 'l', draft: mine }, ORIGIN, { force: { currentRevision: 2 } });
    expect(forced.kind).toBe('synced');
    expect(srv.revision).toBe(3);
  });

  it('[L2-SYNC-05] un autre brouillon local n’est jamais envoyé sur le projet serveur lié', async () => {
    const st = new MemStorage(); const srv = fakeServer();
    await syncNow(deps(srv, st), { projectId: 'l', draft }, ORIGIN);
    expect((await syncNow(deps(srv, st), { projectId: 'autre', draft }, ORIGIN)).kind).toBe('foreign_project');
    expect(srv.revision).toBe(1);
  });

  it('[L2-SESS-01][PRD-S01] lien partenaire, lien de reprise et lien de partage : formats stricts', () => {
    expect(originFromQuery('?source=partenaire&ref=CUIS-42')).toEqual({ origin: 'partner_link', originRef: 'CUIS-42' });
    expect(originFromQuery('?source=partenaire&ref=<script>')).toEqual({ origin: 'partner_link', originRef: null });
    expect(originFromQuery('?utm_source=x')).toBeNull();
    const tok = `kos_o_${'a'.repeat(43)}`;
    expect(parseResumeFragment(`#k=prj_123e4567-e89b-12d3-a456-426614174000.${tok}`)).toEqual({ projectId: 'prj_123e4567-e89b-12d3-a456-426614174000', ownerToken: tok });
    expect(parseResumeFragment('#k=prj_1.kos_s_short')).toBeNull();
    expect(parseShareFragment(`#t=kos_s_${'b'.repeat(43)}`)).toBe(`kos_s_${'b'.repeat(43)}`);
    expect(parseShareFragment(`#t=${tok}`)).toBeNull();
  });
});

describe('synchronisation — deux onglets', () => {
  it('[L2-SYNC-06][PRD-UX-01] onglet B (base périmée) ne peut pas écraser la révision de l’onglet A : 409 explicite', async () => {
    const st = new MemStorage(); const srv = fakeServer();
    const created = await syncNow(deps(srv, st), { projectId: 'l', draft, baseRevision: null }, ORIGIN);
    expect(created.kind).toBe('synced');
    // Les deux onglets partent de la révision 1. A synchronise d'abord.
    const a = await syncNow(deps(srv, st), { projectId: 'l', draft: { ...draft, name: 'A' }, baseRevision: 1 }, ORIGIN);
    expect(a.kind).toBe('synced');
    const b = await syncNow(deps(srv, st), { projectId: 'l', draft: { ...draft, name: 'B' }, baseRevision: 1 }, ORIGIN);
    expect(b).toMatchObject({ kind: 'conflict', currentRevision: 2 });
    expect(srv.revision).toBe(2);
    // Onglet ouvert avant la création du projet serveur (base inconnue) : conflit, jamais d'envoi aveugle.
    expect((await syncNow(deps(srv, st), { projectId: 'l', draft: { ...draft, name: 'C' }, baseRevision: null }, ORIGIN)).kind).toBe('conflict');
  });

  it('[L2-SYNC-07][PRD-SEC-03] rejeu d’une opération en attente issue de notre base : la base avance, pas de faux conflit', async () => {
    const st = new MemStorage(); const srv = fakeServer();
    await syncNow(deps(srv, st), { projectId: 'l', draft, baseRevision: null }, ORIGIN);
    srv.offline = true;
    expect((await syncNow(deps(srv, st), { projectId: 'l', draft: { ...draft, name: 'v2' }, baseRevision: 1 }, ORIGIN)).kind).toBe('offline');
    srv.offline = false;
    // L'utilisateur a continué à modifier : l'envoi rejoue d'abord l'opération en attente (base 1 → 2), puis envoie v3 sur la base 2.
    const r = await syncNow(deps(srv, st), { projectId: 'l', draft: { ...draft, name: 'v3' }, baseRevision: 1 }, ORIGIN);
    expect(r.kind).toBe('synced');
    expect(srv.revision).toBe(3);
  });
});
