/**
 * Archive ZIP minimale, méthode « stockée » (sans compression), DÉTERMINISTE : horodatage fixe (1980-01-01),
 * noms UTF-8, ordre des entrées = ordre fourni. Lecture limitée au même sous-ensemble, CRC vérifié.
 * Code original (APPNOTE PKWARE §4.3) ; aucune dépendance. Limites : < 65 535 entrées, < 4 Gio.
 * Marquage PNG (chunk tEXt) inclus : même CRC-32.
 */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (IEEE 802.3), O(n). */
export function crc32(bytes: Uint8Array, init = 0): number {
  let c = (init ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
const UTF8_FLAG = 0x0800;

export function zipStore(entries: readonly ZipEntry[]): Uint8Array {
  if (entries.length >= 0xffff) throw new RangeError('Trop d’entrées pour une archive ZIP simple.');
  const enc = new TextEncoder();
  const names = entries.map((e) => enc.encode(e.name));
  const seen = new Set<string>();
  for (const e of entries) {
    if (!e.name || e.name.startsWith('/') || e.name.includes('..') || e.name.includes('\\')) throw new RangeError(`Nom d’entrée refusé : ${e.name}`);
    if (seen.has(e.name)) throw new RangeError(`Entrée en double : ${e.name}`);
    seen.add(e.name);
  }
  const size = entries.reduce((s, e, i) => s + 30 + names[i]!.length + e.bytes.length + 46 + names[i]!.length, 22);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  let p = 0;
  const u16 = (v: number) => { dv.setUint16(p, v, true); p += 2; };
  const u32 = (v: number) => { dv.setUint32(p, v >>> 0, true); p += 4; };
  const put = (b: Uint8Array) => { out.set(b, p); p += b.length; };
  const offsets: number[] = [];
  const crcs = entries.map((e) => crc32(e.bytes));
  entries.forEach((e, i) => {
    if (e.bytes.length > 0xfffffffe) throw new RangeError('Entrée trop volumineuse.');
    offsets.push(p);
    u32(0x04034b50); u16(20); u16(UTF8_FLAG); u16(0); u16(DOS_TIME); u16(DOS_DATE);
    u32(crcs[i]!); u32(e.bytes.length); u32(e.bytes.length); u16(names[i]!.length); u16(0);
    put(names[i]!); put(e.bytes);
  });
  const cd = p;
  entries.forEach((e, i) => {
    u32(0x02014b50); u16(20); u16(20); u16(UTF8_FLAG); u16(0); u16(DOS_TIME); u16(DOS_DATE);
    u32(crcs[i]!); u32(e.bytes.length); u32(e.bytes.length); u16(names[i]!.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(offsets[i]!);
    put(names[i]!);
  });
  const cdSize = p - cd;
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(cdSize); u32(cd); u16(0);
  return out;
}

/** Relit une archive produite par `zipStore` (stockée, sans chiffrement) ; lève si structure ou CRC invalide. */
export function zipRead(zip: Uint8Array): ZipEntry[] {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.length - 22;
  if (eocd < 0 || dv.getUint32(eocd, true) !== 0x06054b50) throw new Error('Fin de répertoire ZIP absente.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8', { fatal: true });
  const out: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Entrée de répertoire invalide.');
    if (dv.getUint16(p + 10, true) !== 0) throw new Error('Méthode de compression non prise en charge.');
    const crc = dv.getUint32(p + 16, true);
    const len = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(zip.subarray(p + 46, p + 46 + nlen));
    if (dv.getUint32(off, true) !== 0x04034b50) throw new Error(`En-tête local invalide : ${name}`);
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const bytes = zip.slice(start, start + len);
    if (crc32(bytes) !== crc) throw new Error(`CRC invalide : ${name}`);
    out.push({ name, bytes });
    p += 46 + nlen + elen + clen;
  }
  return out;
}

/* ------------------------------- PNG : métadonnées tEXt ------------------------------- */

const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];

const isPng = (b: Uint8Array): boolean => b.length > 33 && PNG_SIG.every((v, i) => b[i] === v) && String.fromCharCode(...b.subarray(12, 16)) === 'IHDR';

/** Insère des chunks tEXt (ASCII imprimable) juste après IHDR. Lève si l'image n'est pas un PNG. */
export function pngWithText(png: Uint8Array, entries: readonly (readonly [string, string])[]): Uint8Array {
  if (!isPng(png)) throw new Error('Image PNG attendue.');
  const chunks = entries.map(([k, v]) => {
    if (!/^[\x20-\x7e]{1,79}$/.test(k) || !/^[\x20-\x7e]*$/.test(v)) throw new RangeError('tEXt : texte ASCII imprimable attendu.');
    const data = new TextEncoder().encode(`tEXt${k}\u0000${v}`);
    const c = new Uint8Array(12 + data.length - 4);
    const dv = new DataView(c.buffer);
    dv.setUint32(0, data.length - 4);
    c.set(data, 4);
    dv.setUint32(c.length - 4, crc32(data));
    return c;
  });
  const total = chunks.reduce((s, c) => s + c.length, png.length);
  const out = new Uint8Array(total);
  out.set(png.subarray(0, 33), 0);
  let p = 33;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  out.set(png.subarray(33), p);
  return out;
}

/** Lit les chunks tEXt d'un PNG (CRC vérifié). */
export function pngText(png: Uint8Array): Record<string, string> {
  if (!isPng(png)) throw new Error('Image PNG attendue.');
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out: Record<string, string> = {};
  let p = 8;
  while (p + 12 <= png.length) {
    const len = dv.getUint32(p);
    const type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    const body = png.subarray(p + 4, p + 8 + len);
    if (crc32(body) !== dv.getUint32(p + 8 + len)) throw new Error(`CRC PNG invalide (${type}).`);
    if (type === 'tEXt') {
      const s = String.fromCharCode(...png.subarray(p + 8, p + 8 + len));
      const z = s.indexOf('\u0000');
      if (z > 0) out[s.slice(0, z)] = s.slice(z + 1);
    }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return out;
}
