/** Outils de test du serveur : application en mémoire, horloge pilotable, journal capturé. Aucun réseau. */
import { emptyDiscovery, emptyLayout, emptyRoom, emptySources, unknownBudget } from '@kitchenos/domain';
import type { ProjectContent } from '@kitchenos/domain';
import { content as fixtureContent, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { createApp, createLogger, SERVER_QUOTAS } from '../src/index';
import type { App, Quotas } from '../src/index';

export const T0 = new Date('2026-12-08T10:00:00.000Z');

export interface Harness {
  readonly app: App;
  readonly logs: string[];
  advance(ms: number): void;
  call(method: string, path: string, o?: { token?: string; body?: unknown; key?: string | null; raw?: Uint8Array; type?: string; headers?: Record<string, string> }): Promise<Response>;
  createProject(c?: unknown, key?: string): Promise<{ id: string; token: string; res: Response; body: Record<string, any> }>;
  count(table: string): Promise<number>;
}

let seq = 0;
export const key = (p = 'k'): string => `${p}-${Date.now()}-${++seq}-abcdefgh`;

export function sampleContent(): ProjectContent {
  return fixtureContent('F01', ROOM_FIXTURES.F01_RECT);
}

export function blankContent(): ProjectContent {
  const at = T0.toISOString();
  return { schemaVersion: 3, name: 'Projet fictif vierge', room: emptyRoom('room-1', 'Cuisine', at), budget: unknownBudget(at), discovery: emptyDiscovery(at), sources: emptySources(), layout: emptyLayout(at) };
}

export async function harness(opts: { quotas?: Quotas } = {}): Promise<Harness> {
  const logs: string[] = [];
  let now = T0.getTime();
  const app = await createApp({
    clock: { now: () => new Date(now) },
    logger: createLogger((l) => logs.push(l)),
    serverKey: new Uint8Array(32).fill(7),
    quotas: opts.quotas ?? SERVER_QUOTAS,
  });
  const call: Harness['call'] = (method, path, o = {}) => {
    const headers: Record<string, string> = { ...(o.headers ?? {}) };
    if (o.token) headers['authorization'] = `Bearer ${o.token}`;
    if (o.key !== null && method !== 'GET') headers['idempotency-key'] = o.key ?? key();
    let body: BodyInit | undefined;
    if (o.raw) {
      body = Buffer.from(o.raw);
      headers['content-type'] = o.type ?? 'application/octet-stream';
    } else if (o.body !== undefined) {
      body = JSON.stringify(o.body);
      headers['content-type'] = 'application/json';
    }
    return app.handle(new Request(`http://127.0.0.1:3100${path}`, { method, headers, ...(body !== undefined ? { body } : {}) }));
  };
  return {
    app,
    logs,
    advance: (ms) => {
      now += ms;
    },
    call,
    async createProject(c = sampleContent(), k = key()) {
      const res = await call('POST', '/api/projects', { body: { content: c }, key: k });
      const body = (await res.clone().json()) as Record<string, any>;
      return { id: body.project?.id, token: body.ownerToken, res, body };
    },
    async count(table) {
      return (await app.deps.db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]!.n;
    },
  };
}

/** JPEG minimal synthétique : SOI, APP0 JFIF, APP1 EXIF (avec « GPS »), COM, SOS + données, EOI. */
export function jpegWithExif(): Uint8Array {
  const seg = (marker: number, payload: number[]) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff, ...payload];
  const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...seg(0xe1, [...ascii('Exif'), 0, 0, ...ascii('GPS 48.85N 2.35E SECRET-EXIF')]),
    ...seg(0xfe, ascii('commentaire privé')),
    ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12, 0x34, 0x56, 0x78,
    0xff, 0xd9,
  ]);
}

/** PNG minimal synthétique avec bloc tEXt (CRC factices : le serveur ne décode pas l'image). */
export function pngWithText(): Uint8Array {
  const chunk = (type: string, data: number[]) => {
    const len = data.length;
    return [(len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...Array.from(type, (c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
  };
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...chunk('tEXt', Array.from('Author\0Nom Prenom SECRET-PNG', (c) => c.charCodeAt(0))),
    ...chunk('IDAT', [1, 2, 3]),
    ...chunk('IEND', []),
  ]);
}

export const pdfBytes = (): Uint8Array => new TextEncoder().encode('%PDF-1.4\n% croquis fictif\n1 0 obj << /Author (SECRET-PDF) >> endobj\n%%EOF\n');

export const CONSENT = async () => {
  const { SHARE_POLICY } = await import('../src/config');
  return { accepted: true, version: SHARE_POLICY.consentVersion, statement: SHARE_POLICY.consentStatement };
};
