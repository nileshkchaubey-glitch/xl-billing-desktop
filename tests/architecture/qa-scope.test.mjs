import assert from 'node:assert/strict';
import test from 'node:test';
import { selectLinuxScope } from '../../scripts/qa-check.mjs';

test('standalone Markdown updates can use the focused QA scope', () => {
  assert.equal(
    selectLinuxScope(['README.md', 'CHANGELOG.md', 'docs/QA_PLAN.md']),
    'docs',
  );
});

test('uncertain, mixed and code changes receive full Linux coverage', () => {
  for (const paths of [
    [],
    ['docs/QA_PLAN.md', 'packages/contracts/src/index.ts'],
    ['.github/workflows/quality.yml'],
    ['docs/results.json'],
    ['tests/windows/README.md'],
  ]) {
    assert.equal(selectLinuxScope(paths), 'full', JSON.stringify(paths));
  }
});
