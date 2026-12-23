/** Native Windows acceptance scenario: Native page scrolling and unclipped choices for 1 to 40 rows. Uses helpers from native-harness.mjs. */
import { cleanupAfterScenario } from './native-layout-cleanup.mjs';
import assert from 'node:assert/strict';
import {
  elementKey,
  partyInput,
  fixtures,
  report,
  session,
  application,
  command,
  execute,
  until,
  native,
  start,
  stop,
  field,
  button,
  click,
  active,
  expectActive,
  press,
  type,
  replace,
  layout,
} from './native-harness.mjs';

export const pageScrollingAndChoices = async () => {
  const before = await native('bootstrap');
  const preferences = await native('get_preferences');
  const item = before.items.find((row) => row.name === fixtures[0].name);
  const party = before.parties.find((row) => row.name === partyInput.name);
  const results = [];
  let originalFailure;
  const progress = {
    entryColumns: null,
    rowCount: null,
    phase: 'open-sales',
  };
  try {
    await click(await button('Sale'));
    for (const entryColumns of ['STANDARD', 'DETAILS']) {
      progress.entryColumns = entryColumns;
      progress.rowCount = null;
      progress.phase = 'save-entry-column-preferences';
      await native('save_preferences', {
        input: { ...preferences, entryColumns },
      });
      for (const count of [1, 6, 8, 15, 40]) {
        progress.rowCount = count;
        progress.phase = 'seed-synthetic-draft';
        const seededCount = Math.max(1, count - 1);
        await until(
          () =>
            execute(() => !document.querySelector('input[aria-label="Party"]')),
          'Fixture seeding requires the previous invoice editor to be unmounted',
        );
        await native('save_draft', {
          input: {
            idempotencyKey: `native-scroll-${entryColumns}-${count}`,
            partyId: party.id,
            invoiceDate: before.invoices[0]?.invoiceDate ?? '2026-10-15',
            dueDate: null,
            notes: 'Synthetic scrolling regression',
            lines: Array.from({ length: seededCount }, () => ({
              itemId: item.id,
              packs: '',
              qty: '25',
              ratePaise: '420',
            })),
            discount: { kind: 'AMOUNT', value: '0' },
            receivedPaise: '5000',
            paymentMethod: 'Cash',
          },
        });
        const seeded = (await native('bootstrap')).draft;
        assert.equal(
          seeded.idempotencyKey,
          `native-scroll-${entryColumns}-${count}`,
        );
        assert.equal(seeded.lines.length, seededCount);
        // Reopen from SQLite rather than racing a WebDriver refresh with
        // the previous renderer's dialog and draft lifecycle.
        progress.phase = 'stop-native-for-draft-restart';
        await stop();
        progress.phase = 'start-native-for-draft-restart';
        await start();
        progress.phase = 'resume-draft-from-sqlite';
        await click(await button('Resume draft'));
        await until(
          () =>
            execute(
              (expected) =>
                document.querySelectorAll('.line-table tbody tr').length ===
                expected,
              seededCount,
            ),
          'Seeded draft rows did not render after the explicit restart',
        );
        // Use the production focus/scroll handler through normal Tab
        // navigation before testing Enter-to-add and popup placement.
        progress.phase = 'keyboard-focus-to-last-rate';
        await press('F2');
        for (let tab = 0; tab < count * 6 + 10; tab++) {
          if (
            (await active())[elementKey] ===
            (await field(`Rate ${seededCount}`))[elementKey]
          )
            break;
          await press('Tab');
        }
        await expectActive(`Rate ${seededCount}`);
        if (count > 1) await press('Enter');
        else for (let tab = 0; tab < 3; tab++) await press('Tab', 'Shift');
        await expectActive(`Item ${count}`);
        progress.phase = 'autocomplete-choice-navigation';
        await type('Synthetic Item');
        for (let down = 0; down < 7; down++) await press('ArrowDown');
        const viewports = [];
        for (const size of [
          { width: 1366, height: 768 },
          { width: 1920, height: 1080 },
        ]) {
          progress.phase = `layout-and-choice-${size.width}x${size.height}`;
          await layout(count, size.width, size.height, entryColumns);
          const metrics = await execute(() => {
            const box = (node) => {
              const r = node.getBoundingClientRect();
              return {
                top: r.top,
                bottom: r.bottom,
                left: r.left,
                right: r.right,
              };
            };
            const input = document.activeElement;
            const popup = document.querySelector('.autocomplete-options');
            const option = popup.querySelector('[aria-selected="true"]');
            const grid = document.querySelector('.line-table-wrap');
            const r = option.getBoundingClientRect();
            return {
              input: box(input),
              grid: box(grid),
              header: box(grid.querySelector('thead')),
              popup: box(popup),
              option: box(option),
              footer: box(document.querySelector('.invoice-actions')),
              hit: option.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              ),
              gridScrollTop: grid.scrollTop,
              pageScrollTop: scrollY,
              gridHeight: grid.clientHeight,
              gridScrollHeight: grid.scrollHeight,
            };
          });
          assert.ok(
            metrics.input.top >= Math.max(0, metrics.header.bottom) &&
              metrics.input.bottom <= metrics.footer.top,
            `Focused Item is clipped: ${JSON.stringify(metrics)}`,
          );
          assert.ok(
            metrics.popup.top >= 0 &&
              metrics.popup.bottom <= metrics.footer.top,
            `Choices overlap fixed actions: ${JSON.stringify(metrics)}`,
          );
          assert.ok(
            metrics.option.top >= metrics.popup.top &&
              metrics.option.bottom <= metrics.popup.bottom &&
              metrics.hit,
            `Keyboard choice is clipped: ${JSON.stringify(metrics)}`,
          );
          assert.ok(
            metrics.gridScrollHeight <= metrics.gridHeight + 1,
            'No nested vertical item scrolling',
          );
          assert.equal(metrics.gridScrollTop, 0);
          // 15 low rows (#208) can fit a 1080px window; 40 rows never do.
          if (
            count >= 40 ||
            metrics.input.bottom + metrics.pageScrollTop > metrics.footer.top
          )
            assert.ok(
              metrics.pageScrollTop > 0,
              'New row must reveal itself in the main page',
            );
          viewports.push(metrics);
        }
        progress.phase = 'commit-autocomplete-choice';
        await press('Escape');
        await replace(fixtures[0].name);
        await press('Enter');
        await expectActive(`Packs ${count}`);
        await until(async () => {
          const draft = (await native('bootstrap')).draft;
          return (
            draft?.lines.length === count &&
            draft.lines[count - 1].itemId === item.id
          );
        }, 'Latest synthetic scrolling draft was not persisted');
        results.push({ count, entryColumns, viewports });
        progress.phase = 'discard-synthetic-invoice';
        await click(await button('Cancel / Back'));
        await click(await button('Discard'));
        await until(
          () =>
            execute(() => !document.querySelector('input[aria-label="Party"]')),
          'Synthetic scrolling editor was not discarded through its normal UI',
        );
        assert.equal((await native('bootstrap')).draft, null);
      }
    }
  } catch (error) {
    originalFailure = error;
    report.nativeLayoutFailure = {
      ...progress,
      sessionPresent: Boolean(session),
      applicationPid: application?.pid ?? null,
      applicationExitCode: application?.exitCode ?? null,
      completedCases: results.map(({ count, entryColumns }) => ({
        count,
        entryColumns,
      })),
      originalError: error.stack ?? String(error),
    };
    throw error;
  } finally {
    await cleanupAfterScenario(
      originalFailure,
      session
        ? [
            { name: 'clear_draft', run: () => native('clear_draft') },
            {
              name: 'restore_preferences',
              run: () => native('save_preferences', { input: preferences }),
            },
            {
              name: 'refresh',
              // The next check starts in New Sale, so wait until it is open.
              run: async () => {
                await command('POST', '/refresh', {});
                await until(
                  () =>
                    execute(
                      () =>
                        !!document.querySelector('input[aria-label="Party"]'),
                    ),
                  'New Sale did not open after the reload',
                );
              },
            },
          ]
        : [
            {
              name: 'missing_driver_session',
              run: async () => {
                throw new Error(
                  'No active WebDriver session; native cleanup cannot run',
                );
              },
            },
          ],
      (name, error) => {
        report.nativeLayoutCleanupErrors ??= [];
        report.nativeLayoutCleanupErrors.push({
          name,
          error: error.stack ?? String(error),
        });
      },
    );
  }
  assert.deepEqual((await native('bootstrap')).invoices, before.invoices);
  return { cases: results, financialRecordsUnchanged: true };
};
