import { describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { buildW0Dossier, crc32, pngText, pngWithText, verifyW0Zip, zipRead, zipStore } from '../src/index';

const AT = '2026-12-10T12:00:00.000Z';

/** PNG 2×1 valide construit à la main (signature, IHDR, IDAT zlib, IEND). */
function tinyPng(): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const body = new Uint8Array([...Buffer.from(type, 'ascii'), ...data]);
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(body, 4);
    dv.setUint32(8 + data.length, crc32(body));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, 2); dv.setUint32(4, 1); ihdr[8] = 8; ihdr[9] = 2;
  const idat = deflateSync(Buffer.from([0, 200, 180, 150, 30, 30, 30]));
  return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', ihdr), ...chunk('IDAT', idat), ...chunk('IEND', new Uint8Array())]);
}

function project() {
  const base = content('F01', ROOM_FIXTURES.F01_RECT);
  const frames = analyzeRoom(base.room).frames;
  return withLayout(base, placeModules(frames, [
    { id: 'mod-1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
    { id: 'mod-2', variantId: 'gen-base-600-drawers', wall: 0, offsetMm: 600 },
  ]));
}

describe('dossier W0', () => {
  it('[L4-W0-01][V10-C09][V9-S14][V6-T05] même révision et même scène inscrites dans les 5 fichiers + manifeste ; empreintes vérifiées', async () => {
    const d = await buildW0Dossier({ projectId: 'proj-w0', revision: 3, content: project(), generatedAt: AT, view3dPng: tinyPng() });
    expect(d.manifest.kind).toBe('implantation');
    expect(d.manifest.revisionId).toMatch(/^proj-w0@r3#[0-9a-f]{12}$/);
    expect(d.manifest.files.map((f) => f.role)).toEqual(['pdf', 'plan_svg', 'view_3d_png', 'bom_csv', 'project_json']);
    expect(d.manifest.sceneDigest).toBe(d.snapshot.layout.sceneDigest);
    const v = await verifyW0Zip(d.zip);
    expect(v).toMatchObject({ ok: true });
    // Lecture indépendante des entrées : chaque fichier porte la révision.
    const entries = zipRead(d.zip);
    expect(entries.map((e) => e.name)).toEqual(d.files.map((f) => `${d.folder}/${f.name}`));
    const text = (suffix: string) => new TextDecoder().decode(entries.find((e) => e.name.endsWith(suffix))!.bytes);
    expect(text('.svg')).toContain(`data-revision-id="${d.manifest.revisionId}"`);
    expect(JSON.parse(text('.kitchenos.json'))).toMatchObject({ format: 'kitchenos.project/1', revisionId: d.manifest.revisionId, compatibility: { winner: 'NON_COMPATIBLE' } });
    const csv = text('.csv').replace(/^﻿/, '').trim().split('\r\n');
    expect(csv).toHaveLength(1 + 2 + 1);
    expect(csv.slice(1).every((r) => r.startsWith(`${d.manifest.revisionId};`))).toBe(true);
    expect(pngText(entries.find((e) => e.name.endsWith('.png'))!.bytes)).toMatchObject({ 'kitchenos:revisionId': d.manifest.revisionId, 'kitchenos:sceneDigest': d.manifest.sceneDigest });
  });

  it('[L4-W0-02][V9-S14] honnêteté : non compatible Winner, W1 NOT_VERIFIED, ni prix ni référence fabricant, inconnues listées', async () => {
    const d = await buildW0Dossier({ projectId: 'proj-w0', revision: 1, content: project(), generatedAt: AT, view3dPng: null, view3dUnavailableReason: 'WebGL indisponible' });
    expect(d.manifest.compatibility.winner).toBe('NON_COMPATIBLE');
    expect(d.manifest.targets[0]).toMatchObject({ status: 'NOT_VERIFIED' });
    expect(d.manifest.targets.slice(1).every((t) => t.status === 'HOLD')).toBe(true);
    expect(d.files.some((f) => /winner/i.test(f.name))).toBe(false);
    expect(d.manifest.omitted).toContainEqual({ role: 'view_3d_png', reason: 'WebGL indisponible' });
    expect(d.manifest.mapping.find((m) => m.concept === 'Vue 3D')?.status).toBe('OMITTED');
    expect(d.manifest.mapping.find((m) => m.concept === 'Prix')?.status).toBe('UNSUPPORTED');
    expect(d.manifest.mapping.find((m) => m.concept === 'Plan de travail (débord)')?.status).toBe('UNKNOWN');
    const csv = new TextDecoder().decode(d.files.find((f) => f.name.endsWith('.csv'))!.bytes);
    expect(csv).not.toMatch(/€|\bprix\b|\bprice\b|\bEUR\b|\btarif/i);
    expect(csv).toContain('NON_ATTRIBUEE');
    expect(csv).toMatch(/plan-de-travail;worktop;[^\r\n]*;INCONNU;/); // débord inconnu : jamais 0
    for (const f of d.files.filter((x) => !x.name.endsWith('.pdf'))) expect(new TextDecoder().decode(f.bytes), f.name).not.toContain('€');
    expect(d.manifest.champsManquants.length).toBeGreaterThan(0);
    expect(d.manifest.mapping.map((m) => m.status).every((s) => ['EXACT', 'APPROXIMATE', 'OMITTED', 'UNSUPPORTED', 'UNKNOWN'].includes(s))).toBe(true);
  });

  it('[L4-W0-03][V9-S14] relevé non fermé : dossier découverte sans plan ni vue (aucun faux plan)', async () => {
    const d = await buildW0Dossier({ projectId: 'proj-w0', revision: 2, content: content('F09', ROOM_FIXTURES.F09_INCOMPLETE), generatedAt: AT, view3dPng: tinyPng() });
    expect(d.manifest.kind).toBe('decouverte');
    expect(d.manifest.files.map((f) => f.role)).toEqual(['pdf', 'project_json']);
    expect(d.manifest.omitted.map((o) => o.role).sort()).toEqual(['bom_csv', 'plan_svg', 'view_3d_png']);
    expect(await verifyW0Zip(d.zip)).toMatchObject({ ok: true });
  });

  it('[L4-W0-04] déterminisme et détection d’altération', async () => {
    const a = await buildW0Dossier({ projectId: 'proj-w0', revision: 3, content: project(), generatedAt: AT, view3dPng: tinyPng() });
    const b = await buildW0Dossier({ projectId: 'proj-w0', revision: 3, content: project(), generatedAt: AT, view3dPng: tinyPng() });
    expect(Buffer.from(b.zip).equals(Buffer.from(a.zip))).toBe(true);
    // Fichier modifié, manifeste d'origine conservé : empreinte différente détectée.
    const entries = zipRead(a.zip).map((e) => (e.name.endsWith('.csv') ? { ...e, bytes: new TextEncoder().encode(new TextDecoder().decode(e.bytes).replace('mod-2', 'mod-9')) } : e));
    const v = await verifyW0Zip(zipStore(entries));
    expect(v.ok).toBe(false);
    expect(!v.ok && v.errors.join(' ')).toMatch(/nomenclature-r3\.csv : empreinte différente/);
    // Octet corrompu : CRC refusé à la lecture.
    const broken = a.zip.slice();
    broken[200] = broken[200]! ^ 0xff;
    expect((await verifyW0Zip(broken)).ok).toBe(false);
    expect(() => zipStore([{ name: '../x', bytes: new Uint8Array() }])).toThrow();
    expect(() => pngWithText(new Uint8Array([1, 2, 3]), [])).toThrow();
  });
});
