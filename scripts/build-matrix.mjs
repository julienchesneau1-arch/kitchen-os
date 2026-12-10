#!/usr/bin/env node
/**
 * Génère la matrice de tests UNIQUEMENT à partir des rapports d'exécution réels :
 *   evidence/runs/vitest.json + evidence/runs/playwright.json  (+ docs/requirements.csv pour les exigences)
 * Sorties : docs/TEST_MATRIX.md, evidence/runs/matrix.csv, execution/TRACEABILITY.csv (gabarit R11).
 * Règles : PASS si tous les tests portant l'ID sont passés ; FAIL si au moins un échoue ;
 * sinon la disposition déclarée (NOT_RUN / BLOCKED) avec son motif. Aucun résultat n'est saisi à la main.
 * PARTIAL : disposition déclarée quand les tests passés ne couvrent qu'une partie de l'exigence (le motif dit
 * quoi et dans quel lot) — un PASS n'est jamais affiché pour une couverture partielle. Une disposition PARTIAL sans
 * aucun test exécuté est ramenée à NOT_RUN (jamais de PARTIAL déclaratif).
 * Identifiants R11 (ADR-004) : V<n>-… (PRD V5–V11) et R9-CAT… ; tout identifiant de test absent du registre et
 * non dérivé (L<n>-…) fait échouer la génération : une coquille ne crée jamais d'exigence fantôme.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const VITEST = 'evidence/runs/vitest.json';
const PW = 'evidence/runs/playwright.json';
for (const f of [VITEST, PW]) if (!existsSync(f)) { console.error(`Rapport manquant : ${f} (lancer npm run verify)`); process.exit(2); }

const ID_RE = /\[((?:T\d+[a-z]?)|(?:A\d+)|(?:M0\d-\d+)|(?:L\d+-[A-Z0-9]+-\d+[a-z]?)|(?:PRD-[A-Z0-9]+(?:-[A-Z0-9]+)*)|(?:V\d+-[A-Z]*\d+[a-z]?)|(?:R9-CAT\d+))\]/g;
/** @type {Map<string, {title:string, file:string, status:string, runner:string}[]>} */
const byId = new Map();
const push = (title, file, status, runner) => {
  for (const m of title.matchAll(ID_RE)) {
    const id = m[1];
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push({ title, file, status, runner });
  }
};

const vitest = JSON.parse(readFileSync(VITEST, 'utf8'));
for (const file of vitest.testResults) {
  const rel = file.name.replace(`${process.cwd()}/`, '');
  for (const a of file.assertionResults) push(a.title, rel, a.status === 'passed' ? 'PASS' : a.status === 'failed' ? 'FAIL' : 'NOT_RUN', 'vitest');
}
const pw = JSON.parse(readFileSync(PW, 'utf8'));
const walk = (suite, file) => {
  const f = suite.file ?? file;
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      const last = t.results?.[t.results.length - 1];
      const st = last?.status === 'passed' ? 'PASS' : last?.status === 'skipped' || !last ? 'NOT_RUN' : 'FAIL';
      push(spec.title, `apps/web/e2e/${f}`, st, `playwright:${t.projectName}`);
    }
  }
  for (const s of suite.suites ?? []) walk(s, f);
};
for (const s of pw.suites) walk(s, s.file);

const rows = readFileSync('docs/requirements.csv', 'utf8').trim().split('\n').slice(1).map((l) => {
  const [id, source, lot, exigence, statut, proprietaire, disposition, motif] = l.split(';');
  return { id, source, lot, exigence, statut, proprietaire, disposition, motif };
});
const known = new Set(rows.map((r) => r.id));
const orphans = [...byId.keys()].filter((k) => !known.has(k) && !/^T\d+[a-z]$/.test(k) && !/^L\d+-/.test(k));
if (orphans.length) { console.error(`Identifiants de test absents du registre docs/requirements.csv : ${orphans.sort().join(', ')}`); process.exit(2); }
// Exigences techniques dérivées (L<n>-*) : ajoutées depuis les tests eux-mêmes, lot lu dans l'identifiant.
for (const id of [...byId.keys()].filter((k) => !known.has(k) && /^L\d+-/.test(k)).sort()) {
  const lot = id.match(/^(L\d+)-/)?.[1] ?? 'L1';
  rows.push({ id, source: `CTO (dérivée ${lot})`, lot, exigence: byId.get(id)[0].title.replace(ID_RE, '').trim(), statut: 'HYPOTHESIS', proprietaire: 'CTO', disposition: '', motif: '' });
}
// Sous-identifiants (T31b, T31c…) rattachés à leur parent.
for (const [k, v] of byId) {
  const parent = k.match(/^(T\d+)[a-z]$/)?.[1];
  if (parent && known.has(parent)) (byId.get(parent) ?? byId.set(parent, []).get(parent)).push(...v);
}

const out = rows.map((r) => {
  const tests = byId.get(r.id) ?? [];
  let result;
  if (tests.length) result = tests.some((t) => t.status === 'FAIL') ? 'FAIL' : tests.every((t) => t.status === 'PASS') ? (r.disposition === 'PARTIAL' ? 'PARTIAL' : 'PASS') : 'NOT_RUN';
  else result = r.disposition && r.disposition !== 'PARTIAL' ? r.disposition : 'NOT_RUN';
  const preuve = tests.length ? [...new Set(tests.map((t) => `${t.file} (${t.runner})`))].join(' + ') : '';
  return { ...r, result, preuve, nTests: tests.length };
});

const count = (s) => out.filter((r) => r.result === s).length;
const totals = { PASS: count('PASS'), PARTIAL: count('PARTIAL'), FAIL: count('FAIL'), NOT_RUN: count('NOT_RUN'), BLOCKED: count('BLOCKED'), NOT_APPLICABLE: count('NOT_APPLICABLE') };
const ran = {
  vitest: { total: vitest.numTotalTests, passed: vitest.numPassedTests, failed: vitest.numFailedTests, start: new Date(vitest.startTime).toISOString() },
  playwright: { expected: pw.stats.expected, unexpected: pw.stats.unexpected, skipped: pw.stats.skipped, start: pw.stats.startTime },
};

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
const md = [
  '# Matrice de tests — KitchenOS',
  '',
  '> Fichier GÉNÉRÉ par `node scripts/build-matrix.mjs` à partir de `evidence/runs/vitest.json` et `evidence/runs/playwright.json`. Ne pas éditer à la main.',
  '> Un test non exécuté = NOT_RUN. PARTIAL = tests passés mais couverture partielle déclarée (motif). BLOCKED = dépendance externe non autorisée. NOT_APPLICABLE = hors MVP par décision du PRD. Aucun pourcentage d’avancement.',
  '',
  `Exécution vitest : ${ran.vitest.passed}/${ran.vitest.total} passés, ${ran.vitest.failed} échec(s) — ${ran.vitest.start}.`,
  `Exécution Playwright : ${ran.playwright.expected} passés, ${ran.playwright.unexpected} échec(s), ${ran.playwright.skipped} ignoré(s) — ${ran.playwright.start}.`,
  '',
  `Exigences : ${out.length} — PASS ${totals.PASS} · PARTIAL ${totals.PARTIAL} · FAIL ${totals.FAIL} · NOT_RUN ${totals.NOT_RUN} · BLOCKED ${totals.BLOCKED} · NOT_APPLICABLE ${totals.NOT_APPLICABLE}.`,
  '',
  `Par lot : ${[...new Set(out.map((r) => r.lot))].sort().map((l) => { const g = out.filter((r) => r.lot === l); return `${l} ${g.filter((r) => r.result === 'PASS').length}/${g.length} PASS`; }).join(' · ')}.`,
  '',
  '| ID | Source | Lot | Exigence | Statut exigence | Propriétaire | Résultat | Tests | Preuve | Note |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...out.map((r) => `| ${r.id} | ${esc(r.source)} | ${r.lot} | ${esc(r.exigence)} | ${r.statut} | ${esc(r.proprietaire)} | **${r.result}** | ${r.nTests} | ${esc(r.preuve)} | ${esc(r.motif)} |`),
  '',
].join('\n');
writeFileSync('docs/TEST_MATRIX.md', md);
writeFileSync('evidence/runs/matrix.csv', ['id;source;lot;statut_exigence;proprietaire;resultat;nb_tests;preuve;note',
  ...out.map((r) => [r.id, r.source, r.lot, r.statut, r.proprietaire, r.result, r.nTests, r.preuve, r.motif].join(';'))].join('\n') + '\n');
// Gabarit R11 execution/TRACEABILITY.csv : id,source,exigence,statut,chemin_code,test,preuve,blocage.
// chemin_code = répertoires de code exercés par les tests (paquet ou application du fichier de test), pas une revendication
// de couverture ligne à ligne. preuve = rapport d'exécution brut. blocage = motif de toute ligne non PASS.
const csvq = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const area = (file) => file.match(/^(packages\/[^/]+|apps\/[^/]+)/)?.[1] ?? (file.startsWith('tests/') ? 'scripts+docs (racine)' : file);
const runnerFile = (t) => (t.runner === 'vitest' ? 'evidence/runs/vitest.json' : 'evidence/runs/playwright.json');
mkdirSync('execution', { recursive: true });
writeFileSync('execution/TRACEABILITY.csv', ['id,source,exigence,statut,chemin_code,test,preuve,blocage',
  ...out.map((r) => {
    const tests = byId.get(r.id) ?? [];
    return [r.id, r.source, r.exigence, r.result,
      [...new Set(tests.map((t) => area(t.file)))].join(' + '),
      [...new Set(tests.map((t) => t.file))].join(' + '),
      [...new Set(tests.map(runnerFile))].join(' + '),
      r.result === 'PASS' ? '' : r.motif].map(csvq).join(',');
  })].join('\n') + '\n');
console.log(JSON.stringify({ requirements: out.length, ...totals, runs: ran }, null, 2));
if (totals.FAIL > 0) process.exit(1);
