import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contentChecksum, emptySources } from '@kitchenos/domain';
import type { ProjectContent } from '@kitchenos/domain';
import { verifyJsonExport } from '@kitchenos/passport';
import type { PassportExport } from '@kitchenos/passport';
import { deriveStatus } from '../src/index';
import { blankContent, CONSENT, harness, jpegWithExif, key, pdfBytes, pngWithText, sampleContent } from './helpers';
import type { Harness } from './helpers';

let h: Harness;
beforeAll(async () => {
  h = await harness();
});
afterAll(async () => {
  await h.app.deps.db.close();
});

async function readyPassport(id: string, token: string): Promise<string> {
  const r = await h.call('POST', `/api/projects/${id}/passports`, { token, body: {} });
  expect(r.status).toBe(202);
  const pid = ((await r.json()) as any).passport.passportId as string;
  await h.app.worker.drain();
  return pid;
}

async function share(id: string, token: string, pid: string, extra: Record<string, unknown> = {}) {
  return h.call('POST', `/api/projects/${id}/share-grants`, { token, body: { passportId: pid, recipientEmail: 'cuisiniste.fictif@example.org', consent: await CONSENT(), ...extra } });
}

describe('projets et révisions', () => {
  it('[L2-API-01][PRD-API-01][PRD-P-01][PRD-PAR-A2][V5-U11] création sans compte → 201, jeton propriétaire, lien de reprise (jeton dans le fragment)', async () => {
    const { res, body, token, id } = await h.createProject();
    expect(res.status).toBe(201);
    expect(token).toMatch(/^kos_o_[A-Za-z0-9_-]{43}$/);
    expect(body.resumePath).toBe(`/reprendre/#k=${id}.${token}`);
    expect(body.project).toMatchObject({ revision: 1, status: 'draft', origin: 'kitchenos_acquisition' });
    const get = await h.call('GET', `/api/projects/${id}`, { token });
    expect(get.status).toBe(200);
    expect(((await get.json()) as any).project.content.name).toBe(sampleContent().name);
    // Le jeton n'est jamais stocké en clair.
    const raw = JSON.stringify((await h.app.deps.db.query('select * from credentials')).rows);
    expect(raw).not.toContain(token);
  });

  it('[L2-API-02][PRD-API-02][PRD-SEC-07][V6-T08][V7-24] autorisation par objet : sans jeton 401, jeton d’un autre tenant 403, absent 404', async () => {
    const a = await h.createProject();
    const b = await h.createProject();
    expect((await h.call('GET', `/api/projects/${a.id}`)).status).toBe(401);
    expect((await h.call('GET', `/api/projects/${a.id}`, { token: 'kos_o_' + 'x'.repeat(43) })).status).toBe(401);
    expect((await h.call('GET', `/api/projects/${a.id}`, { token: b.token })).status).toBe(403);
    expect((await h.call('PATCH', `/api/projects/${a.id}/revisions`, { token: b.token, body: { expectedRevision: 1, content: sampleContent() } })).status).toBe(403);
    expect((await h.call('GET', `/api/projects/prj_inexistant`, { token: b.token })).status).toBe(404);
    // Un jeton de partage ne vaut pas jeton propriétaire.
    expect((await h.call('GET', `/api/projects/${a.id}`, { token: 'kos_s_' + 'y'.repeat(43) })).status).toBe(401);
  });

  it('[L2-API-03][PRD-API-03][PRD-SEC-05][V6-T17] révision obsolète → 409 avec révision courante ; deux enregistrements concurrents : un seul gagne', async () => {
    const { id, token } = await h.createProject();
    const c2 = { ...sampleContent(), name: 'v2' };
    const ok = await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 1, content: c2 } });
    expect(ok.status).toBe(200);
    const stale = await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 1, content: { ...c2, name: 'v2-bis' } } });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: 'stale_revision', detail: { currentRevision: 2 } });
    const [x, y] = await Promise.all([
      h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 2, content: { ...c2, name: 'onglet A' } } }),
      h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 2, content: { ...c2, name: 'onglet B' } } }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const revs = ((await (await h.call('GET', `/api/projects/${id}/revisions`, { token })).json()) as any).revisions;
    expect(revs.map((r: any) => r.revision)).toEqual([1, 2, 3]);
    // Révision 1 inchangée (immuable).
    const r1 = (await (await h.call('GET', `/api/projects/${id}/revisions/1`, { token })).json()) as any;
    expect(r1.content.name).toBe(sampleContent().name);
  });

  it('[L2-API-04][PRD-API-14][PRD-SEC-04][V6-T09][V6-T17] idempotence : clé obligatoire ; double clic simultané → un seul projet ; clé réutilisée avec autre charge → 422', async () => {
    const noKey = await h.call('POST', '/api/projects', { body: { content: sampleContent() }, key: null });
    expect(noKey.status).toBe(422);
    expect(((await noKey.json()) as any).error).toBe('idempotency_key_required');
    const before = await h.count('projects');
    const k = key('dbl');
    const [a, b] = await Promise.all([h.createProject(sampleContent(), k), h.createProject(sampleContent(), k)]);
    expect(a.id).toBe(b.id);
    expect(a.token).toBe(b.token); // rejeu : même jeton recalculé, jamais stocké
    expect([a.res.headers.get('idempotent-replayed'), b.res.headers.get('idempotent-replayed')].filter(Boolean)).toEqual(['true']);
    expect(await h.count('projects')).toBe(before + 1);
    const reuse = await h.call('POST', '/api/projects', { body: { content: { ...sampleContent(), name: 'autre' } }, key: k });
    expect(reuse.status).toBe(422);
    expect(((await reuse.json()) as any).error).toBe('idempotency_key_reuse');
  });

  it('[L2-API-05] contenu invalide → 422 détaillé ; contenu v1 non migré → 422 schema_version ; JSON illisible → 400 ; type non JSON → 415', async () => {
    const bad = await h.call('POST', '/api/projects', { body: { content: { ...sampleContent(), discovery: null } } });
    expect(bad.status).toBe(422);
    expect(((await bad.json()) as any).issues[0]).toMatchObject({ path: '$.discovery', code: 'type' });
    const v1 = await h.call('POST', '/api/projects', { body: { content: { ...sampleContent(), schemaVersion: 1 } } });
    expect(((await v1.json()) as any).issues.map((i: any) => i.code)).toContain('schema_version');
    const garbled = await h.app.handle(new Request('http://127.0.0.1:3100/api/projects', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': key() }, body: '{oups' }));
    expect(garbled.status).toBe(400);
    const form = await h.app.handle(new Request('http://127.0.0.1:3100/api/projects', { method: 'POST', headers: { 'content-type': 'text/plain', 'idempotency-key': key() }, body: '{}' }));
    expect(form.status).toBe(415);
  });

  it('[L2-API-06][PRD-API-04] validate : contrôles locaux sur révision ou brouillon, sans effet de bord', async () => {
    const { id, token } = await h.createProject();
    const r = await h.call('POST', `/api/projects/${id}/validate`, { token, body: {}, key: null });
    expect(r.status).toBe(200);
    const body = (await r.json()) as any;
    expect(body.revision).toBe(1);
    expect(body.counts.PASS).toBeGreaterThan(0);
    const draft = await h.call('POST', `/api/projects/${id}/validate`, { token, body: { content: blankContent() }, key: null });
    expect(((await draft.json()) as any).counts.UNKNOWN).toBeGreaterThan(0);
    expect(((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project.revision).toBe(1);
  });

  it('[L2-API-07][M02-02][PRD-PREF-01] révision des préférences tamponnée côté serveur ; l’ancienne révision garde l’ancienne valeur', async () => {
    const c = sampleContent();
    const pref = { id: 'pref-ilot', type: 'wish', label: 'Îlot', priority: 'must_have', applianceAction: null, note: '', provenance: c.discovery.motivation.provenance, revision: 42 };
    const { id, token } = await h.createProject({ ...c, discovery: { ...c.discovery, preferences: [pref] } });
    const r1 = ((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project.content;
    expect(r1.discovery.preferences[0].revision).toBe(1);
    const edited = { ...r1, discovery: { ...r1.discovery, preferences: [{ ...r1.discovery.preferences[0], priority: 'optional' }] } };
    const r2 = ((await (await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 1, content: edited } })).json()) as any).project.content;
    expect(r2.discovery.preferences[0]).toMatchObject({ priority: 'optional', revision: 2 });
    const old = ((await (await h.call('GET', `/api/projects/${id}/revisions/1`, { token })).json()) as any).content;
    expect(old.discovery.preferences[0]).toMatchObject({ priority: 'must_have', revision: 1 });
  });
});

describe('Passport, statut, partage', () => {
  it('[L2-API-08][PRD-API-05][PRD-API-06][PRD-ARC-03][PRD-TR-01][PRD-PERF-03] Passport : 202 + tâche, statut avant 30 s, export après rendu, projet ready_to_share', async () => {
    const { id, token } = await h.createProject();
    const t0 = performance.now();
    const r = await h.call('POST', `/api/projects/${id}/passports`, { token, body: { revision: 1 } });
    expect(performance.now() - t0).toBeLessThan(30_000);
    expect(r.status).toBe(202);
    const body = (await r.json()) as any;
    expect(body.passport.status).toBe('queued');
    expect(body.job.status).toBe('queued');
    const early = await h.call('GET', `/api/passports/${body.passport.passportId}/export?format=pdf`, { token });
    expect(early.status).toBe(409);
    expect(((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project.status).toBe('draft');
    await h.app.worker.drain();
    const pdf = await h.call('GET', `/api/passports/${body.passport.passportId}/export?format=pdf`, { token });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-disposition')).toMatch(/attachment; filename="kitchenos-passport-r1.pdf"/);
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
    const json = (await (await h.call('GET', `/api/passports/${body.passport.passportId}/export?format=json`, { token })).json()) as PassportExport;
    expect(await verifyJsonExport(json)).toEqual({ ok: true });
    expect(json.snapshot.history.map((x) => x.revision)).toEqual([1]);
    const csv = await h.call('GET', `/api/passports/${body.passport.passportId}/export?format=csv`, { token });
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project.status).toBe('ready_to_share');
    expect((await h.call('POST', `/api/projects/${id}/passports`, { token, body: { revision: 9 } })).status).toBe(422);
  });

  it('[L2-API-09][PRD-API-07][T19][M04-03][V7-24][V9-S16] partage sans accord explicite refusé : aucun partage, aucun e-mail', async () => {
    const { id, token } = await h.createProject();
    const pid = await readyPassport(id, token);
    const mails = await h.count('outbox');
    for (const consent of [undefined, { accepted: false }, { ...(await CONSENT()), version: 'ancienne' }]) {
      const r = await h.call('POST', `/api/projects/${id}/share-grants`, { token, body: { passportId: pid, recipientEmail: 'pro@example.org', consent } });
      expect(r.status).toBe(422);
      expect(['consent_required', 'consent_outdated']).toContain(((await r.json()) as any).error);
    }
    await h.app.worker.drain();
    expect(await h.count('outbox')).toBe(mails);
    expect(((await (await h.call('GET', `/api/projects/${id}/share-grants`, { token })).json()) as any).grants).toEqual([]);
  });

  it('[L2-API-10][PRD-API-07][PRD-API-16][PRD-SEC-13][PRD-ARC-04] partage consenti : statut shared, e-mail bac à sable avec lien expirant/révocable et sans pièce jointe, un seul destinataire actif', async () => {
    const { id, token } = await h.createProject();
    const pid = await readyPassport(id, token);
    expect((await h.call('POST', `/api/projects/${id}/share-grants`, { token, body: { passportId: 'pp_x', recipientEmail: 'x@example.org', consent: await CONSENT() } })).status).toBe(404);
    const r = await share(id, token, pid);
    expect(r.status).toBe(201);
    const g = (await r.json()) as any;
    expect(g.shareToken).toMatch(/^kos_s_/);
    expect(g.sharePath).toBe(`/partage/#t=${g.shareToken}`);
    expect(g.grant).toMatchObject({ status: 'active', revision: 1, consentVersion: 'consent-share/0.1', expiresAt: '2026-12-22T10:00:00.000Z' });
    expect(((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project.status).toBe('shared');
    await h.app.worker.drain();
    const box = ((await (await h.call('GET', '/api/sandbox/outbox')).json()) as any);
    expect(box.label).toBe('SANDBOX — non envoyé');
    const mail = box.messages.find((m: any) => m.body.includes(g.shareToken));
    expect(mail).toBeDefined();
    expect(mail.subject).toMatch(/^\[SANDBOX — non envoyé\]/);
    expect(mail.delivery).toBe('not_sent_sandbox');
    expect(mail.body).toContain(`/partage/#t=${g.shareToken}`);
    expect(mail.body).toContain('expire le 2026-12-22T10:00:00.000Z');
    expect(mail.body).toContain('révoqué');
    expect(mail.body).toContain('Aucune pièce jointe');
    const cols = (await h.app.deps.db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name='outbox'`)).rows.map((c) => c.column_name);
    expect(cols.some((c) => /attach/i.test(c))).toBe(false);
    await expect(h.app.deps.db.query(`insert into outbox (id, to_address, subject, body_text, adapter, delivery, created_at) values ('m','a@b.c','s','b','smtp','sent',now())`)).rejects.toThrow();
    const second = await share(id, token, pid, { recipientEmail: 'autre@example.org' });
    expect(second.status).toBe(409);
    expect(((await second.json()) as any).error).toBe('active_grant_exists');
  });

  it('[L2-API-11][PRD-API-08][T30][PRD-TR-03][PRD-SEC-13][V6-T08][V6-T12] révocation : lien → 410, journal d’accès minimal, statut ready_to_share', async () => {
    const { id, token } = await h.createProject();
    const pid = await readyPassport(id, token);
    const g = (await (await share(id, token, pid)).json()) as any;
    const view = await h.call('GET', '/api/shared', { token: g.shareToken });
    expect(view.status).toBe(200);
    const v = (await view.json()) as any;
    expect(v.grant).toMatchObject({ revision: 1, consentVersion: 'consent-share/0.1' });
    expect(v.passport.snapshot.revision).toBe(1);
    expect((await h.call('GET', '/api/shared/export?format=pdf', { token: g.shareToken })).status).toBe(200);
    const rev = await h.call('DELETE', `/api/share-grants/${g.grant.grantId}`, { token });
    expect(rev.status).toBe(200);
    expect(((await rev.json()) as any).grant.status).toBe('revoked');
    const after = await h.call('GET', '/api/shared', { token: g.shareToken });
    expect(after.status).toBe(410);
    expect(((await after.json()) as any).error).toBe('revoked');
    const list = ((await (await h.call('GET', `/api/projects/${id}/share-grants`, { token })).json()) as any).grants[0];
    expect(list.accessLog.map((l: any) => `${l.action}:${l.outcome}`)).toEqual(['view:ok', 'download_pdf:ok', 'view:revoked']);
    expect(Object.keys(list.accessLog[0]).sort()).toEqual(['action', 'at', 'outcome']); // ni IP ni navigateur
    expect(((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project.status).toBe('ready_to_share');
    // Un nouveau partage est possible après révocation.
    expect((await share(id, token, pid, { recipientEmail: 'nouveau@example.org' })).status).toBe(201);
  });

  it('[L2-API-12][PRD-SEC-13] expiration : lien → 410 expired après la date ; statut recalculé', async () => {
    const { id, token } = await h.createProject();
    const pid = await readyPassport(id, token);
    const g = (await (await share(id, token, pid, { expiresInDays: 1 })).json()) as any;
    expect((await h.call('GET', '/api/shared', { token: g.shareToken })).status).toBe(200);
    h.advance(86_400_000 + 1);
    const r = await h.call('GET', '/api/shared', { token: g.shareToken });
    expect(r.status).toBe(410);
    expect(((await r.json()) as any).error).toBe('expired');
    expect(((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project.status).toBe('ready_to_share');
    expect((await share(id, token, pid, { expiresInDays: 31 })).status).toBe(422);
  });

  it('[L2-API-13][PRD-API-15] aucun GET ne déclenche d’envoi ni de tâche', async () => {
    const { id, token } = await h.createProject();
    const pid = await readyPassport(id, token);
    const g = (await (await share(id, token, pid)).json()) as any;
    await h.app.worker.drain();
    const before = [await h.count('outbox'), await h.count('jobs')];
    for (const p of [`/api/projects/${id}`, `/api/projects/${id}/revisions`, `/api/projects/${id}/passports`, `/api/projects/${id}/share-grants`, `/api/projects/${id}/data-export`, `/api/passports/${pid}`, '/api/sandbox/outbox', '/api/health']) {
      expect((await h.call('GET', p, { token })).status).toBe(200);
    }
    for (const p of ['/api/shared', '/api/shared/export?format=json']) expect((await h.call('GET', p, { token: g.shareToken })).status).toBe(200);
    await h.app.worker.drain();
    expect([await h.count('outbox'), await h.count('jobs')]).toEqual(before);
  });

  it('[L2-STATE-01][PRD-TR-01] transitions de statut : draft → ready_to_share → shared ; révocation/expiration → ready_to_share', () => {
    expect(deriveStatus(false, false)).toBe('draft');
    expect(deriveStatus(true, false)).toBe('ready_to_share');
    expect(deriveStatus(true, true)).toBe('shared');
  });
});

describe('fichiers et sources', () => {
  it('[L2-FILE-01][PRD-SEC-06][PRD-S03] métadonnées d’image retirées (EXIF/GPS, commentaires, texte PNG) ; type réel contrôlé', async () => {
    const { id, token } = await h.createProject();
    const up = await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/jpeg' });
    expect(up.status).toBe(201);
    const f = ((await up.json()) as any).file;
    expect(f).toMatchObject({ mime: 'image/jpeg', metadataStripped: true });
    const dl = new Uint8Array(await (await h.call('GET', `/api/projects/${id}/files/${f.fileId}`, { token })).arrayBuffer());
    const txt = Buffer.from(dl).toString('latin1');
    expect(txt).not.toContain('SECRET-EXIF');
    expect(txt).not.toContain('commentaire');
    expect(txt).toContain('JFIF');
    expect(dl.at(-1)).toBe(0xd9);
    const png = await h.call('POST', `/api/projects/${id}/files?kind=sketch`, { token, raw: pngWithText(), type: 'image/png' });
    const pf = ((await png.json()) as any).file;
    const pb = Buffer.from(await (await h.call('GET', `/api/projects/${id}/files/${pf.fileId}`, { token })).arrayBuffer()).toString('latin1');
    expect(pb).not.toContain('SECRET-PNG');
    expect(pb).toContain('IDAT');
  });

  it('[L2-FILE-02][PRD-PAR-C][PRD-S03] croquis PDF : conservé octet pour octet, aucune lecture automatique (pas d’OCR)', async () => {
    const { id, token } = await h.createProject();
    const bytes = pdfBytes();
    const up = await h.call('POST', `/api/projects/${id}/files?kind=sketch`, { token, raw: bytes, type: 'application/pdf' });
    const f = ((await up.json()) as any).file;
    expect(f.metadataStripped).toBe(false);
    const dl = new Uint8Array(await (await h.call('GET', `/api/projects/${id}/files/${f.fileId}`, { token })).arrayBuffer());
    expect(Buffer.from(dl).equals(Buffer.from(bytes))).toBe(true);
    expect(Object.keys(f).sort()).toEqual(['createdAt', 'fileId', 'kind', 'metadataStripped', 'mime', 'sha256', 'sizeBytes']); // aucun texte extrait
  });

  it('[L2-FILE-03][PRD-SEC-06] erreurs d’upload explicites : type déclaré ≠ réel 415, SVG/inconnu 415, type de source 422, vide 422', async () => {
    const { id, token } = await h.createProject();
    const mis = await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/png' });
    expect(mis.status).toBe(415);
    expect(await mis.json()).toMatchObject({ error: 'mime_mismatch', detail: { declared: 'image/png', detected: 'image/jpeg' } });
    const svg = await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: new TextEncoder().encode('<svg onload="x()"/>'), type: 'image/svg+xml' });
    expect(svg.status).toBe(415);
    expect((await h.call('POST', `/api/projects/${id}/files?kind=selfie`, { token, raw: jpegWithExif(), type: 'image/jpeg' })).status).toBe(422);
    expect((await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: new Uint8Array(0), type: 'image/jpeg' })).status).toBe(422);
    expect((await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token: (await h.createProject()).token, raw: jpegWithExif(), type: 'image/jpeg' })).status).toBe(403);
  });

  it('[L2-FILE-04][PRD-SEC-06][V6-T17] quotas : taille par fichier 413, nombre et volume par projet 413', async () => {
    const p = pdfBytes();
    const byCount = await harness({ quotas: { maxFileBytes: 100, maxFilesPerProject: 1, maxBytesPerProject: 10_000, maxJsonBodyBytes: 1024 * 1024 } });
    const byBytes = await harness({ quotas: { maxFileBytes: 100, maxFilesPerProject: 10, maxBytesPerProject: p.length + 10, maxJsonBodyBytes: 1024 * 1024 } });
    try {
      const a = await byCount.createProject();
      const big = new Uint8Array(101);
      big.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
      const r = await byCount.call('POST', `/api/projects/${a.id}/files?kind=sketch`, { token: a.token, raw: big, type: 'application/pdf' });
      expect(r.status).toBe(413);
      expect(((await r.json()) as any).error).toBe('file_too_large');
      expect(p.length).toBeLessThan(100);
      expect((await byCount.call('POST', `/api/projects/${a.id}/files?kind=sketch`, { token: a.token, raw: p, type: 'application/pdf' })).status).toBe(201);
      const q = await byCount.call('POST', `/api/projects/${a.id}/files?kind=sketch`, { token: a.token, raw: p, type: 'application/pdf' });
      expect(q.status).toBe(413);
      expect(((await q.json()) as any).error).toBe('quota_exceeded');
      const b = await byBytes.createProject();
      expect((await byBytes.call('POST', `/api/projects/${b.id}/files?kind=sketch`, { token: b.token, raw: p, type: 'application/pdf' })).status).toBe(201);
      const v = await byBytes.call('POST', `/api/projects/${b.id}/files?kind=sketch`, { token: b.token, raw: p, type: 'application/pdf' });
      expect(v.status).toBe(413);
      expect(((await v.json()) as any).error).toBe('quota_exceeded');
    } finally {
      await byCount.app.deps.db.close();
      await byBytes.app.deps.db.close();
    }
  });

  it('[L2-FILE-05][PRD-S03][PRD-SEC-07] références de fichiers vérifiées ; fichier référencé non supprimable ; partage limité aux sources autorisées', async () => {
    const { id, token } = await h.createProject();
    const a = ((await (await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/jpeg' })).json()) as any).file;
    const b = ((await (await h.call('POST', `/api/projects/${id}/files?kind=sketch`, { token, raw: pdfBytes(), type: 'application/pdf' })).json()) as any).file;
    const base = sampleContent();
    const P = base.discovery.motivation.provenance;
    const src = (f: any, sid: string, shared: boolean) => ({ id: sid, fileId: f.fileId, kind: f.kind, label: sid, mime: f.mime, sizeBytes: f.sizeBytes, sha256: f.sha256, shareWithRecipient: shared, provenance: P });
    const wrong = { ...base, sources: { ...emptySources(), files: [{ ...src(a, 's1', true), sha256: 'f'.repeat(64) }] } } as ProjectContent;
    const r0 = await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 1, content: wrong } });
    expect(r0.status).toBe(422);
    expect(((await r0.json()) as any).issues[0].code).toBe('file_mismatch');
    const content = { ...base, sources: { files: [src(a, 'photo-partagee', true), src(b, 'croquis-prive', false)], inspirations: [] } };
    expect((await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 1, content } })).status).toBe(200);
    expect((await h.call('DELETE', `/api/projects/${id}/files/${a.fileId}`, { token })).status).toBe(409);
    const pid = await readyPassport(id, token);
    const g = (await (await share(id, token, pid)).json()) as any;
    expect((await h.call('GET', `/api/shared/files/${a.fileId}`, { token: g.shareToken })).status).toBe(200);
    expect((await h.call('GET', `/api/shared/files/${b.fileId}`, { token: g.shareToken })).status).toBe(404);
    const v = (await (await h.call('GET', '/api/shared', { token: g.shareToken })).json()) as any;
    expect(v.passport.content.sources.files.map((f: any) => f.id)).toEqual(['photo-partagee']);
    expect(v.passport.snapshot.withheld).toEqual({ files: 1, inspirations: 0 });
    expect(JSON.stringify(v)).not.toContain('croquis-prive');
  });

  it('[L2-FILE-06][PRD-SEC-10] effacement prioritaire : retiré de la révision courante, le fichier se supprime ; le Passport partagé plus ancien répond 404 file_deleted', async () => {
    const { id, token } = await h.createProject();
    const a = ((await (await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/jpeg' })).json()) as any).file;
    const base = sampleContent();
    const P = base.discovery.motivation.provenance;
    const withFile = { ...base, sources: { files: [{ id: 'photo', fileId: a.fileId, kind: a.kind, label: 'photo', mime: a.mime, sizeBytes: a.sizeBytes, sha256: a.sha256, shareWithRecipient: true, provenance: P }], inspirations: [] } };
    expect((await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 1, content: withFile } })).status).toBe(200);
    const pid = await readyPassport(id, token);
    const g = (await (await share(id, token, pid)).json()) as any;
    expect((await h.call('GET', `/api/shared/files/${a.fileId}`, { token: g.shareToken })).status).toBe(200);
    // Révision 3 sans le fichier : la suppression devient possible malgré l'ancien Passport partagé.
    expect((await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 2, content: { ...base, sources: emptySources() } } })).status).toBe(200);
    expect((await h.call('DELETE', `/api/projects/${id}/files/${a.fileId}`, { token })).status).toBe(200);
    const gone = await h.call('GET', `/api/shared/files/${a.fileId}`, { token: g.shareToken });
    expect(gone.status).toBe(404);
    expect(((await gone.json()) as any).error).toBe('file_deleted');
  });
});

describe('données personnelles, journaux, réseau', () => {
  it('[L2-RGPD-01][PRD-SEC-10] export de mes données complet ; suppression définitive : jetons, liens, fichiers, e-mails bac à sable', async () => {
    const { id, token } = await h.createProject();
    await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/jpeg' });
    const pid = await readyPassport(id, token);
    const g = (await (await share(id, token, pid)).json()) as any;
    await h.app.worker.drain();
    const exp = await h.call('GET', `/api/projects/${id}/data-export`, { token });
    expect(exp.headers.get('content-disposition')).toContain('attachment');
    const data = (await exp.json()) as any;
    expect(data.format).toBe('kitchenos.data-export/0.1');
    expect(data.revisions).toHaveLength(1);
    expect(data.files).toHaveLength(1);
    expect(data.files[0].base64.length).toBeGreaterThan(0);
    expect(data.passports).toHaveLength(1);
    expect(data.shareGrants[0].recipientEmail).toBe('cuisiniste.fictif@example.org');
    expect(data.sandboxOutbox).toHaveLength(1);
    expect((await h.call('DELETE', `/api/projects/${id}`, { token, body: {} })).status).toBe(422);
    const del = await h.call('DELETE', `/api/projects/${id}`, { token, body: { confirm: 'SUPPRIMER' } });
    expect(del.status).toBe(200);
    expect((await h.call('GET', `/api/projects/${id}`, { token })).status).toBe(401);
    expect((await h.call('GET', '/api/shared', { token: g.shareToken })).status).toBe(404);
    for (const t of ['projects', 'revisions', 'files', 'passports', 'share_grants', 'outbox', 'credentials']) {
      const n = (await h.app.deps.db.query<{ n: number }>(`select count(*)::int as n from ${t} where ${t === 'projects' ? 'id' : 'project_id'} = $1`, [id])).rows[0]!.n;
      expect(n, t).toBe(0);
    }
  });

  it('[L2-LOG-01][PRD-SEC-09] journaux serveur : ni jeton, ni e-mail, ni texte saisi, ni contenu de fichier', async () => {
    const c = sampleContent();
    const secretText = 'MOTIVATION-PRIVEE-XYZ';
    const { id, token } = await h.createProject({ ...c, discovery: { ...c.discovery, motivation: { kind: 'known', value: secretText, provenance: c.discovery.motivation.provenance } } });
    await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/jpeg' });
    const pid = await readyPassport(id, token);
    const g = (await (await share(id, token, pid, { recipientEmail: 'confidentiel.pro@example.org' })).json()) as any;
    await h.app.worker.drain();
    await h.call('GET', '/api/shared', { token: g.shareToken });
    await h.call('GET', `/api/projects/${id}`, { token: 'kos_o_' + 'z'.repeat(43) });
    const all = h.logs.join('\n');
    expect(h.logs.length).toBeGreaterThan(5);
    for (const s of [token, g.shareToken, 'confidentiel.pro@example.org', secretText, 'SECRET-EXIF', 'kos_o_', 'kos_s_']) expect(all).not.toContain(s);
    const line = JSON.parse(h.logs.find((l) => l.includes('"route":"/api/projects/:id"'))!);
    expect(Object.keys(line).sort()).toEqual(['at', 'event', 'level', 'method', 'ms', 'route', 'status']);
  });

  it('[L2-NET-01][PRD-AI-04] aucune requête sortante (ni IA, ni tiers) sur tout le parcours', async () => {
    const original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      throw new Error('outbound_forbidden');
    }) as typeof fetch;
    try {
      const { id, token } = await h.createProject();
      await h.call('POST', `/api/projects/${id}/files?kind=photo`, { token, raw: jpegWithExif(), type: 'image/jpeg' });
      const pid = await readyPassport(id, token);
      const g = (await (await share(id, token, pid)).json()) as any;
      await h.app.worker.drain();
      await h.call('GET', '/api/shared', { token: g.shareToken });
    } finally {
      globalThis.fetch = original;
    }
    expect(calls).toBe(0);
  });

  it('[L2-DATA-01][PRD-DATA-01] entités : identifiant stable, tenant, dates de création, révision, provenance dans le contenu', async () => {
    const cols = async (t: string) => (await h.app.deps.db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name=$1`, [t])).rows.map((r) => r.column_name);
    expect(await cols('projects')).toEqual(expect.arrayContaining(['id', 'tenant_id', 'created_at', 'updated_at', 'revision', 'origin']));
    for (const t of ['files', 'passports', 'share_grants', 'credentials']) expect(await cols(t)).toEqual(expect.arrayContaining(['id', 'tenant_id', 'created_at']));
    expect(await cols('revisions')).toEqual(expect.arrayContaining(['project_id', 'revision', 'content', 'content_checksum', 'created_at', 'schema_version']));
    const { id, token } = await h.createProject();
    const p = ((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project;
    expect(p.contentChecksum).toBe(await contentChecksum(p.content));
    expect(p.content.room.walls[0].lengthMm.provenance).toBeDefined();
  });
});

describe('implantation (L3) côté serveur', () => {
  it('[L3-MIG-03][L3-API-01] contenu stocké en schéma 2 : lu au schéma 3 sans réécriture, empreinte d’origine conservée, Passport et contrôles d’implantation', async () => {
    const { id, token } = await h.createProject();
    const stored = structuredClone(sampleContent()) as unknown as Record<string, unknown>;
    delete stored['layout'];
    stored['schemaVersion'] = 2;
    const storedChecksum = await contentChecksum(stored as unknown as ProjectContent);
    // Simulation d'une donnée héritée (avant L3) : seul un test lève l'immuabilité, le temps d'écrire l'état d'origine.
    await h.app.deps.db.query('alter table revisions disable trigger revisions_immutable');
    await h.app.deps.db.query('update revisions set schema_version=2, content=$2, content_checksum=$3 where project_id=$1 and revision=1', [id, JSON.stringify(stored), storedChecksum]);
    await h.app.deps.db.query('alter table revisions enable trigger revisions_immutable');
    await expect(h.app.deps.db.query('update revisions set schema_version=3 where project_id=$1', [id])).rejects.toThrow('immutable_row');
    const get = async () => ((await (await h.call('GET', `/api/projects/${id}`, { token })).json()) as any).project;
    const p1 = await get();
    const p2 = await get();
    expect(p1.content.schemaVersion).toBe(3);
    expect(p1.migratedFromSchema).toBe(2);
    expect(p1.content.layout).toMatchObject({ modules: [], refusedProposals: [], worktopOverhangMm: { kind: 'unknown', provenance: { enteredBy: 'system' } } });
    expect(p1.contentChecksum).toBe(storedChecksum);
    expect(p2.content).toEqual(p1.content);
    // Le stockage n'est jamais réécrit par une lecture.
    expect((await h.app.deps.db.query<{ v: number }>(`select (content->>'schemaVersion')::int as v from revisions where project_id=$1 and revision=1`, [id])).rows[0]!.v).toBe(2);
    // Passport d'une révision migrée : version de schéma source tracée, export vérifiable.
    const pid = await readyPassport(id, token);
    const exp = (await (await h.call('GET', `/api/passports/${pid}/export?format=json`, { token })).json()) as PassportExport;
    expect(exp.snapshot.sourceSchemaVersion).toBe(2);
    expect(await verifyJsonExport(exp)).toEqual({ ok: true });
    // Révision suivante : schéma 3 natif, un module générique ajouté ; contrôles d'implantation renvoyés.
    const v = (await (await h.call('POST', `/api/projects/${id}/validate`, { token, body: {}, key: null })).json()) as any;
    expect(v.rulesets.map((r: any) => r.id)).toEqual(['kitchenos-room', 'kitchenos-layout']);
    const mod = {
      id: 'mod-1', label: 'Meuble bas 60 cm', catalogRef: { catalogId: 'kitchenos-generic', catalogVersion: '0.1.0', variantId: 'gen-base-600' },
      family: 'base', tags: ['storage'], widthMm: 600, depthMm: 600, heightMm: 870, elevationMm: 0, xMm: 0, yMm: 0, rotationDeg: 0,
      front: { kind: 'door', clearanceMm: { kind: 'known', value: 600, provenance: p1.content.room.walls[0].lengthMm.provenance }, spanFromMm: 0, spanToMm: 600 },
      hasWorktop: true, state: 'projected', mobility: 'movable', provenance: p1.content.room.walls[0].lengthMm.provenance,
    };
    const next = { ...p1.content, layout: { ...p1.content.layout, modules: [mod] } };
    const c = await h.call('PATCH', `/api/projects/${id}/revisions`, { token, body: { expectedRevision: 1, content: next } });
    expect(c.status).toBe(200);
    const p3 = ((await c.json()) as any).project;
    expect(p3).toMatchObject({ revision: 2, migratedFromSchema: null });
    const v2 = (await (await h.call('POST', `/api/projects/${id}/validate`, { token, body: {}, key: null })).json()) as any;
    expect(v2.results.some((r: any) => r.ruleId === 'R-LAY-001' && r.subject.id === 'mod-1' && r.status === 'PASS')).toBe(true);
    expect(v2.results.some((r: any) => r.ruleId === 'R-LAY-009' && r.subject.id === 'mod-1' && r.status === 'UNKNOWN')).toBe(true);
    expect(v2).not.toHaveProperty('verdict');
  });
});
