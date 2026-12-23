import { expect, test, type Locator, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import type { Bootstrap, Invoice, Item } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from './helpers';

test.beforeEach(async ({ page }) => {
  if (!process.env.XL_SCROLL_DIAGNOSTICS) return;
  await page.addInitScript(() => {
    const events: unknown[] = [];
    const sample = (kind: string) => {
      const row = document.activeElement
        ?.closest('tr')
        ?.getBoundingClientRect();
      events.push({
        kind,
        time: performance.now(),
        scroll: scrollY,
        focus: document.activeElement?.getAttribute('aria-label'),
        row: row && { top: row.top, bottom: row.bottom, height: row.height },
        footer: document
          .querySelector('.invoice-actions')
          ?.getBoundingClientRect().top,
        height: document.documentElement.scrollHeight,
      });
      if (events.length > 100) events.shift();
    };
    Object.assign(window, { __scrollEvents: events });
    const scrollBy = window.scrollBy.bind(window);
    window.scrollBy = ((x: number | ScrollToOptions, y?: number) => {
      sample('scrollBy ' + JSON.stringify([x, y]) + ' ' + new Error().stack);
      if (typeof x === 'object') scrollBy(x);
      else scrollBy(x, y ?? 0);
    }) as typeof window.scrollBy;
    for (const kind of ['focusin', 'focusout', 'scroll'])
      document.addEventListener(kind, () => sample(kind), true);
  });
});
test.afterEach(async ({ page }, info) => {
  if (!process.env.XL_SCROLL_DIAGNOSTICS) return;
  const events = await page.evaluate(
    () => (window as unknown as { __scrollEvents: unknown[] }).__scrollEvents,
  );
  console.log(
    'SCROLL_DIAGNOSTIC ' + JSON.stringify({ test: info.title, events }),
  );
});

test('long Unit stays fully visible inside its cell through viewport resizing', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party } = await seedMasters(request);
  const unit = 'W'.repeat(30);
  const item = await backendCommand<Item>(request, 'create_item', {
    input: {
      name: 'Synthetic Long Unit Item',
      unit,
      saleRatePaise: '420',
      qtyPrecision: 0,
      brand: '',
      packing: '',
    },
  });
  expect(item.unit).toBe(unit);
  await backendCommand(request, 'save_preferences', {
    input: {
      density: 'COMFORTABLE',
      salesColumns: 'STANDARD',
      entryColumns: 'STANDARD',
    },
  });
  await backendCommand(request, 'save_draft', {
    input: syntheticInvoice(party, item, 'long-unit'),
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  await expect(page.locator('.line-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.unit-badge')).toHaveText(unit);
  await expect(page.getByLabel('Final Qty 1', { exact: true })).toHaveText(
    '25',
  );
  const received = page.getByLabel('Received now (₹)', { exact: true });
  await received.focus();
  await page.evaluate(() => document.fonts.ready);

  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(received).toBeFocused();
    // Inspect text ranges, not just the badge box: clipping is not a valid fix.
    const geometry = await page
      .locator('.unit-badge')
      .evaluate(async (badge) => {
        const cell = badge.closest('td')!;
        const measure = () => {
          const bounds = cell.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(badge);
          const fragments = [...range.getClientRects()];
          const inside = (r: DOMRect, b: DOMRect) =>
            r.left >= b.left &&
            r.right <= b.right &&
            r.top >= b.top &&
            r.bottom <= b.bottom;
          const adjacent = [...cell.parentElement!.querySelectorAll('td')]
            .filter((node) => node !== cell)
            .map((node) => node.getBoundingClientRect());
          let fullTextVisible = fragments.length > 0;
          for (
            let node: Element | null = badge;
            node;
            node = node.parentElement
          ) {
            const css = getComputedStyle(node);
            const box = node.getBoundingClientRect();
            const left = box.left + node.clientLeft;
            const top = box.top + node.clientTop;
            fullTextVisible &&= fragments.every(
              (r) =>
                (!/hidden|clip|scroll|auto/.test(css.overflowX) ||
                  (r.left >= left && r.right <= left + node!.clientWidth)) &&
                (!/hidden|clip|scroll|auto/.test(css.overflowY) ||
                  (r.top >= top && r.bottom <= top + node!.clientHeight)),
            );
          }
          return {
            text: badge.textContent,
            fragments: fragments.map((r) => [r.left, r.top, r.right, r.bottom]),
            insideCell:
              fragments.length > 0 && fragments.every((r) => inside(r, bounds)),
            fullTextVisible:
              fullTextVisible &&
              fragments.every(
                (r) =>
                  r.left >= 0 &&
                  r.right <= innerWidth &&
                  r.top >= 0 &&
                  r.bottom <= innerHeight,
              ),
            overlapsAdjacent: fragments.some((r) =>
              adjacent.some(
                (b) =>
                  r.left < b.right &&
                  r.right > b.left &&
                  r.top < b.bottom &&
                  r.bottom > b.top,
              ),
            ),
            pageOverflow: document.documentElement.scrollWidth > innerWidth,
          };
        };
        let previous = '',
          stableFrames = 0;
        for (let frame = 0; frame < 120; frame++) {
          await new Promise(requestAnimationFrame);
          const sample = measure();
          const key = JSON.stringify(sample);
          stableFrames = key === previous ? stableFrames + 1 : 0;
          if (stableFrames >= 2) return { stable: true, ...sample };
          previous = key;
        }
        return { stable: false, ...measure() };
      });
    expect(geometry.stable, JSON.stringify(geometry)).toBe(true);
    expect(geometry.text).toBe(unit);
    expect(geometry.insideCell, JSON.stringify(geometry)).toBe(true);
    expect(geometry.fullTextVisible, JSON.stringify(geometry)).toBe(true);
    expect(geometry.overlapsAdjacent, JSON.stringify(geometry)).toBe(false);
    expect(geometry.pageOverflow).toBe(false);
    await expect(received).toBeFocused();
  }
  await page.getByLabel('Qty 1', { exact: true }).focus();
  await page.keyboard.press('Tab');
  await expectClearOfActions(page, page.getByLabel('Rate 1', { exact: true }));
});

for (const scale of [1.25, 1.5]) {
  test.describe(`Details horizontal return at ${scale * 100}% simulated scaling`, () => {
    test.use({
      viewport: {
        width: Math.round(1366 / scale),
        height: Math.round(768 / scale),
      },
      deviceScaleFactor: scale,
    });
    test('Rate Enter reveals the next Item in both page and horizontal table scrolling', async ({
      page,
      request,
    }) => {
      expect((await request.post('/__test/reset')).ok()).toBe(true);
      const { party, items } = await seedMasters(request);
      await backendCommand(request, 'save_preferences', {
        input: {
          density: 'COMFORTABLE',
          salesColumns: 'STANDARD',
          entryColumns: 'DETAILS',
        },
      });
      await backendCommand(request, 'save_draft', {
        input: syntheticInvoice(party, items[0], 'horizontal-return', 8),
      });
      await page.goto('/');
      await page.getByRole('button', { name: 'Resume draft' }).click();
      await page.getByLabel('Rate 8', { exact: true }).focus();
      await page.locator('.line-table-wrap').evaluate((node) => {
        node.scrollLeft = node.scrollWidth;
      });
      await page.keyboard.press('Enter');
      const input = page.getByRole('combobox', { name: 'Item 9', exact: true });
      await expectClearOfActions(page, input);
      const bounds = await input.evaluate((node) => {
        const r = node.getBoundingClientRect(),
          g = node.closest('.line-table-wrap')!.getBoundingClientRect();
        return {
          left: r.left,
          right: r.right,
          gridLeft: g.left,
          gridRight: g.right,
        };
      });
      expect(bounds.left).toBeGreaterThanOrEqual(bounds.gridLeft);
      expect(bounds.right).toBeLessThanOrEqual(bounds.gridRight);
      await expect(input).toBeInViewport({ ratio: 1 });
      await page.keyboard.type(items[0].name);
      await page.keyboard.press('Enter');
      await expectClearOfActions(
        page,
        page.getByLabel('Packs 9', { exact: true }),
      );
      expect(
        await page
          .locator('.line-table-wrap')
          .evaluate((node) => node.scrollTop),
      ).toBe(0);
    });
  });
}

async function expectClearOfActions(page: Page, control: Locator) {
  await expect(control).toBeFocused();
  // Native focus scrolling and scroll anchoring may finish on a later frame.
  // Establish a settled row before attributing any movement to the next key.
  const bounds = await control.evaluate(async (node) => {
    const measure = () => {
      const row =
        node.closest('tr')?.getBoundingClientRect() ??
        node.getBoundingClientRect();
      return {
        top: row.top,
        bottom: row.bottom,
        // On a small window the totals are a strip above the Save bar (#208).
        usableBottom: Math.min(
          ...['.invoice-actions', '.invoice-side']
            .map((name) => document.querySelector(name)!)
            .filter(
              (bar) =>
                bar.matches('.invoice-actions') ||
                getComputedStyle(bar).position === 'fixed',
            )
            .map((bar) => bar.getBoundingClientRect().top),
        ),
        scroll: scrollY,
      };
    };
    let previous = '';
    let stableFrames = 0;
    for (let frame = 0; frame < 120; frame++) {
      await new Promise(requestAnimationFrame);
      const sample = measure();
      const key = JSON.stringify(sample);
      stableFrames = key === previous ? stableFrames + 1 : 0;
      if (stableFrames >= 3) return { stable: true, ...sample };
      previous = key;
    }
    return { stable: false, ...measure() };
  });
  expect(bounds.stable, JSON.stringify(bounds)).toBe(true);
  expect(bounds.top).toBeGreaterThanOrEqual(0);
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.usableBottom);
  await expect(
    page.getByRole('button', { name: 'Save invoice F8', exact: true }),
  ).toBeInViewport({ ratio: 1 });
  return bounds;
}

test.describe('Draft autosave layout stability at 150% simulated scaling', () => {
  test.use({ viewport: { width: 911, height: 512 }, deviceScaleFactor: 1.5 });
  test('keeps the focused row stable when the autosave label changes', async ({
    page,
    request,
  }) => {
    expect((await request.post('/__test/reset')).ok()).toBe(true);
    const { party, items } = await seedMasters(request);
    await backendCommand(request, 'save_preferences', {
      input: {
        density: 'COMFORTABLE',
        salesColumns: 'STANDARD',
        entryColumns: 'DETAILS',
      },
    });
    await backendCommand(request, 'save_draft', {
      input: syntheticInvoice(party, items[0], 'autosave-layout', 8),
    });
    let releaseSave = () => {};
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    await page.route('**/__test/command', async (route) => {
      if (route.request().postDataJSON().command === 'save_draft')
        await saveGate;
      await route.continue();
    });
    try {
      await page.goto('/');
      await page.getByRole('button', { name: 'Resume draft' }).click();
      await expect(page.locator('.line-table tbody tr')).toHaveCount(8);
      await expect(page.locator('.draft-chip')).toHaveText(/Saving draft/);
      await expect(
        page
          .getByRole('region', { name: 'Party recent invoices' })
          .getByText('No invoice history', { exact: true }),
      ).toHaveCount(1);
      await page.evaluate(() => document.fonts.ready);
      const qty = page.getByLabel('Qty 1', { exact: true });
      await qty.focus();
      const before = await expectClearOfActions(page, qty);
      const headingBefore = await page
        .locator('.new-sale-heading')
        .boundingBox();
      releaseSave();
      await expect(page.locator('.draft-chip')).toHaveText(
        'Draft saved on this device',
      );
      await expect(qty).toBeFocused();
      await qty.press('Enter');
      const after = await expectClearOfActions(
        page,
        page.getByLabel('Rate 1', { exact: true }),
      );
      const headingAfter = await page
        .locator('.new-sale-heading')
        .boundingBox();
      expect(headingAfter!.height).toBeCloseTo(headingBefore!.height, 0);
      expect(after.top).toBeCloseTo(before.top, 0);
      expect(after.bottom).toBeCloseTo(before.bottom, 0);
      const state = await backendCommand<Bootstrap>(request, 'bootstrap');
      expect(state.invoices).toHaveLength(0);
      expect(state.draft?.lines).toHaveLength(8);
      expect(state.draft?.lines[0].qty).toBe('25');
    } finally {
      releaseSave();
    }
  });
});

// Logical viewport + DPR emulation exercises reduced workspace, not Windows DPI.
for (const display of [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  for (const scale of [1, 1.25, 1.5]) {
    const viewport = {
      width: Math.round(display.width / scale),
      height: Math.round(display.height / scale),
    };
    test.describe(`${display.width}x${display.height} at ${scale * 100}% simulated scaling`, () => {
      test.use({ viewport, deviceScaleFactor: scale });
      for (const entryColumns of ['STANDARD', 'DETAILS'] as const) {
        for (const count of [1, 6, 8, 15, 40]) {
          test(`${entryColumns} ${count} rows use the page and keep keyboard entry clear of pinned actions`, async ({
            page,
            request,
          }, testInfo) => {
            expect((await request.post('/__test/reset')).ok()).toBe(true);
            const { party, items } = await seedMasters(request);
            await backendCommand(request, 'save_preferences', {
              input: {
                density: 'COMFORTABLE',
                salesColumns: 'STANDARD',
                entryColumns,
              },
            });
            const draft = syntheticInvoice(
              party,
              items[0],
              `page-${count}`,
              count,
            );
            draft.receivedPaise = '5000';
            await backendCommand(request, 'save_draft', { input: draft });
            await page.goto('/');
            await page.getByRole('button', { name: 'Resume draft' }).click();
            await expect(page.locator('.line-table tbody tr')).toHaveCount(
              count,
            );
            // The approved Focus Mode defaults to a collapsed history disclosure.
            // Wait for its real async response without expanding or changing the layout.
            const history = page.getByRole('region', {
              name: 'Party recent invoices',
            });
            await expect(history.locator('details')).toHaveJSProperty(
              'open',
              false,
            );
            await expect(
              history.getByText('No invoice history', { exact: true }),
            ).toHaveCount(1);
            await expect(
              history.getByText('No invoice history', { exact: true }),
            ).toBeHidden();
            await page.evaluate(() => document.fonts.ready);
            await page.getByLabel('Bill date', { exact: true }).click();
            await page.evaluate(() => window.scrollTo(0, 0));
            await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
            const metrics = await page.evaluate(() => {
              const grid = document.querySelector('.line-table-wrap')!;
              const rows = [...grid.querySelectorAll('tbody tr')].map((row) => {
                const box = row.getBoundingClientRect();
                return { top: box.top, bottom: box.bottom, height: box.height };
              });
              const side = document.querySelector('.invoice-side')!;
              const sideTop =
                getComputedStyle(side).position === 'fixed'
                  ? side.getBoundingClientRect().top
                  : Infinity;
              const box = grid.getBoundingClientRect();
              const footer = document
                .querySelector('.invoice-actions')!
                .getBoundingClientRect();
              return {
                rows,
                grid: {
                  top: box.top,
                  right: box.right,
                  bottom: box.bottom,
                  height: grid.clientHeight,
                  scrollHeight: grid.scrollHeight,
                  scrollTop: grid.scrollTop,
                },
                editorInlineSize: (() => {
                  const editor = document.querySelector('.editor-content')!;
                  const style = getComputedStyle(editor);
                  return (
                    editor.clientWidth -
                    parseFloat(style.paddingLeft) -
                    parseFloat(style.paddingRight)
                  );
                })(),
                summaryTop: document
                  .querySelector('.summary')!
                  .getBoundingClientRect().top,
                summaryLeft: document
                  .querySelector('.summary')!
                  .getBoundingClientRect().left,
                summaryBottom: document
                  .querySelector('.summary')!
                  .getBoundingClientRect().bottom,
                footerTop: footer.top,
                documentWidth: document.documentElement.scrollWidth,
                documentHeight: document.documentElement.scrollHeight,
                visibleRows: rows.filter(
                  (row) =>
                    row.top >= 0 && row.bottom <= Math.min(footer.top, sideTop),
                ).length,
                dpr: devicePixelRatio,
              };
            });
            expect(metrics.grid.scrollHeight).toBeLessThanOrEqual(
              metrics.grid.height + 1,
            );
            expect(metrics.grid.scrollTop).toBe(0);
            // The totals stand beside the items, or on a small window in a strip
            // right above the Save bar. They are always in view (#208).
            expect(metrics.summaryTop).toBeGreaterThanOrEqual(0);
            expect(metrics.summaryBottom).toBeLessThanOrEqual(
              metrics.footerTop,
            );
            if (metrics.editorInlineSize >= 1240) {
              expect(metrics.summaryLeft).toBeGreaterThanOrEqual(
                metrics.grid.right,
              );
              expect(metrics.summaryTop).toBeLessThan(metrics.grid.bottom);
            } else
              expect(metrics.footerTop - metrics.summaryTop).toBeLessThan(100);
            expect(metrics.documentWidth).toBeLessThanOrEqual(viewport.width);
            for (const [index, row] of metrics.rows.entries()) {
              expect(row.height).toBeLessThanOrEqual(64);
              if (index)
                expect(row.top).toBeCloseTo(metrics.rows[index - 1].bottom, 0);
            }
            // 15 low rows (#208) fit a 1080px window; 40 rows never do.
            if (count >= 40 || metrics.visibleRows < count)
              expect(metrics.documentHeight).toBeGreaterThan(viewport.height);
            await writeFile(
              testInfo.outputPath('geometry.json'),
              JSON.stringify(
                {
                  display,
                  scale,
                  viewport,
                  entryColumns,
                  count,
                  kind: 'Browser viewport and DPR simulation; not actual Windows DPI',
                  metrics,
                },
                null,
                2,
              ),
            );
            await page.screenshot({ path: testInfo.outputPath('rows.png') });
            // Every row must be reachable. Moving within a visible row must not recenter the page.
            let greatestRowScroll = 0;
            for (let row = 1; row <= count; row++) {
              const qty = page.getByLabel(`Qty ${row}`, { exact: true });
              await qty.focus();
              const before = await expectClearOfActions(page, qty);
              // Exercise the application's keyboard transition, which deliberately
              // prevents browser-driven recentering of an already visible row.
              await qty.press('Enter');
              await expect(
                page.getByLabel(`Rate ${row}`, { exact: true }),
              ).toBeFocused();
              const after = await expectClearOfActions(
                page,
                page.getByLabel(`Rate ${row}`, { exact: true }),
              );
              // Async content can grow above this row while browser anchoring
              // increases scrollY by the same amount. Its viewport position must
              // remain unchanged: test what the operator sees, not document Y.
              expect(after.top).toBeCloseTo(before.top, 0);
              expect(after.bottom).toBeCloseTo(before.bottom, 0);
              greatestRowScroll = Math.max(
                greatestRowScroll,
                before.scroll,
                after.scroll,
              );
            }
            // A compact layout may fit all 15 rows in a 1080px viewport even when
            // the page has extra content below. Require actual page movement only
            // when keyboard entry must reveal a row outside the initial usable area.
            if (metrics.visibleRows < count)
              expect(greatestRowScroll).toBeGreaterThan(0);
            await writeFile(
              testInfo.outputPath('row-scroll.json'),
              JSON.stringify(
                {
                  initiallyVisibleRows: metrics.visibleRows,
                  count,
                  greatestRowScroll,
                },
                null,
                2,
              ),
            );
            const input = page.getByRole('combobox', {
              name: `Item ${count}`,
              exact: true,
            });
            await input.focus();
            await page.keyboard.press('ArrowDown');
            const list = page.getByRole('listbox', {
              name: `Item ${count} choices`,
              exact: true,
            });
            await expect(list).toBeVisible();
            if (entryColumns === 'DETAILS') {
              await page.locator('.line-table-wrap').evaluate((node) => {
                node.scrollLeft = node.scrollWidth;
              });
              await page.locator('.line-table-wrap').evaluate((node) => {
                node.scrollLeft = 0;
              });
            }
            await expect
              .poll(async () => {
                const anchor = await input.boundingBox();
                const popup = await page
                  .locator('.autocomplete-options')
                  .boundingBox();
                return Math.abs(anchor!.x - popup!.x);
              })
              .toBeLessThanOrEqual(1);
            // Popup tracks real page scrolling, including when all rows initially fit.
            // Move toward available scroll space rather than scrolling up from zero.
            const popupScroll = await page.evaluate(() => {
              const before = scrollY;
              const maximum =
                document.documentElement.scrollHeight - innerHeight;
              const delta =
                before > 0 ? -Math.min(before, 12) : Math.min(maximum, 12);
              window.scrollBy(0, delta);
              return { before, delta };
            });
            if (popupScroll.delta !== 0)
              await expect
                .poll(() => page.evaluate(() => scrollY))
                .not.toBe(popupScroll.before);
            for (let index = 0; index < 3; index++)
              await page.keyboard.press('ArrowDown');
            const option = page.locator(
              '[role="option"][aria-selected="true"]',
            );
            await expect(option).toBeInViewport({ ratio: 1 });
            expect(
              await option.evaluate((node) => {
                const r = node.getBoundingClientRect();
                return node.contains(
                  document.elementFromPoint(
                    r.left + r.width / 2,
                    r.top + r.height / 2,
                  ),
                );
              }),
            ).toBe(true);
            const popup = await page
              .locator('.autocomplete-options')
              .boundingBox();
            const footer = await page.locator('.invoice-actions').boundingBox();
            expect(popup!.y).toBeGreaterThanOrEqual(0);
            expect(popup!.y + popup!.height).toBeLessThanOrEqual(footer!.y);
            await page.screenshot({
              path: testInfo.outputPath('focused-popup.png'),
            });
            await page.keyboard.press('Escape');
            await expect(list).toBeHidden();
            if (count === 8) {
              await page.getByLabel(`Rate ${count}`, { exact: true }).focus();
              await page.keyboard.press('Enter');
              const added = page.getByRole('combobox', {
                name: `Item ${count + 1}`,
                exact: true,
              });
              await expectClearOfActions(page, added);
              await page.keyboard.type(items[0].name);
              await page.keyboard.press('Enter');
              await expectClearOfActions(
                page,
                page.getByLabel(`Packs ${count + 1}`, { exact: true }),
              );
              await page
                .getByRole('button', {
                  name: `Remove row ${count + 1}`,
                  exact: true,
                })
                .click();
              await expect(page.locator('.line-table tbody tr')).toHaveCount(
                count,
              );
              await assertNoSeriousAccessibilityIssues(page);
            }
            await page
              .getByLabel('Received now (₹)', { exact: true })
              .scrollIntoViewIfNeeded();
            await page.getByLabel('Received now (₹)', { exact: true }).focus();
            await expect(
              page.getByLabel('Received now (₹)', { exact: true }),
            ).toBeInViewport({ ratio: 1 });
            await page.evaluate(() =>
              window.scrollTo(0, document.documentElement.scrollHeight),
            );
            // The document can scroll even when every entry row initially fits.
            // Verify the page reaches its scroll end rather than inferring movement from row count.
            if (metrics.documentHeight > viewport.height)
              await expect
                .poll(() =>
                  page.evaluate(() => {
                    const maximum =
                      document.documentElement.scrollHeight - innerHeight;
                    return maximum > 0 && Math.abs(scrollY - maximum) <= 1;
                  }),
                )
                .toBe(true);
            const summary = await page.locator('.summary').boundingBox();
            expect(summary!.y + summary!.height).toBeLessThanOrEqual(footer!.y);
            if (count === 8 || count === 40) {
              // Exact arithmetic, receipt, draft restart and both save shortcuts.
              await page
                .getByLabel(`Packs ${count}`, { exact: true })
                .fill('3');
              await expect(
                page.getByLabel(`Final Qty ${count}`, { exact: true }),
              ).toHaveText('75');
              await expect
                .poll(
                  async () =>
                    (await backendCommand<Bootstrap>(request, 'bootstrap'))
                      .draft?.editorState?.lines[count - 1]?.packs,
                )
                .toBe('3');
              await request.post('/__test/restart');
              await page.reload();
              await page.getByRole('button', { name: 'Resume draft' }).click();
              await expect(
                page.getByLabel(`Packs ${count}`, { exact: true }),
              ).toHaveValue('3');
              await page.keyboard.press(count === 8 ? 'F8' : 'F9');
              await expect(
                page.getByRole('button', {
                  name: 'Print invoice',
                  exact: true,
                }),
              ).toBeVisible();
              const state = await backendCommand<Bootstrap>(
                request,
                'bootstrap',
              );
              expect(state.invoices).toHaveLength(1);
              expect(state.draft).toBeNull();
              const invoice = await backendCommand<Invoice>(
                request,
                'get_invoice',
                { id: state.invoices[0].id },
              );
              expect(invoice.lines).toHaveLength(count);
              expect(invoice.totalPaise).toBe(String((count + 2) * 10500));
              expect(invoice.receivedPaise).toBe('5000');
              expect(invoice.balancePaise).toBe(
                String((count + 2) * 10500 - 5000),
              );
            }
          });
        }
      }
    });
  }
}
