import { describe, expect, it } from 'vitest';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { commitRevision, loadWorkspace, newWorkspace, saveDraft, STORAGE_KEY, trySaveDraft } from './workspace';
import type { KeyValueStorage } from './workspace';

class MemStorage implements KeyValueStorage {
  readonly m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
const AT = '2026-12-08T10:00:00.000Z';

describe('espace de travail local', () => {
  it('[L1-UI-02][V6-T06] sauvegarde puis restauration à l’identique', async () => {
    const st = new MemStorage();
    const ws = newWorkspace('p1', AT, content('F01', ROOM_FIXTURES.F01_RECT));
    const r = await commitRevision(st, ws, 0, ws.draft, AT);
    expect(r.status).toBe(200);
    const back = loadWorkspace(st);
    expect(back.status).toBe('ok');
    if (back.status === 'ok') {
      expect(back.workspace.revisions).toHaveLength(1);
      expect(back.workspace.draft).toEqual(ws.draft);
    }
  });

  it('[L1-UI-05][V9-S17] deux onglets : le second enregistrement obsolète → 409, rien d’écrasé', async () => {
    const st = new MemStorage();
    const ws = newWorkspace('p1', AT, content('F01', ROOM_FIXTURES.F01_RECT));
    st.setItem(STORAGE_KEY, JSON.stringify(ws));
    const tabA = await commitRevision(st, ws, 0, ws.draft, AT);
    expect(tabA.status).toBe(200);
    const tabB = await commitRevision(st, ws, 0, { ...ws.draft, name: 'onglet B' }, AT);
    expect(tabB).toEqual({ status: 409, currentRevision: 1 });
    const back = loadWorkspace(st);
    expect(back.status === 'ok' && back.workspace.revisions[0]!.content.name).toBe(ws.draft.name);
    // Brouillon de B sauvegardé sans perdre la révision de A.
    saveDraft(st, ws, { ...ws.draft, name: 'onglet B' });
    const again = loadWorkspace(st);
    expect(again.status === 'ok' && again.workspace.revisions).toHaveLength(1);
  });

  it('[L6-SAVE-01][V11-UX08] écriture du brouillon : stockage plein ou refusé → échec rapporté, brouillon gardé en mémoire, stockage intact', () => {
    const st = new MemStorage();
    const ws = newWorkspace('p1', AT, content('F01', ROOM_FIXTURES.F01_RECT));
    st.setItem(STORAGE_KEY, JSON.stringify(ws));
    const ok = trySaveDraft(st, ws, { ...ws.draft, name: 'modifié' });
    expect(ok.ok).toBe(true);
    const back = loadWorkspace(st);
    expect(back.status === 'ok' && back.workspace.draft.name).toBe('modifié');
    // Stockage plein (DOMException QuotaExceededError dans les navigateurs) : échec explicite, rien d'écrit.
    const quotaError = () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; };
    const full: KeyValueStorage = { getItem: (k) => st.getItem(k), removeItem: (k) => st.removeItem(k), setItem: quotaError };
    const snap = st.getItem(STORAGE_KEY);
    const ko = trySaveDraft(full, ws, { ...ws.draft, name: 'non enregistré' });
    expect(ko).toMatchObject({ ok: false, quota: true, error: 'stockage du navigateur plein' });
    expect(ko.ws.draft.name).toBe('non enregistré'); // l'édition reste en mémoire (affichée), jamais annulée en silence
    expect(st.getItem(STORAGE_KEY)).toBe(snap);
    // Autre refus (stockage désactivé) : motif conservé, pas de faux succès.
    const denied: KeyValueStorage = { ...full, setItem: () => { const e = new Error('access denied'); e.name = 'SecurityError'; throw e; } };
    expect(trySaveDraft(denied, ws, ws.draft)).toMatchObject({ ok: false, quota: false, error: 'SecurityError : access denied' });
  });

  it('[L1-UI-06][V6-T24] stockage corrompu détecté, jamais écrasé silencieusement', () => {
    const st = new MemStorage();
    st.setItem(STORAGE_KEY, '{pas du json');
    expect(loadWorkspace(st).status).toBe('corrupt');
    st.setItem(STORAGE_KEY, JSON.stringify({ format: 'kitchenos.workspace/1', projectId: 'p', revisions: [], draft: { schemaVersion: 99 } }));
    const r = loadWorkspace(st);
    expect(r.status).toBe('corrupt');
    expect(st.getItem(STORAGE_KEY)).toContain('"schemaVersion":99');
  });
});

describe('espace de travail local — migration vers le schéma courant', () => {
  it('[L2-MIG-03][PRD-ARC-02] un projet local L1 (schéma 1) est relu, migré EN MÉMOIRE et signalé ; découverte inconnue, rien d’inventé', async () => {
    const st = new MemStorage();
    const v3 = content('F01', ROOM_FIXTURES.F01_RECT);
    const { discovery: _d, sources: _s, layout: _l, ...rest } = v3;
    const v1 = { ...rest, schemaVersion: 1 };
    const stored = { format: 'kitchenos.workspace/1', projectId: 'p1', draft: v1, revisions: [{ revision: 1, createdAt: AT, checksum: 'sha256:origine', content: v1 }] };
    st.setItem(STORAGE_KEY, JSON.stringify(stored));
    const before = st.getItem(STORAGE_KEY);
    const r = loadWorkspace(st, AT);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.migration).toEqual({ from: 1, to: 3 });
    expect(r.workspace.draft.schemaVersion).toBe(3);
    expect(r.workspace.draft.layout.modules).toEqual([]);
    expect(r.workspace.draft.room).toEqual(v1.room);
    expect(r.workspace.draft.discovery.motivation).toMatchObject({ kind: 'unknown', unknownReason: 'not_yet_asked' });
    expect(r.workspace.revisions[0]).toMatchObject({ checksum: 'sha256:origine', migratedFromSchema: 1 });
    // Aucune écriture implicite : le stockage n'est modifié qu'au prochain enregistrement explicite.
    expect(st.getItem(STORAGE_KEY)).toBe(before);
  });

  it('[L2-MIG-04][L3-MIG-02] un nouveau projet local porte découverte, sources et implantation vides (schéma 3)', () => {
    const ws = newWorkspace('p', AT);
    expect(ws.draft.schemaVersion).toBe(3);
    expect(ws.draft.layout).toMatchObject({ modules: [], refusedProposals: [], worktopOverhangMm: { kind: 'unknown' } });
    expect(ws.draft.sources).toEqual({ files: [], inspirations: [] });
    expect(ws.draft.discovery.preferences).toEqual([]);
  });
});
