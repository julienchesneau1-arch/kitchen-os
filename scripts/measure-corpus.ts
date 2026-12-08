/**
 * Mesure CAT-02 sur le corpus synthétique figé → evidence/corpus/cat-02-coverage.json.
 * Exécution : npx vitest run --config scripts/vitest.scripts.config.ts (cf. README).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { measureCoverage } from '@kitchenos/assist';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { content, CORPUS_VERSION, layoutCorpus } from '@kitchenos/fixtures';

it('measure corpus coverage', async () => {
  const cases = layoutCorpus().map((c) => ({ id: c.id, description: c.description, content: content(c.id, c.room), needs: c.needs }));
  const report = await measureCoverage(CORPUS_VERSION, cases, GENERIC_CATALOG);
  mkdirSync('evidence/corpus', { recursive: true });
  writeFileSync('evidence/corpus/cat-02-coverage.json', JSON.stringify(report, null, 2) + '\n');
  console.log(`CAT-02 : ${report.covered}/${report.total} (${report.rate})`);
});
