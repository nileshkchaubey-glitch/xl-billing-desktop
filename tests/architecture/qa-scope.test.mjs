import assert from 'node:assert/strict';
import test from 'node:test';
import {
  selectHostedScope,
  selectLinuxScope,
} from '../../scripts/qa-check.mjs';

test('standalone Markdown updates can use the focused QA scope', () => {
  assert.equal(
    selectLinuxScope([
      'AGENTS.md',
      'README.md',
      'CHANGELOG.md',
      'docs/QA_PLAN.md',
    ]),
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

test('automatic hosted QA reduces coverage only for proven docs-only changes', () => {
  const base = 'a'.repeat(40);
  for (const event of ['push', 'pull_request']) {
    assert.equal(
      selectHostedScope(event, '', base, () => 'docs'),
      'docs',
    );
    assert.equal(
      selectHostedScope(event, '', base, () => 'full'),
      'full',
    );
    assert.equal(
      selectHostedScope(event, '', base, () => 'unexpected'),
      'full',
    );
  }
});

test('missing or failed hosted comparisons fall back to full coverage', () => {
  assert.equal(
    selectHostedScope('push', '', '', () => 'docs'),
    'full',
  );
  assert.equal(
    selectHostedScope('unexpected', '', 'base', () => 'docs'),
    'full',
  );
  assert.equal(
    selectHostedScope('pull_request', '', 'base', () => {
      throw new Error('missing or non-ancestor base');
    }),
    'full',
  );
});

test('manual full and invoice-scroll dispatch never use docs-only planning', () => {
  const unexpected = () =>
    assert.fail('manual run must not inspect changed paths');
  for (const scope of ['full', 'invoice-scroll']) {
    assert.equal(
      selectHostedScope('workflow_dispatch', scope, '', unexpected),
      scope,
    );
  }
  assert.throws(() =>
    selectHostedScope('workflow_dispatch', 'docs', '', unexpected),
  );
});
