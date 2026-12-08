/**
 * Contrôle des fichiers téléversés (PRD S03, SEC-06) : type réel par signature (le Content-Type déclaré
 * doit concorder), puis suppression des métadonnées d'images (EXIF/GPS, XMP, IPTC, commentaires).
 * Aucun OCR, aucune lecture du contenu au-delà des en-têtes de format. PDF conservés octet pour octet.
 */
import type { AllowedMime } from '@kitchenos/domain';

export function sniffMime(b: Uint8Array): AllowedMime | null {
  const at = (i: number, ...xs: number[]) => xs.every((x, k) => b[i + k] === x);
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (b.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (b.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (b.length >= 5 && at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf';
  return null;
}

export type StripResult = { readonly ok: true; readonly bytes: Uint8Array; readonly stripped: boolean } | { readonly ok: false; readonly reason: string };

/** JPEG : retire APP1 (EXIF/XMP), APP13 (IPTC), COM ; conserve APP0 (JFIF), APP2 (ICC), APP14 (Adobe). O(n). */
function stripJpeg(b: Uint8Array): StripResult {
  const out: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  let stripped = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return { ok: false, reason: 'jpeg_marker' };
    const marker = b[i + 1]!;
    if (marker === 0xda) {
      out.push(b.subarray(i)); // début des données d'image : copié tel quel jusqu'à la fin
      return { ok: true, bytes: concat(out), stripped };
    }
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2 || i + 2 + len > b.length) return { ok: false, reason: 'jpeg_segment_length' };
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (drop) stripped = true;
    else out.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return { ok: false, reason: 'jpeg_truncated' };
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

/** PNG : retire eXIf, tEXt, zTXt, iTXt, tIME (les CRC des autres blocs sont conservés tels quels). */
function stripPng(b: Uint8Array): StripResult {
  const out: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let stripped = false;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  while (i + 12 <= b.length) {
    const len = dv.getUint32(i);
    const type = String.fromCharCode(b[i + 4]!, b[i + 5]!, b[i + 6]!, b[i + 7]!);
    const end = i + 12 + len;
    if (end > b.length) return { ok: false, reason: 'png_chunk_length' };
    if (PNG_DROP.has(type)) stripped = true;
    else out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return { ok: true, bytes: concat(out), stripped };
  }
  return { ok: false, reason: 'png_truncated' };
}

/** WebP (RIFF) : retire les blocs EXIF et « XMP  », met à jour les drapeaux VP8X et la taille RIFF. */
function stripWebp(b: Uint8Array): StripResult {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const chunks: Uint8Array[] = [];
  let i = 12;
  let stripped = false;
  while (i + 8 <= b.length) {
    const type = String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
    const len = dv.getUint32(i + 4, true);
    const end = i + 8 + len + (len & 1);
    if (i + 8 + len > b.length) return { ok: false, reason: 'webp_chunk_length' };
    if (type === 'EXIF' || type === 'XMP ') stripped = true;
    else {
      const c = b.slice(i, Math.min(end, b.length));
      if (type === 'VP8X' && c.length > 8) c[8] = c[8]! & ~0x0c; // drapeaux EXIF (0x08) et XMP (0x04)
      chunks.push(c);
    }
    i = end;
  }
  const body = concat(chunks);
  const head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return { ok: true, bytes: concat([head, body]), stripped };
}

export function stripMetadata(mime: AllowedMime, b: Uint8Array): StripResult {
  switch (mime) {
    case 'image/jpeg':
      return stripJpeg(b);
    case 'image/png':
      return stripPng(b);
    case 'image/webp':
      return stripWebp(b);
    case 'application/pdf':
      return { ok: true, bytes: b, stripped: false };
  }
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
