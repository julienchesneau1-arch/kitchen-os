import { describe, expect, it } from 'vitest';
import { parseProjectContent } from '@kitchenos/domain';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { analyzeRoom, collidingModuleIds, evaluateProject } from '@kitchenos/rules';
import { footprint } from '@kitchenos/layout';
import type { Edit } from './studio-state';
import { addFree, addOnWall, centreOf, changeVariant, dropPose, flaggedModules, nextModuleId, nudge, removeModule, rotate, setDims, setOverhang, setPose, snapToWall } from './studio-state';

const AT = '2026-12-09T10:00:00.000Z';
const base = () => content('F01', ROOM_FIXTURES.F01_RECT);
const frames = analyzeRoom(ROOM_FIXTURES.F01_RECT).frames;
const ok = (e: Edit) => {
  if (!e.ok) throw new Error(e.error);
  const p = parseProjectContent(e.content);
  if (!p.ok) throw new Error(JSON.stringify(p.issues.slice(0, 3)));
  return e;
};
const results = (c: ReturnType<typeof base>, rule: string, id: string) => evaluateProject(c).results.filter((r) => r.ruleId === rule && r.subject.id === id);

describe('Studio — opérations d’édition pures (S05)', () => {
  it('[L3-UI-01][PRD-S05] ajout sur un mur : adossé, arrondi au mm, identifiant libre, contenu toujours valide', () => {
    const e = ok(addOnWall(base(), frames, 'gen-base-600', 0, 300, AT));
    const m = e.content.layout.modules[0]!;
    expect(e.id).toBe('mod-1');
    expect([m.xMm, m.yMm, m.rotationDeg]).toEqual([300, 0, 0]);
    expect(m.catalogRef?.variantId).toBe('gen-base-600');
    expect(results(e.content, 'R-LAY-001', 'mod-1')[0]?.status).toBe('PASS');
    const e2 = ok(addOnWall(e.content, frames, 'gen-base-600', 1, 0, AT));
    expect(e2.id).toBe('mod-2');
    expect(e2.content.layout.modules[1]!.rotationDeg).toBe(90);
    // Refus explicites : dépassement du mur, mur absent, variante inconnue, abscisse non entière.
    expect(addOnWall(base(), frames, 'gen-base-600', 0, 3500, AT)).toMatchObject({ ok: false });
    expect(addOnWall(base(), [null], 'gen-base-600', 0, 0, AT)).toMatchObject({ ok: false });
    expect(addOnWall(base(), frames, 'sku-inventé', 0, 0, AT)).toMatchObject({ ok: false });
    expect(addOnWall(base(), frames, 'gen-base-600', 0, 10.5, AT)).toMatchObject({ ok: false });
  });

  it('[L3-UI-02][PRD-S05][M02-08][V5-U07] déplacement et collision : le conflit est signalé, jamais corrigé en silence', () => {
    let c = ok(addOnWall(base(), frames, 'gen-base-600', 0, 0, AT)).content;
    c = ok(addOnWall(c, frames, 'gen-base-600', 0, 600, AT)).content;
    expect(collidingModuleIds(evaluateProject(c).results).size).toBe(0);
    const moved = ok(nudge(c, 'mod-2', -100, 0)).content;
    expect(moved.layout.modules[1]!.xMm).toBe(500);
    expect([...collidingModuleIds(evaluateProject(moved).results)]).toEqual(['mod-2']);
    // Sur le plan, les DEUX modules de la paire sont marqués en conflit (aucune collision cachée).
    const flags = flaggedModules(moved, evaluateProject(moved).results);
    expect([flags.get('mod-1'), flags.get('mod-2')]).toEqual(['FAIL', 'FAIL']);
    // La position demandée est conservée telle quelle (aucun auto-ajustement).
    expect(moved.layout.modules[1]!.xMm).toBe(500);
    // Hors pièce : FAIL R-LAY-001.
    const out = ok(setPose(c, 'mod-1', { yMm: -50 })).content;
    expect(results(out, 'R-LAY-001', 'mod-1')[0]?.status).toBe('FAIL');
    expect(setPose(c, 'mod-1', { xMm: Number.NaN })).toMatchObject({ ok: false });
    expect(nudge(c, 'absent', 1, 0)).toMatchObject({ ok: false });
  });

  it('[L3-UI-03][PRD-S05] rotation autour du centre d’emprise ; normalisation [0;360[ au centième', () => {
    const c = ok(addFree(base(), 'gen-island-1200', { x: 2000, y: 1500 }, 0, AT)).content;
    const before = centreOf(c.layout.modules[0]!);
    let r = c;
    for (let i = 0; i < 4; i++) r = ok(rotate(r, 'mod-1', 90)).content;
    const m = r.layout.modules[0]!;
    expect(m.rotationDeg).toBe(0);
    const after = centreOf(m);
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
    expect(ok(rotate(c, 'mod-1', -15.004)).content.layout.modules[0]!.rotationDeg).toBe(345);
  });

  it('[L3-UI-04][PRD-S05][T11] dimensions modifiées : acceptées mais signalées « à valider » (R-LAY-009), bornes de saisie', () => {
    const c = ok(addOnWall(base(), frames, 'gen-base-600', 0, 0, AT)).content;
    const d = ok(setDims(c, 'mod-1', { widthMm: 550 })).content;
    expect(d.layout.modules[0]!.widthMm).toBe(550);
    expect(d.layout.modules[0]!.front.spanToMm).toBe(550);
    const r = results(d, 'R-LAY-009', 'mod-1')[0]!;
    expect(r.status).toBe('UNKNOWN');
    expect(r.message).toMatch(/dimensions modifiées/);
    expect(setDims(c, 'mod-1', { widthMm: 0 })).toMatchObject({ ok: false });
    expect(setDims(c, 'mod-1', { heightMm: 720.5 })).toMatchObject({ ok: false });
  });

  it('[L3-UI-05][PRD-S05][M05-09] changement de variante : même identifiant et même pose ; variante absente refusée', () => {
    const c = ok(addOnWall(base(), frames, 'gen-base-600', 0, 900, AT)).content;
    const v = ok(changeVariant(c, 'mod-1', 'gen-sink-600', AT)).content.layout.modules[0]!;
    expect([v.id, v.xMm, v.yMm, v.rotationDeg, v.catalogRef?.variantId]).toEqual(['mod-1', 900, 0, 0, 'gen-sink-600']);
    expect(v.tags).toContain('sink');
    expect(changeVariant(c, 'mod-1', 'inconnue', AT)).toMatchObject({ ok: false });
  });

  it('[L3-UI-06][PRD-S05][V5-U07] suppression ; identifiant réutilisé seulement s’il est libre ; murs et ouvertures jamais touchés', () => {
    let c = ok(addOnWall(base(), frames, 'gen-base-600', 0, 0, AT)).content;
    c = ok(addOnWall(c, frames, 'gen-base-600', 0, 600, AT)).content;
    const d = ok(removeModule(c, 'mod-1')).content;
    expect(d.layout.modules.map((m) => m.id)).toEqual(['mod-2']);
    expect(nextModuleId(d)).toBe('mod-1');
    expect(d.room).toBe(c.room);
    expect(removeModule(d, 'mod-1')).toMatchObject({ ok: false });
  });

  it('[L3-UI-07][PRD-S05][V9-S01] aimantation : dos sur la face du mur le plus proche ; îlot jamais aimanté ; loin du mur = libre', () => {
    const v = { widthMm: 600, depthMm: 600, family: 'base' as const, rotationDeg: 37 };
    // Centre à 380 mm du mur 0 (adossé = 300) : aimanté, cap du mur, abscisse bornée au mur.
    expect(snapToWall(frames, v, { x: 1000, y: 380 })).toEqual({ xMm: 700, yMm: 0, rotationDeg: 0 });
    expect(snapToWall(frames, v, { x: -100, y: 380 })).toBeNull();
    expect(snapToWall(frames, { ...v, family: 'island' }, { x: 1000, y: 380 })).toBeNull();
    const free = dropPose(frames, v, { x: 2000, y: 1500 });
    expect(free.rotationDeg).toBe(37);
    const fp = footprint({ ...free, widthMm: 600, depthMm: 600 });
    const cx = fp.reduce((s, p) => s + p.x, 0) / 4;
    expect(Math.abs(cx - 2000)).toBeLessThanOrEqual(1);
  });

  it('[L3-UI-08][M03-03] débord du plan : inconnu par défaut → passages non certifiés ; connu → valeur provenancée', () => {
    const c = base();
    expect(c.layout.worktopOverhangMm.kind).toBe('unknown');
    const k = setOverhang(c, 20, AT);
    expect(k.layout.worktopOverhangMm).toMatchObject({ kind: 'known', value: 20 });
    expect(parseProjectContent(k).ok).toBe(true);
    const u = setOverhang(k, null, AT);
    expect(u.layout.worktopOverhangMm).toMatchObject({ kind: 'unknown', unknownReason: 'client_does_not_know' });
  });
});
