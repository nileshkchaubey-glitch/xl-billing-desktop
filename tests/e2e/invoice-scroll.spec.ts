import { expect, test } from '@playwright/test';
import type { Bootstrap, Invoice } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from './helpers';

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  for (const entryColumns of ['STANDARD', 'DETAILS'] as const) {
    for (const count of [3, 7, 41]) {
      test(`${entryColumns} ${count} rows auto-scroll and keyboard choices clear fixed actions at ${viewport.width}x${viewport.height}`, async ({
        page,
        request,
      }, testInfo) => {
        await request.post('/__test/reset');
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
          `scroll-${count}`,
          count - 1,
        );
        draft.receivedPaise = '5000';
        await backendCommand(request, 'save_draft', { input: draft });
        await page.setViewportSize(viewport);
        await page.goto('/');
        await page.getByRole('button', { name: 'Resume draft' }).click();
        await page.getByLabel(`Rate ${count - 1}`, { exact: true }).focus();
        await page.keyboard.press('Enter');
        const input = page.getByRole('combobox', {
          name: `Item ${count}`,
          exact: true,
        });
        await expect(input).toBeFocused();
        await input.fill('Demo');
        const list = page.getByRole('listbox', {
          name: `Item ${count} choices`,
          exact: true,
        });
        await expect(list).toBeVisible();
        if (entryColumns === 'DETAILS') {
          await page.locator('.line-table-wrap').evaluate((node) => {
            node.scrollLeft = node.scrollWidth;
          });
          await expect
            .poll(async () => {
              const anchor = await input.boundingBox();
              const popup = await page
                .locator('.autocomplete-options')
                .boundingBox();
              return Math.abs(anchor!.x - popup!.x);
            })
            .toBeLessThanOrEqual(1);
        }
        const metrics = await input.evaluate((element) => {
          const rect = (node: Element) => {
            const r = node.getBoundingClientRect();
            return {
              top: r.top,
              bottom: r.bottom,
              left: r.left,
              right: r.right,
            };
          };
          const grid = document.querySelector('.line-table-wrap')!;
          return {
            input: rect(element),
            grid: rect(grid),
            header: rect(grid.querySelector('thead')!),
            footer: rect(document.querySelector('.invoice-actions')!),
            summary: rect(document.querySelector('.summary')!),
            scrollTop: grid.scrollTop,
            height: grid.clientHeight,
            scrollHeight: grid.scrollHeight,
            documentWidth: document.documentElement.scrollWidth,
          };
        });
        expect(metrics.summary.bottom).toBeLessThanOrEqual(metrics.footer.top);
        expect(metrics.summary.top).toBeGreaterThanOrEqual(0);
        expect(metrics.input.top).toBeGreaterThanOrEqual(metrics.header.bottom);
        expect(metrics.input.bottom).toBeLessThanOrEqual(metrics.grid.bottom);
        expect(metrics.documentWidth).toBeLessThanOrEqual(viewport.width);
        if (count >= 7) {
          expect(metrics.scrollHeight).toBeGreaterThan(metrics.height);
          expect(metrics.scrollTop).toBeGreaterThan(0);
        }
        for (let index = 0; index < 4; index++)
          await page.keyboard.press('ArrowDown');
        const option = page.locator('[role="option"][aria-selected="true"]');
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
        const popup = await page.locator('.autocomplete-options').boundingBox();
        expect(popup!.y).toBeGreaterThanOrEqual(0);
        expect(popup!.y + popup!.height).toBeLessThanOrEqual(
          metrics.footer.top,
        );
        await testInfo.attach('scroll-and-popup-geometry', {
          body: JSON.stringify({
            viewport,
            count,
            entryColumns,
            metrics,
            popup,
          }),
          contentType: 'application/json',
        });
        await page.screenshot({ path: testInfo.outputPath('popup.png') });
        await page.keyboard.press('Escape');
        await expect(list).toBeHidden();
        await input.fill(items[0].name);
        await page.keyboard.press('Enter');
        await expect(
          page.getByLabel(`Packs ${count}`, { exact: true }),
        ).toBeFocused();
        await page.keyboard.press('Tab');
        await page.keyboard.press('ControlOrMeta+A');
        await page.keyboard.type('25');
        await expect
          .poll(async () => {
            const saved = (
              await backendCommand<Bootstrap>(request, 'bootstrap')
            ).draft;
            return {
              rows: saved?.lines.length,
              qty: saved?.lines[count - 1]?.qty,
              editorQty: saved?.editorState?.lines[count - 1]?.qty,
            };
          })
          .toEqual({ rows: count, qty: '25', editorQty: '25' });
        if (count === 7) {
          await request.post('/__test/restart');
          await page.reload();
          await page.getByRole('button', { name: 'Resume draft' }).click();
          await expect(
            page.getByLabel(`Qty ${count}`, { exact: true }),
          ).toHaveValue('25');
        }
        await page.screenshot({ path: testInfo.outputPath('entry.png') });
        await assertNoSeriousAccessibilityIssues(page);
        await page.keyboard.press('F8');
        await expect(
          page.getByRole('button', { name: 'Print invoice', exact: true }),
        ).toBeVisible();
        const state = await backendCommand<Bootstrap>(request, 'bootstrap');
        expect(state.invoices).toHaveLength(1);
        expect(state.draft).toBeNull();
        const invoice = await backendCommand<Invoice>(request, 'get_invoice', {
          id: state.invoices[0].id,
        });
        expect(invoice.lines).toHaveLength(count);
        expect(invoice.totalPaise).toBe(String(count * 10500));
        expect(invoice.receivedPaise).toBe('5000');
        expect(invoice.balancePaise).toBe(String(count * 10500 - 5000));
      });
    }
  }
}
