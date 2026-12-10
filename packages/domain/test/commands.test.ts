import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import type { CommandEnvelope, CommandHandlers, PatchEntry } from '../src/index';
import { applyCommand, COMMAND_LEDGER_LIMIT, COMMAND_SCHEMA_VERSION, commandState, contentPatch, replaceDoc, revisionIdOf } from '../src/index';

/** Document jouet : compteur. Handlers purs. */
type Doc = { readonly n: number };
const H: CommandHandlers<Doc> = {
  add: (d, p) => (typeof p === 'number' && Number.isInteger(p) ? { ok: true, next: { n: d.n + p } } : { ok: false, code: 'payload', error: 'entier attendu' }),
  set_confirmed: (_d, p) => ({ ok: true, next: { n: Number(p) }, requiresConfirmation: ['valeur'] }),
};
const diff = (a: Doc, b: Doc): PatchEntry[] => (a.n === b.n ? [] : [{ path: 'n', op: 'replace' }]);
const env = (o: Partial<CommandEnvelope> & Pick<CommandEnvelope, 'commandId' | 'baseRevision'>): CommandEnvelope => ({
  schemaVersion: COMMAND_SCHEMA_VERSION, projectId: 'p1', actor: 'client', kind: 'add', payload: 1, confirmedFields: [], mode: 'commit', ...o,
});

describe('enveloppe de commande', () => {
  it('[L4-CMD-01][V7-05] commande hors révision : stale, rien appliqué, rebase explicite proposé (jamais automatique)', () => {
    let s = commandState('p1', { n: 0 });
    s = applyCommand(s, env({ commandId: 'c1', baseRevision: 0 }), H, diff).state;
    expect(s.revision).toBe(1);
    const r = applyCommand(s, env({ commandId: 'c2', baseRevision: 0, payload: 5 }), H, diff);
    expect(r.outcome.status).toBe('stale');
    expect(r.outcome.rebase).toEqual({ currentRevision: 1 });
    expect(r.outcome.diagnostics[0]?.code).toBe('stale_revision');
    expect(r.state).toBe(s);
    // Rebase explicite : même intention, rejouée sur la révision courante.
    const rb = applyCommand(s, env({ commandId: 'c2', baseRevision: 1, payload: 5 }), H, diff);
    expect(rb.outcome.status).toBe('accepted');
    expect(rb.state.doc.n).toBe(6);
    expect(rb.outcome.newRevision).toBe(2);
    // Après un remplacement hors commande (annuler), la commande préparée avant est périmée.
    const undone = replaceDoc(rb.state, { n: 1 });
    expect(applyCommand(undone, env({ commandId: 'c3', baseRevision: 2 }), H, diff).outcome.status).toBe('stale');
  });

  it('[L4-CMD-02][V7-06] commande dupliquée / rejouée : effet logique unique, résultat d’origine renvoyé', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 30 }), (repeats) => {
      let s = commandState('p1', { n: 0 });
      let expected = 0;
      repeats.forEach((k, i) => {
        const e = env({ commandId: `c${i}`, baseRevision: s.revision, payload: i + 1 });
        const first = applyCommand(s, e, H, diff);
        expected += i + 1;
        s = first.state;
        for (let j = 1; j < k; j++) {
          const again = applyCommand(s, e, H, diff);
          expect(again.state).toBe(s);
          expect(again.outcome.duplicate).toBe(true);
          expect(again.outcome.newRevision).toBe(first.outcome.newRevision);
          expect(again.outcome.traceId).toBe(first.outcome.traceId);
        }
      });
      expect(s.doc.n).toBe(expected);
      expect(s.revision).toBe(repeats.length);
    }));
  });

  it('[L4-CMD-03] réutilisation d’un identifiant pour une autre demande : refus explicite', () => {
    const s = applyCommand(commandState('p1', { n: 0 }), env({ commandId: 'c1', baseRevision: 0 }), H, diff).state;
    const r = applyCommand(s, env({ commandId: 'c1', baseRevision: 1, payload: 9 }), H, diff);
    expect(r.outcome.status).toBe('rejected');
    expect(r.outcome.diagnostics[0]?.code).toBe('command_id_reuse');
    expect(r.state).toBe(s);
  });

  it('[L4-CMD-04] aperçu sans mutation ; confirmation requise avant commit ; refus typés', () => {
    const s0 = commandState('p1', { n: 3 });
    const pv = applyCommand(s0, env({ commandId: 'p', baseRevision: 0, mode: 'preview', payload: 2 }), H, diff);
    expect(pv.outcome).toMatchObject({ status: 'accepted', committed: false, newRevision: null, patchPreview: [{ path: 'n', op: 'replace' }] });
    expect(pv.state).toBe(s0);
    const nc = applyCommand(s0, env({ commandId: 'k', baseRevision: 0, kind: 'set_confirmed', payload: 10 }), H, diff);
    expect(nc.outcome.status).toBe('needs_confirmation');
    expect(nc.outcome.confirmationRequired).toEqual(['valeur']);
    expect(nc.state).toBe(s0);
    const ok = applyCommand(s0, env({ commandId: 'k', baseRevision: 0, kind: 'set_confirmed', payload: 10, confirmedFields: ['valeur'] }), H, diff);
    expect(ok.state.doc.n).toBe(10);
    for (const [e, code] of [
      [env({ commandId: 'x', baseRevision: 0, kind: 'inconnue' }), 'unknown_kind'],
      [env({ commandId: 'x', baseRevision: 0, kind: 'toString' }), 'unknown_kind'],
      [env({ commandId: 'x', baseRevision: 0, payload: 'a' }), 'payload'],
      [env({ commandId: 'x', baseRevision: 0, projectId: 'p2' }), 'wrong_project'],
      [env({ commandId: '', baseRevision: 0 }), 'command_id'],
      [env({ commandId: 'x', baseRevision: -1 }), 'base_revision'],
      [{ ...env({ commandId: 'x', baseRevision: 0 }), schemaVersion: 2 as unknown as 1 }, 'schema_version'],
    ] as const) {
      const r = applyCommand(s0, e, H, diff);
      expect(r.outcome.status, code).toBe('rejected');
      expect(r.outcome.diagnostics[0]?.code).toBe(code);
      expect(r.state).toBe(s0);
    }
    // Sans effet : accepté sans consommer de révision.
    const z = applyCommand(s0, env({ commandId: 'z', baseRevision: 0, payload: 0 }), H, diff);
    expect(z.outcome).toMatchObject({ status: 'accepted', committed: false, newRevision: null });
    expect(z.state).toBe(s0);
  });

  it('[L4-CMD-05] registre d’idempotence borné (FIFO), révision toujours monotone', () => {
    let s = commandState('p1', { n: 0 });
    for (let i = 0; i < COMMAND_LEDGER_LIMIT + 5; i++) s = applyCommand(s, env({ commandId: `c${i}`, baseRevision: s.revision }), H, diff).state;
    expect(s.applied.size).toBe(COMMAND_LEDGER_LIMIT);
    expect(s.applied.has('c0')).toBe(false);
    expect(s.applied.has(`c${COMMAND_LEDGER_LIMIT + 4}`)).toBe(true);
    expect(s.revision).toBe(COMMAND_LEDGER_LIMIT + 5);
  });

  it('[L4-CMD-06] diff du contenu projet par identifiant stable ; identifiant de révision opaque', () => {
    const base = content('F01', ROOM_FIXTURES.F01_RECT);
    const frames = analyzeRoom(base.room).frames;
    const [a, b] = placeModules(frames, [{ id: 'mod-1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 }, { id: 'mod-2', variantId: 'gen-base-600', wall: 0, offsetMm: 600 }]);
    const c1 = withLayout(base, [a!, b!]);
    expect(contentPatch(c1, c1)).toEqual([]);
    const moved = withLayout(base, [a!, { ...b!, xMm: b!.xMm + 10 }]);
    expect(contentPatch(c1, moved)).toEqual([{ path: 'layout.modules[mod-2]', op: 'replace' }]);
    expect(contentPatch(c1, withLayout(base, [b!]))).toEqual([{ path: 'layout.modules[mod-1]', op: 'remove' }]);
    expect(contentPatch(withLayout(base, [a!]), c1)).toEqual([{ path: 'layout.modules[mod-2]', op: 'add' }]);
    expect(contentPatch(c1, { ...c1, name: 'autre' })).toEqual([{ path: 'name', op: 'replace' }]);
    expect(revisionIdOf('proj-1', 3, `sha256:${'ab'.repeat(32)}`)).toBe('proj-1@r3#abababababab');
  });
});
