/** Focused real Windows WebView2 print review; fictional records only. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildLegacySyntheticBackup } from '../fixtures/legacy-synthetic.ts';

export async function printFinalAcceptance(h) {
  const papers =
    process.env.XL_NATIVE_PRINT_A5_ONLY === '1' ? ['A5'] : ['A4', 'A5'];
  const paperLabel = papers.join(' and ');
  const {
    check,
    native,
    execute,
    until,
    click,
    button,
    fill,
    press,
    type,
    screenshot,
    start,
    stop,
    newSale,
    enterLines,
    expectActive,
    replace,
    pdf,
    output,
  } = h;
  const saved = [];
  const preview = () =>
    until(
      () =>
        execute(
          () => !!document.querySelector('[data-testid="invoice-print"]'),
        ),
      'Saved preview absent',
    );
  const assertA5Default = async () => {
    const state = await execute(() => ({
      paper: document.querySelector('.paper-label select')?.value,
      a5Class: document
        .querySelector('.invoice-detail > [data-testid="invoice-print"]')
        ?.classList.contains('paper-a5'),
      pageCss: [...document.querySelectorAll('.invoice-detail > style')]
        .map((node) => node.textContent)
        .join('\n'),
    }));
    assert.equal(state.paper, 'A5', 'Saved invoice must default to A5');
    assert.equal(state.a5Class, true, 'Saved preview must use its A5 class');
    assert.match(state.pageCss, /@page\s*\{\s*size:\s*A5 portrait;/);
    return state;
  };
  const open = async (invoice) => {
    const sales = await button('Sales');
    await execute((node) => node.focus(), sales);
    await press('Enter');
    await until(
      () =>
        execute(() => document.querySelector('h1')?.textContent === 'Sales'),
      'Sales navigation did not finish before opening the saved invoice',
    );
    await click(await button(`Open invoice ${invoice.invoiceNumber}`));
    await preview();
    await assertA5Default();
  };
  for (const count of [1, 5, 40]) {
    let invoice;
    await check(
      `Final print: keyboard ${count}-line save${count === 1 ? ' and F9' : ''}`,
      async () => {
        if (count !== 1) await newSale();
        const before = await native('bootstrap');
        await enterLines(count);
        // Observe the real production F9 handler without opening an unattended OS
        // dialog. Native PDF output below is independent of this request spy.
        if (count === 1)
          await execute(() => {
            window.__printRequests = 0;
            window.__printPaperStates = [];
            window.print = () => {
              window.__printRequests += 1;
              window.__printPaperStates.push({
                paper: document.querySelector('.paper-label select')?.value,
                a5Class: document
                  .querySelector(
                    '.invoice-detail > [data-testid="invoice-print"]',
                  )
                  ?.classList.contains('paper-a5'),
                pageCss: [
                  ...document.querySelectorAll('.invoice-detail > style'),
                ]
                  .map((node) => node.textContent)
                  .join('\n'),
              });
            };
          });
        await press(count === 1 ? 'F9' : 'F8');
        await preview();
        const defaultPaper = await assertA5Default();
        const after = await native('bootstrap');
        assert.equal(after.invoices.length, before.invoices.length + 1);
        assert.equal(after.draft, null);
        const row = after.invoices.find(
          (row) => !before.invoices.some((old) => old.id === row.id),
        );
        invoice = await native('get_invoice', { id: row.id });
        assert.equal(invoice.lines.length, count);
        assert.equal(
          invoice.totalPaise,
          { 1: '10500', 5: '100000', 40: '800000' }[count],
        );
        assert.equal(invoice.receivedPaise, '5000');
        assert.equal(
          invoice.balancePaise,
          (BigInt(invoice.totalPaise) - 5000n).toString(),
        );
        if (count === 1) {
          await until(
            () => execute(() => window.__printRequests === 1),
            'F9 did not request print exactly once',
          );
          await click(await button('Print invoice'));
          assert.equal(await execute(() => window.__printRequests), 2);
          const printStates = await execute(() => window.__printPaperStates);
          assert.equal(printStates.length, 2);
          for (const state of printStates)
            assert.deepEqual(state, defaultPaper);
          // Returning immediately models cancellation; controls must remain usable.
          await screenshot('f9-saved-print-request');
        }
        saved.push(invoice);
        await writeFile(
          resolve(output, `saved-${count}-lines.json`),
          JSON.stringify(invoice, null, 2),
        );
        return {
          invoiceId: invoice.id,
          totalPaise: invoice.totalPaise,
          printRequestSpy: count === 1,
          defaultPaper,
          papers,
          systemDialogTested: false,
        };
      },
    );
    if (invoice)
      for (const paper of papers)
        await check(
          `Final print: ${count}-line ${paper} preview and native PDF`,
          () => pdf(invoice, paper),
        );
  }
  await check(
    'Final print: immutable saved snapshots after native restart',
    async () => {
      assert.equal(saved.length, 3);
      await stop();
      await start();
      for (const invoice of saved)
        assert.deepEqual(
          await native('get_invoice', { id: invoice.id }),
          invoice,
        );
      return { persistedInvoices: 3, health: await native('health') };
    },
  );
  await check(`Final print: Unicode compatibility ${paperLabel}`, async () => {
    const party = await native('create_party', {
      input: {
        name: 'Compatibility नमूना વેપારી 😀',
        address: 'Synthetic पता સરનામું',
        phone: '0000000002',
      },
    });
    const item = await native('create_item', {
      input: {
        name: 'Compatibility चावल ચોખા 😀',
        unit: 'किलो',
        saleRatePaise: '420',
        qtyPrecision: 3,
        brand: 'Synthetic ब्रांड',
        packing: 'Synthetic પેકિંગ',
      },
    });
    // Native fixture writes deliberately bypass React master state. Reload the
    // app before selecting them, as in the existing native Unicode scenario.
    await stop();
    await start();
    await press('F2');
    await type('Compatibility');
    await press('Enter');
    await type('Compatibility');
    await press('Enter');
    await expectActive('Packs 1');
    await press('Tab');
    await expectActive('Qty 1');
    await replace('1.25');
    await press('Tab');
    await expectActive('Rate 1');
    await replace('4.20');
    await press('Escape');
    const notes = 'Synthetic note: नमूना વેપારી, combining e\u0301.';
    await fill('Notes (optional)', notes);
    await press('F8');
    await preview();
    await assertA5Default();
    const summary = (await native('bootstrap')).invoices.find(
      (row) => row.partyName === party.name,
    );
    const invoice = await native('get_invoice', { id: summary.id });
    assert.equal(invoice.totalPaise, '525');
    assert.equal(invoice.lines[0].itemName, item.name);
    const text = await execute(
      () => document.querySelector('[data-testid="invoice-print"]').textContent,
    );
    for (const value of [
      party.name,
      party.address,
      item.name,
      item.unit,
      item.brand,
      item.packing,
      notes,
    ])
      assert.ok(text.includes(value), value);
    const pdfs = [];
    for (const paper of papers)
      pdfs.push(await pdf(invoice, paper, 'unicode-compatibility'));
    return { invoice, pdfs, exactUnicodeSnapshotAndDOM: true };
  });
  await check(
    `Final print: historical revision and cancelled wording ${paperLabel}`,
    async () => {
      await newSale();
      await enterLines(1);
      await fill('Received now (₹)', '0.00');
      const before = await native('bootstrap');
      await press('F8');
      await preview();
      await assertA5Default();
      const summary = (await native('bootstrap')).invoices.find(
        (row) => !before.invoices.some((old) => old.id === row.id),
      );
      const original = await native('get_invoice', { id: summary.id });
      await click(await button('Amend invoice'));
      await fill('Amend Qty 1', '30');
      await fill('Reason for amendment', 'Synthetic print revision');
      await click(await button('Save revision'));
      await until(
        async () =>
          (await native('get_invoice', { id: summary.id })).revision === 2,
        'Revision not saved',
      );
      await click(await button('Revision history'));
      await click(await button('View revision 1'));
      await press('Escape');
      await until(
        () =>
          execute(() =>
            [...document.querySelectorAll('button')].some(
              (b) => b.textContent === 'Print revision 1',
            ),
          ),
        'Historical print action absent',
      );
      await execute(() => {
        window.print = () => {
          window.__revisionPrintedText = document.querySelector(
            '.invoice-detail > [data-testid="invoice-print"]',
          ).textContent;
        };
      });
      await click(await button('Print revision 1'));
      const printedText = await execute(() => window.__revisionPrintedText);
      assert.ok(printedText.includes('₹105.00'));
      assert.ok(!printedText.includes('₹126.00'));
      const pdfs = [];
      for (const paper of papers)
        pdfs.push(await pdf(original, paper, 'revision-1'));
      await click(await button('Return to latest revision'));
      await click(await button('Cancel invoice'));
      await fill('Reason for cancellation', 'Synthetic print cancellation');
      await click(await button('Confirm cancellation'));
      await until(
        async () =>
          (await native('get_invoice', { id: summary.id })).status ===
          'CANCELLED',
        'Cancellation not saved',
      );
      const cancelled = await native('get_invoice', { id: summary.id });
      assert.equal(cancelled.revision, 3);
      for (const paper of papers)
        pdfs.push(await pdf(cancelled, paper, 'cancelled'));
      return { original, cancelled, pdfs };
    },
  );
  await check(
    `Final print: imported active and cancelled saved wording ${paperLabel}`,
    async () => {
      // Import only independently serialized fictional source records into a NEW
      // profile, then inspect it via the actual native adapter. Original preserved.
      const envelope = JSON.parse(buildLegacySyntheticBackup());
      const collection = envelope.payload.records.find(
        (row) => row.key === 'shop4_invoices',
      );
      collection.value = JSON.stringify(
        ['active', 'cancelled'].map((status) => ({
          id: `print-${status}`,
          invoiceNo: `PRINT-IMPORTED-${status.toUpperCase()}`,
          date: '2026-10-10',
          partyId: 'p1',
          partyName: 'Synthetic Legacy Customer',
          status,
          subtotal: 100,
          total: 100,
          paid: 0,
          balance: 100,
          payments: [],
          items: [
            {
              itemId: 'deleted-item',
              name: 'Synthetic historical Item',
              qty: 10,
              rate: 10,
              amt: 100,
            },
          ],
        })),
      );
      const signed = {
        format: envelope.format,
        version: envelope.version,
        createdAt: envelope.createdAt,
        payload: envelope.payload,
      };
      const sourcePath = resolve(output, 'synthetic-print-import.json');
      await writeFile(
        sourcePath,
        JSON.stringify({
          ...signed,
          checksum: {
            algorithm: 'SHA-256',
            value: createHash('sha256')
              .update(JSON.stringify(signed))
              .digest('hex'),
          },
        }),
        { flag: 'wx' },
      );
      const destinationParent = resolve(output, 'synthetic-imports');
      await mkdir(destinationParent);
      const input = {
        sourcePath,
        cutoffDate: '2026-10-20',
        independentOpeningsApproved: true,
      };
      const validation = await native('preview_legacy_import', { input });
      assert.deepEqual(validation.errors, []);
      const imported = await native('import_legacy', {
        input: {
          ...input,
          sourceSha256: validation.sourceSha256,
          destinationParent,
          confirmation: 'IMPORT INTO NEW PROFILE',
          syntheticOnly: true,
        },
      });
      await stop();
      await start({ profileDirectory: imported.directory, imported: true });
      const state = await native('bootstrap');
      const pdfs = [];
      for (const status of ['ISSUED', 'CANCELLED']) {
        const summary = state.invoices.find((row) => row.status === status);
        assert.ok(summary, `Synthetic imported ${status} absent`);
        const invoice = await native('get_invoice', { id: summary.id });
        assert.ok(invoice.imported);
        await open(invoice);
        for (const paper of papers)
          pdfs.push(
            await pdf(invoice, paper, `imported-${status.toLowerCase()}`),
          );
      }
      return { pdfs, profileDirectory: imported.directory };
    },
  );
}
