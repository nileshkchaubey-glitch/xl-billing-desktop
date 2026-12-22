/** Native Windows acceptance scenario: Payment-In receipts, audited reversal, revision history and cancellation. Uses helpers from native-harness.mjs. */
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import {
  output,
  elementKey,
  partyInput,
  report,
  DriverError,
  command,
  execute,
  until,
  native,
  start,
  stop,
  button,
  click,
  press,
  fill,
  chooseParty,
  screenshot,
  newSale,
  enterLines,
  pdf,
} from './native-harness.mjs';

export const receiptAndReversal = async () => {
  const state = await native('bootstrap');
  const party = state.parties.find((row) => row.name === partyInput.name);
  const selected = report.invoices.slice(0, 2);
  assert.equal(selected.length, 2);
  await click(await button('Sale'));
  await click(await button(`Open invoice ${selected[0].invoiceNumber}`));
  for (const name of ['Edit Invoice', 'Cancel invoice']) {
    const element = await button(name);
    assert.equal(
      await command('GET', `/element/${element[elementKey]}/property/disabled`),
      true,
    );
  }
  await click(await button('Payment-In'));
  await chooseParty(party.name);
  await fill('Receipt amount (₹)', '100.00');
  await fill('Reference', 'Synthetic native multi-invoice receipt');
  await fill(`Allocate to ${selected[0].invoiceNumber}`, '40.00');
  await click(await button('Save receipt'));
  await until(
    () =>
      execute(() =>
        document
          .querySelector('[role="alert"]')
          ?.textContent.includes('Match the full amount to bills'),
      ),
    'Native mismatched allocation validation was absent',
  );
  await fill(`Allocate to ${selected[1].invoiceNumber}`, '60.00');
  const before = await native('list_payments', {
    filter: {
      partyId: party.id,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 100,
    },
  });
  await click(await button('Save receipt'));
  await until(
    () =>
      execute(() =>
        [...document.querySelectorAll('[role="status"]')].some((row) =>
          row.textContent.includes('saved: ₹100.00'),
        ),
      ),
    'Native receipt did not save',
  );
  const after = await native('list_payments', {
    filter: {
      partyId: party.id,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 100,
    },
  });
  assert.equal(after.totalRows, before.totalRows + 1);
  const receipt = after.rows.find(
    (row) => row.reference === 'Synthetic native multi-invoice receipt',
  );
  assert.ok(receipt);
  assert.equal(
    (await native('get_invoice', { id: selected[0].id })).balancePaise,
    (BigInt(selected[0].balancePaise) - 4000n).toString(),
  );
  assert.equal(
    (await native('get_invoice', { id: selected[1].id })).balancePaise,
    (BigInt(selected[1].balancePaise) - 6000n).toString(),
  );
  await screenshot('payment-in-native');
  await stop();
  await start();
  await click(await button('Payment-In'));
  const reverse = await until(
    () =>
      execute((id) => {
        const identity = [...document.querySelectorAll('.receipt-id-tag')].find(
          (node) => node.getAttribute('aria-label') === `Receipt ID ${id}`,
        );
        return [
          ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
        ].find(
          (node) => node.textContent.trim() === 'Reverse' && !node.disabled,
        );
      }, receipt.id),
    'Saved receipt did not survive native restart',
  );
  await click(reverse);
  await fill('Reason for reversal', 'Synthetic native acceptance correction');
  await click(await button('Reverse receipt'));
  await until(
    async () =>
      (
        await native('list_payments', {
          filter: {
            partyId: party.id,
            fromDate: null,
            toDate: null,
            offset: 0,
            limit: 100,
          },
        })
      ).rows.find((row) => row.id === receipt.id)?.status === 'REVERSED',
    'Native reversal did not persist',
  );
  for (const invoice of selected)
    assert.equal(
      (await native('get_invoice', { id: invoice.id })).balancePaise,
      invoice.balancePaise,
    );
  await screenshot('payment-reversed-native');
  return {
    receiptId: receipt.id,
    amountPaise: '10000',
    allocationPaise: ['4000', '6000'],
    persistedAfterNativeRestart: true,
    reversalRestoredBothBalances: true,
  };
};

export const revisionHistoryAndCancellation = async () => {
  await newSale();
  await enterLines(1);
  await fill('Received now (₹)', '0.00');
  const before = await native('bootstrap');
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Unpaid synthetic invoice did not save',
  );
  const state = await native('bootstrap');
  const summary = state.invoices.find(
    (row) => !before.invoices.some((old) => old.id === row.id),
  );
  assert.ok(summary);
  const original = await native('get_invoice', { id: summary.id });
  assert.equal(original.totalPaise, '10500');
  await click(await button('Edit Invoice'));
  await fill('Qty 1', '30');
  await fill('Reason for changes', 'Synthetic native quantity correction');
  await click(await button('Save Changes'));
  await until(
    async () =>
      (await native('get_invoice', { id: summary.id })).revision === 2,
    'Native amendment did not commit',
  );
  const amended = await native('get_invoice', { id: summary.id });
  assert.equal(amended.totalPaise, '12600');
  assert.equal(amended.invoiceNumber, original.invoiceNumber);
  await click(await button('Invoice History'));
  await click(await button('View Version 1'));
  await until(
    () =>
      execute(
        () =>
          !!document.querySelector(
            '[role="dialog"] [data-testid="invoice-print"]',
          ),
      ),
    'Original revision did not render in its history dialog',
  );
  const historyText = await execute(
    () => document.querySelector('[role="dialog"]').textContent,
  );
  assert.ok(historyText.includes('₹105.00'));
  await screenshot('invoice-history-native');
  await press('Escape');
  await pdf(original, 'A5', 'revision-1');
  await click(await button('Back to Latest Invoice'));
  await click(await button('Cancel invoice'));
  await fill('Reason for cancellation', 'Synthetic native cancellation');
  await click(await button('Confirm cancellation'));
  await until(
    async () =>
      (await native('get_invoice', { id: summary.id })).status === 'CANCELLED',
    'Native cancellation did not commit',
  );
  const cancelled = await native('get_invoice', { id: summary.id });
  assert.equal(cancelled.invoiceNumber, original.invoiceNumber);
  assert.equal(cancelled.revision, 3);
  await screenshot('invoice-cancelled-native');
  await pdf(cancelled, 'A5', 'cancelled');
  const filter = {
    kind: 'RECEIVABLES',
    partyId: null,
    fromDate: null,
    toDate: null,
    asOfDate: new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    }),
    offset: 0,
    limit: 200,
  };
  const financial = await native('financial_report', { filter });
  assert.ok(!financial.rows.some((row) => row.id === summary.id));
  const issued = (await native('bootstrap')).invoices;
  assert.equal(
    financial.balancePaise,
    issued
      .reduce((total, row) => total + BigInt(row.balancePaise), 0n)
      .toString(),
  );
  await click(await button('Reports'));
  await click(await button('Run report'));
  await until(
    () =>
      execute(
        () =>
          !!document.querySelector('[aria-label="Report financial summary"]'),
      ),
    'Native report did not render',
  );
  await screenshot('receivables-report-native');
  const downloadDirectory = resolve(output, `report-exports-${Date.now()}`);
  await mkdir(downloadDirectory, { recursive: true });
  let csvExport;
  try {
    await command('POST', '/ms/cdp/execute', {
      cmd: 'Browser.setDownloadBehavior',
      params: { behavior: 'allow', downloadPath: downloadDirectory },
    });
  } catch (error) {
    if (
      !(error instanceof DriverError) ||
      (!['unknown command', 'unsupported operation', 'unknown method'].includes(
        error.driverError,
      ) &&
        !/wasn't found|method not found|not supported/i.test(error.message))
    )
      throw error;
    csvExport = {
      status: 'UNVERIFIED',
      reason: `WebView2 download automation unavailable: ${error.message}`,
    };
    report.limitations.push(csvExport.reason);
  }
  if (!csvExport) {
    await click(await button('Export all rows (CSV)'));
    const fileName = await until(
      async () =>
        (await readdir(downloadDirectory)).find((name) =>
          name.endsWith('.csv'),
        ),
      'Native report CSV was not downloaded',
      20_000,
    );
    const filePath = resolve(downloadDirectory, fileName);
    const bytes = await readFile(filePath);
    const csv = bytes.toString('utf8');
    assert.ok(csv.includes('Debit (paise)'));
    assert.ok(csv.includes(report.invoices[0].invoiceNumber));
    assert.ok(
      !csv.includes(original.invoiceNumber),
      'Cancelled invoice appeared in receivables export',
    );
    csvExport = {
      status: 'PASS',
      file: filePath,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  }
  await stop();
  await start();
  assert.deepEqual(await native('get_invoice', { id: summary.id }), cancelled);
  await click(await button('Sale'));
  await click(await button(`Open invoice ${original.invoiceNumber}`));
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Cancelled saved invoice did not reopen after native restart',
  );
  assert.ok(
    await execute(() =>
      document
        .querySelector('[data-testid="invoice-print"]')
        .textContent.includes('CANCELLED INVOICE'),
    ),
  );
  return {
    invoiceNumber: original.invoiceNumber,
    revision: cancelled.revision,
    historyPreserved: true,
    totalPaiseBefore: '10500',
    totalPaiseAfter: '12600',
    status: cancelled.status,
    outstandingPaise: financial.balancePaise,
    csvExport,
  };
};
