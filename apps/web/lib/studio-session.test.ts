import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { canonicalJson, parseProjectContent } from '@kitchenos/domain';
import type { ProjectContent } from '@kitchenos/domain';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { HISTORY_LIMIT } from './history';
import type { StudioSession } from './studio-session';
import { envelope, initSession, outcomeText, studioReducer, touchedModule } from './studio-session';

const AT = '2026-12-10T10:00:00.000Z';
const base = (): ProjectContent => content('F01', ROOM_FIXTURES.F01_RECT);
let seq = 0;
const cmd = (s: StudioSession, kind: string, payload: unknown, label = 'Op', opts: Parameters<typeof envelope>[4] = {}) =>
  studioReducer(s, { type: 'command', label, envelope: envelope(s, `cmd-${++seq}`, kind, payload, opts) });
const ids = (s: StudioSession) => s.cmd.doc.layout.modules.map((m) => m.id);

describe('session Studio : commandes + historique', () => {
  it('[L4-STU-01][V5-U07] ajouter, déplacer, pivoter, retirer puis annuler/rétablir chaque geste', () => {
    let s = initSession('p1', base());
    const c0 = s.cmd.doc;
    s = cmd(s, 'module.add_on_wall', { variantId: 'gen-base-600', wallIndex: 0, offsetMm: 0, at: AT }, 'Ajout');
    expect(s.last && outcomeText(s.last.label, s.last.outcome)).toBe('Ajout : fait.');
    expect(s.last && touchedModule(s.last.outcome, null)).toBe('mod-1');
    s = cmd(s, 'module.nudge', { id: 'mod-1', dx: 100, dy: 0 });
    s = cmd(s, 'module.rotate', { id: 'mod-1', deltaDeg: 90 });
    const rotated = s.cmd.doc;
    s = cmd(s, 'module.remove', { id: 'mod-1' });
    expect(ids(s)).toEqual([]);
    s = studioReducer(s, { type: 'undo' });
    expect(s.cmd.doc).toBe(rotated);
    for (let i = 0; i < 3; i++) s = studioReducer(s, { type: 'undo' });
    expect(s.cmd.doc).toBe(c0);
    expect(studioReducer(s, { type: 'undo' })).toBe(s); // rien à annuler : état inchangé
    for (let i = 0; i < 4; i++) s = studioReducer(s, { type: 'redo' });
    expect(ids(s)).toEqual([]);
    expect(studioReducer(s, { type: 'redo' })).toBe(s);
  });

  it('[L4-STU-02][V9-S07] 100 commandes puis 100 annuler / 100 rétablir : état canonique restauré, contenu valide', () => {
    const op = fc.oneof(
      fc.record({ k: fc.constant('add'), off: fc.integer({ min: 0, max: 3400 }), w: fc.integer({ min: 0, max: 3 }) }),
      fc.record({ k: fc.constant('nudge'), dx: fc.integer({ min: -300, max: 300 }), dy: fc.integer({ min: -300, max: 300 }) }),
      fc.record({ k: fc.constant('rotate'), d: fc.constantFrom(90, -90, 45) }),
      fc.record({ k: fc.constant('remove') }),
      fc.record({ k: fc.constant('pose'), x: fc.integer({ min: 0, max: 4000 }), y: fc.integer({ min: 0, max: 3000 }) }),
    );
    fc.assert(fc.property(fc.array(op, { minLength: 100, maxLength: 100 }), (ops) => {
      let s = initSession('p1', base());
      const states: string[] = [canonicalJson(s.cmd.doc)];
      for (const o of ops) {
        const target = s.cmd.doc.layout.modules[0]?.id ?? 'absent';
        const before = s.cmd.revision;
        if (o.k === 'add') s = cmd(s, 'module.add_on_wall', { variantId: 'gen-base-600', wallIndex: o.w, offsetMm: o.off, at: AT });
        else if (o.k === 'nudge') s = cmd(s, 'module.nudge', { id: target, dx: o.dx, dy: o.dy });
        else if (o.k === 'rotate') s = cmd(s, 'module.rotate', { id: target, deltaDeg: o.d });
        else if (o.k === 'remove') s = cmd(s, 'module.remove', { id: target });
        else s = cmd(s, 'module.set_pose', { id: target, xMm: o.x, yMm: o.y });
        if (s.cmd.revision !== before) states.push(canonicalJson(s.cmd.doc));
      }
      const final = canonicalJson(s.cmd.doc);
      const kept = Math.min(states.length - 1, HISTORY_LIMIT);
      for (let i = 0; i < 100; i++) s = studioReducer(s, { type: 'undo' });
      expect(canonicalJson(s.cmd.doc)).toBe(states[states.length - 1 - kept]);
      expect(parseProjectContent(s.cmd.doc).ok).toBe(true);
      for (let i = 0; i < 100; i++) s = studioReducer(s, { type: 'redo' });
      expect(canonicalJson(s.cmd.doc)).toBe(final);
    }), { numRuns: 25 });
  });

  it('[L4-STU-03][V7-06] commande rejouée (même commandId) : un seul module, une seule entrée, un seul annuler', () => {
    let s = initSession('p1', base());
    const e = envelope(s, 'cmd-dup', 'module.add_on_wall', { variantId: 'gen-base-600', wallIndex: 0, offsetMm: 0, at: AT });
    s = studioReducer(s, { type: 'command', envelope: e, label: 'Ajout' });
    const after = s;
    s = studioReducer(s, { type: 'command', envelope: e, label: 'Ajout' });
    expect(s.cmd).toBe(after.cmd);
    expect(s.history).toBe(after.history);
    expect(s.last?.outcome.duplicate).toBe(true);
    expect(ids(s)).toEqual(['mod-1']);
    s = studioReducer(s, { type: 'undo' });
    expect(ids(s)).toEqual([]);
    expect(s.history.past).toHaveLength(0);
  });

  it('[L4-STU-04][V7-05] commande préparée avant un annuler : périmée, rien appliqué, message explicite', () => {
    let s = initSession('p1', base());
    s = cmd(s, 'module.add_on_wall', { variantId: 'gen-base-600', wallIndex: 0, offsetMm: 0, at: AT });
    const prepared = envelope(s, 'cmd-late', 'module.nudge', { id: 'mod-1', dx: 10, dy: 0 });
    s = studioReducer(s, { type: 'undo' });
    const doc = s.cmd.doc;
    s = studioReducer(s, { type: 'command', envelope: prepared, label: 'Déplacement' });
    expect(s.last?.outcome.status).toBe('stale');
    expect(s.cmd.doc).toBe(doc);
    expect(outcomeText('Déplacement', s.last!.outcome)).toMatch(/^Déplacement non appliqué : .*relancez explicitement/);
  });

  it('[L4-STU-05][V9-S06] saisie millimétrique prioritaire : la position exacte n’est jamais aimantée', () => {
    let s = initSession('p1', base());
    s = cmd(s, 'module.add_free', { variantId: 'gen-base-600', x: 2000, y: 1500, rotationDeg: 0, at: AT });
    s = cmd(s, 'module.set_pose', { id: 'mod-1', xMm: 13, yMm: 7 }); // à 7 mm du mur 1 : conservé tel quel
    expect(s.cmd.doc.layout.modules[0]).toMatchObject({ xMm: 13, yMm: 7, rotationDeg: 0 });
  });

  it('[L4-STU-06] proposition assistée : confirmation exigée, implantation seule modifiable', () => {
    const s0 = initSession('p1', base());
    const added = cmd(s0, 'module.add_on_wall', { variantId: 'gen-base-600', wallIndex: 0, offsetMm: 0, at: AT }).cmd.doc;
    const proposal = { content: added };
    const pending = cmd(s0, 'assistant.apply', proposal, 'Proposition', { actor: 'assistant' });
    expect(pending.last?.outcome.status).toBe('needs_confirmation');
    expect(pending.cmd.doc).toBe(s0.cmd.doc);
    const ok = cmd(s0, 'assistant.apply', proposal, 'Proposition', { actor: 'assistant', confirmedFields: ['proposal'] });
    expect(ids(ok)).toEqual(['mod-1']);
    const sneaky = { content: { ...added, room: { ...added.room, name: 'autre' } } };
    const r = cmd(s0, 'assistant.apply', sneaky, 'Proposition', { actor: 'assistant', confirmedFields: ['proposal'] });
    expect(r.last?.outcome).toMatchObject({ status: 'rejected', diagnostics: [{ code: 'scope' }] });
    // Charges utiles invalides : refus typés, jamais d'exception.
    for (const [k, p] of [['module.nudge', { id: 'mod-1' }], ['module.set_pose', { id: 'x', xMm: 'a' }], ['layout.set_overhang', { value: -1, at: AT }], ['module.add_on_wall', null]] as const) {
      expect(cmd(s0, k, p).last?.outcome.status, k).toBe('rejected');
    }
  });
});
