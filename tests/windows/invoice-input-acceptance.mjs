/** Native Windows acceptance scenario: Invalid input, unsaved drafts and incomplete text across native restarts. Uses helpers from native-harness.mjs. */
import assert from 'node:assert/strict';
import { modalDismissedWithRestoredFocus } from './native-modal-focus.mjs';
import {
  elementKey,
  command,
  execute,
  until,
  native,
  start,
  stop,
  keepDraftAndWaitForCleanExit,
  field,
  button,
  click,
  active,
  expectActive,
  press,
  fill,
  screenshot,
  newSale,
  enterLines,
} from './native-harness.mjs';

export const invalidInputKeepsFields = async () => {
  if (
    !(await execute(
      () => !!document.querySelector('input[aria-label="Party"]'),
    ))
  )
    await newSale();
  await enterLines(1);
  const before = await native('bootstrap');
  const billDate = await execute(
    () =>
      [...document.querySelectorAll('label')]
        .find((node) => node.querySelector('span')?.textContent === 'Bill date')
        .querySelector('input').value,
  );
  const cases = [
    { label: 'Packs 1', invalid: '0', restore: '' },
    { label: 'Packs 1', invalid: '1.5', restore: '' },
    { label: 'Packs 1', invalid: '-1', restore: '' },
    { label: 'Qty 1', invalid: '0', restore: '25' },
    { label: 'Qty 1', invalid: '1.25', restore: '25' },
    { label: 'Rate 1', invalid: '-4.20', restore: '4.20' },
    { label: 'Bill date', invalid: '31/02/2026', restore: billDate },
    { label: 'Received now (₹)', invalid: '106.00', restore: '50.00' },
  ];
  for (const entry of cases) {
    await fill(entry.label, entry.invalid);
    await press('F8');
    await until(
      () => execute(() => !!document.querySelector('[role="alert"]')),
      `No visible validation error for ${entry.label}=${entry.invalid}`,
    );
    assert.equal(
      (await native('bootstrap')).invoices.length,
      before.invoices.length,
      `${entry.label} invalid input persisted an invoice`,
    );
    const element = await field(entry.label);
    assert.equal(
      await command('GET', `/element/${element[elementKey]}/property/value`),
      entry.invalid,
      'Failed save must preserve entered data',
    );
    await fill(entry.label, entry.restore);
    if (entry.label === 'Rate 1') await press('Escape');
  }
  await screenshot('validation-native');
  await until(async () => {
    const draft = (await native('bootstrap')).draft;
    return (
      draft?.receivedPaise === '5000' &&
      draft.editorState?.invoiceDate === billDate &&
      draft.lines[0]?.packs === '' &&
      draft.lines[0]?.qty === '25' &&
      draft.lines[0]?.ratePaise === '420' &&
      draft.editorState?.lines[0]?.packs === '' &&
      draft.editorState.lines[0]?.qty === '25' &&
      draft.editorState.lines[0]?.rate === '4.20' &&
      draft.editorState?.received === '50.00'
    );
  }, 'Corrected working draft was not persisted');
  return {
    rejectedInputs: cases.map(({ label, invalid }) => ({ label, invalid })),
  };
};

export const draftSurvivesRestart = async () => {
  const before = await native('bootstrap');
  assert.ok(
    before.draft,
    'Prior UI validation scenario must leave a real draft',
  );
  assert.equal(before.draft.lines[0].qty, '25');
  await expectActive('Received now (₹)');
  const closeOpener = await active();
  await native('plugin:window|close', { label: 'main' });
  await until(
    () =>
      execute(() =>
        [...document.querySelectorAll('[role="dialog"]')].some((node) =>
          node.textContent.includes('Keep your unfinished invoice?'),
        ),
      ),
    'Native close did not protect dirty invoice',
  );
  await screenshot('keep-draft-close-native');
  await click(await button('Continue editing'));
  // Radix restores the opener focus asynchronously after dialog unmount.
  // Wait for that user-visible transition, not just the click response.
  await until(
    () => execute(modalDismissedWithRestoredFocus, closeOpener),
    'Continue editing did not dismiss the modal and restore its originating focus',
  );
  await press('F2');
  await expectActive('Party');
  await native('plugin:window|close', { label: 'main' });
  const closeExit = await keepDraftAndWaitForCleanExit('valid working draft');
  await stop();
  await start();
  await click(await button('Resume draft'));
  await expectActive('Party');
  const after = await native('bootstrap');
  assert.deepEqual(after.draft, before.draft);
  assert.deepEqual(after.invoices, before.invoices);
  const quantity = await field('Qty 1');
  assert.equal(
    await command('GET', `/element/${quantity[elementKey]}/property/value`),
    '25',
  );
  const packs = await field('Packs 1');
  assert.equal(
    await command('GET', `/element/${packs[elementKey]}/property/value`),
    '',
  );
  const received = await field('Received now (₹)');
  assert.equal(
    await command('GET', `/element/${received[elementKey]}/property/value`),
    '50.00',
  );
  await screenshot('draft-restored-native');
  // Save the restored draft using its normal GUI shortcut; prove it clears atomically.
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Restored draft could not save',
  );
  const final = await native('bootstrap');
  assert.equal(final.draft, null);
  assert.equal(final.invoices.length, before.invoices.length + 1);
  assert.equal((await native('health')).integrity, 'ok');
  return {
    closeExit,
    restoredInvoiceCount: final.invoices.length,
    foreignKeyViolations: (await native('health')).foreignKeyViolations,
  };
};

export const incompleteTextSurvivesRestart = async () => {
  await newSale();
  await enterLines(1);
  const validDateElement = await field('Bill date');
  const validDate = await command(
    'GET',
    `/element/${validDateElement[elementKey]}/property/value`,
  );
  const raw = {
    'Bill date': '31/02/2026',
    'Due date (optional)': '2/',
    'Packs 1': '-',
    'Qty 1': '1.',
    'Rate 1': '4.',
    Discount: '9.',
    'Received now (₹)': '5.',
    'Notes (optional)': 'Synthetic latest notes before native close',
  };
  for (const [label, value] of Object.entries(raw)) await fill(label, value);
  const before = await native('bootstrap');
  await native('plugin:window|close', { label: 'main' });
  await until(
    () =>
      execute(() =>
        [...document.querySelectorAll('[role="dialog"]')].some((node) =>
          node.textContent.includes('Keep your unfinished invoice?'),
        ),
      ),
    'Native close did not protect incomplete draft',
  );
  const closeExit = await keepDraftAndWaitForCleanExit(
    'incomplete working draft',
  );
  await stop();
  await start();
  await click(await button('Resume draft'));
  await expectActive('Party');
  const resumed = await native('bootstrap');
  assert.deepEqual(resumed.invoices, before.invoices);
  assert.equal(resumed.draft.editorState.invoiceDate, raw['Bill date']);
  assert.equal(resumed.draft.editorState.dueDate, raw['Due date (optional)']);
  assert.equal(resumed.draft.editorState.lines[0].rate, raw['Rate 1']);
  assert.equal(resumed.draft.editorState.lines[0].qty, raw['Qty 1']);
  assert.equal(resumed.draft.editorState.lines[0].packs, raw['Packs 1']);
  assert.equal(resumed.draft.editorState.discount, raw.Discount);
  assert.equal(resumed.draft.editorState.received, raw['Received now (₹)']);
  assert.equal(resumed.draft.notes, raw['Notes (optional)']);
  for (const [label, value] of Object.entries(raw)) {
    const element = await field(label);
    assert.equal(
      await command('GET', `/element/${element[elementKey]}/property/value`),
      value,
      `Recovered ${label} changed typed text`,
    );
  }
  await press('F8');
  await until(
    () => execute(() => !!document.querySelector('[role="alert"]')),
    'Incomplete recovered draft was not rejected on save',
  );
  assert.equal(
    (await native('bootstrap')).invoices.length,
    before.invoices.length,
  );
  await screenshot('incomplete-draft-restored-native');
  const corrected = {
    'Bill date': validDate,
    'Due date (optional)': '',
    'Packs 1': '',
    'Qty 1': '25',
    'Rate 1': '4.20',
    Discount: '0.00',
    'Received now (₹)': '50.00',
  };
  for (const [label, value] of Object.entries(corrected))
    await fill(label, value);
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Corrected recovered draft could not save',
  );
  const final = await native('bootstrap');
  assert.equal(final.invoices.length, before.invoices.length + 1);
  assert.equal(final.draft, null);
  return {
    closeExit,
    recoveredFields: Object.keys(raw),
    finalSavedInvoiceCount: final.invoices.length,
  };
};
