#!/usr/bin/env node
/**
 * Contrôle de format (PRD ARC-05) sur les fichiers suivis par git (+ non suivis non ignorés) :
 * UTF-8 valide, fins de ligne LF, aucun espace en fin de ligne, saut de ligne final. O(taille totale).
 * Usage : node scripts/format-check.mjs   (code 1 + liste des écarts si non conforme)
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const TEXT = new Set(['.ts', '.tsx', '.mjs', '.js', '.json', '.md', '.css', '.csv', '.yml', '.yaml', '.sql', '.html', '.txt', '.svg']);
const NAMES = new Set(['.editorconfig', '.gitignore', '.nvmrc', '.npmrc']);
// Fichiers générés, non édités à la main : verrou npm ; preuves d'exécution (evidence/ : journaux bruts,
// CSV de ressaisie en CRLF par conception — RFC 4180, ouverture tableur).
const SKIP = new Set(['package-lock.json']);
const SKIP_DIRS = ['evidence/'];

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n').filter(Boolean)
  .filter((f) => !SKIP.has(path.basename(f)) && !SKIP_DIRS.some((d) => f.startsWith(d)) && (TEXT.has(path.extname(f)) || NAMES.has(path.basename(f))))
  .filter((f) => existsSync(f));

const utf8 = new TextDecoder('utf-8', { fatal: true });
const issues = [];
for (const f of files) {
  const buf = readFileSync(f);
  if (buf.length === 0) continue;
  let text;
  try { text = utf8.decode(buf); } catch { issues.push(`${f}: UTF-8 invalide`); continue; }
  if (text.charCodeAt(0) === 0xfeff) issues.push(`${f}: BOM UTF-8 (interdit)`);
  if (text.includes('\r')) issues.push(`${f}: fin de ligne CR/CRLF`);
  if (!text.endsWith('\n')) issues.push(`${f}: pas de saut de ligne final`);
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) if (/[ \t]+$/.test(lines[i])) issues.push(`${f}:${i + 1}: espace en fin de ligne`);
}
console.log(`format-check : ${files.length} fichiers, ${issues.length} écart(s).`);
for (const x of issues.slice(0, 200)) console.log('  ' + x);
process.exit(issues.length ? 1 : 0);
