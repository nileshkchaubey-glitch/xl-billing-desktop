import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanupAfterScenario } from './native-layout-cleanup.mjs';

test('original scenario failure survives failing cleanup', async () => {
  const original = new Error('WebView2 session was lost in DETAILS/6');
  const cleanup = new Error('invalid session id');
  const seen = [];
  const run = async () => {
    let failure;
    try {
      throw original;
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      await cleanupAfterScenario(
        failure,
        [
          {
            name: 'clear_draft',
            run: async () => {
              throw cleanup;
            },
          },
        ],
        (name, error) => seen.push({ name, error }),
      );
    }
  };
  await assert.rejects(run(), (error) => error === original);
  assert.deepEqual(seen, [{ name: 'clear_draft', error: cleanup }]);
});

test('cleanup failure is not hidden when the scenario succeeded', async () => {
  const cleanup = new Error('driver lost after successful layout');
  await assert.rejects(
    cleanupAfterScenario(undefined, [
      {
        name: 'refresh',
        run: async () => {
          throw cleanup;
        },
      },
    ]),
    (error) =>
      error instanceof AggregateError &&
      error.errors.length === 1 &&
      error.errors[0] === cleanup &&
      error.message.includes('refresh'),
  );
});

test('independent safe cleanup operations continue after a failure', async () => {
  const completed = [];
  const failures = [];
  await cleanupAfterScenario(
    new Error('original layout failure'),
    [
      {
        name: 'clear_draft',
        run: async () => {
          throw new Error('IPC lost');
        },
      },
      {
        name: 'restore_preferences',
        run: async () => {
          completed.push('preferences');
        },
      },
      {
        name: 'refresh',
        run: async () => {
          completed.push('refresh');
        },
      },
    ],
    (name) => failures.push(name),
  );
  assert.deepEqual(completed, ['preferences', 'refresh']);
  assert.deepEqual(failures, ['clear_draft']);
});

test('all cleanup operations succeeding does not introduce an error', async () => {
  const actions = [];
  await cleanupAfterScenario(undefined, [
    {
      name: 'clear_draft',
      run: async () => {
        actions.push('clear');
      },
    },
    {
      name: 'restore_preferences',
      run: async () => {
        actions.push('restore');
      },
    },
  ]);
  assert.deepEqual(actions, ['clear', 'restore']);
});
