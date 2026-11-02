import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { LegacyImportPreview } from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { LegacyMigration } from './LegacyMigration';

const preview: LegacyImportPreview = {
  sourceSha256: 'a'.repeat(64),
  createdAt: '2026-10-17T10:00:00Z',
  cutoffDate: '2026-10-17',
  business: { name: 'Synthetic Business', address: '', phone: '' },
  collectionCounts: { invoices: 2, payments: 1 },
  sourceTotalPaise: '2300000',
  sourcePaidPaise: '300000',
  openingTotalPaise: '0',
  invoiceOutstandingPaise: '2000000',
  invoiceCount: 2,
  paymentCount: 1,
  parties: [
    { sourceId: 'source-p1', name: 'Synthetic Party', openingPaise: '0' },
  ],
  itemCount: 1,
  archiveCount: 3,
  cancelledCount: 0,
  warnings: [],
  errors: [],
  partyMappings: {},
  partyResolutions: [],
};
function source() {
  fireEvent.change(screen.getByLabelText(/Old Backup File \(JSON\)/), {
    target: { value: 'C:\\Synthetic\\backup.json' },
  });
}
function confirmation() {
  fireEvent.change(screen.getByLabelText(/Save Imported Data In/), {
    target: { value: 'C:\\Synthetic' },
  });
  fireEvent.change(screen.getByLabelText(/Confirm Import/), {
    target: { value: 'IMPORT INTO NEW PROFILE' },
  });
}

it('keeps financial figures visible while technical import metadata is collapsed', async () => {
  const user = userEvent.setup();
  render(
    <LegacyMigration
      api={makeApi({ previewLegacyImport: vi.fn().mockResolvedValue(preview) })}
    />,
  );
  source();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  expect(screen.getByText('Active invoice outstanding')).toBeVisible();
  expect(screen.getByText('Independent opening debt')).toBeVisible();
  const details = screen.getByText('Technical Details').closest('details');
  expect(details).not.toBeNull();
  expect(details).not.toHaveAttribute('open');
  expect(details).toHaveTextContent('Source SHA-256');
  expect(details).toHaveTextContent('invoices: 2');
  await user.click(screen.getByText('Technical Details'));
  expect(details).toHaveAttribute('open');
});

it('keeps unresolved Parties blocked until an explicit choice is revalidated; warnings remain visible', async () => {
  const user = userEvent.setup();
  const unresolved = {
    invoiceSourceId: 's1',
    reference: 'OLD-1',
    sourcePartyId: null,
    partyName: 'Synthetic Party',
    outstandingPaise: '7500',
    mappedPartySourceId: null,
  };
  const warnings = [
    'Optional legacy collection purchases is absent; treated as empty.',
    'Unresolved Item references retained in the read-only snapshot.',
  ];
  const mapped = {
    ...preview,
    warnings,
    partyMappings: { s1: 'source-p1' },
    partyResolutions: [{ ...unresolved, mappedPartySourceId: 'source-p1' }],
  };
  const importLegacy = vi
    .fn()
    .mockRejectedValue(new Error('Synthetic stop after request'));
  const previewLegacyImport = vi
    .fn()
    .mockResolvedValueOnce({
      ...preview,
      warnings,
      errors: ['Invoice s1: unresolved Party affects imported invoices'],
      partyResolutions: [unresolved],
    })
    .mockResolvedValue(mapped);
  render(
    <LegacyMigration api={makeApi({ previewLegacyImport, importLegacy })} />,
  );
  source();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  const choice = await screen.findByLabelText(/^Party for OLD-1 \(s1\)/);
  expect(choice).toHaveValue('');
  expect(screen.getByText(warnings[0])).toBeVisible();
  expect(screen.getByText(warnings[1])).toBeVisible();
  confirmation();
  const importButton = screen.getByRole('button', {
    name: 'Import Old Data',
  });
  expect(importButton).toBeDisabled();
  await user.selectOptions(choice, 'source-p1');
  confirmation();
  expect(importButton).toBeDisabled();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  expect(previewLegacyImport.mock.calls[1][0].partyMappings).toEqual({
    s1: 'source-p1',
  });
  confirmation();
  await user.click(importButton);
  await screen.findByText('Synthetic stop after request');
  expect(importLegacy.mock.calls[0][0].partyMappings).toEqual(
    mapped.partyMappings,
  );
  await user.selectOptions(
    screen.getByLabelText(/^Party for OLD-1 \(s1\)/),
    '',
  );
  confirmation();
  expect(importButton).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Old Backup File \(JSON\)/), {
    target: { value: 'C:\\Synthetic\\other.json' },
  });
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  expect(previewLegacyImport.mock.calls[2][0].partyMappings).toEqual({});
});

it('invalidates verification after source/cutoff changes and a failed recheck, but preserves it when the picker is cancelled', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    previewLegacyImport: vi
      .fn()
      .mockResolvedValueOnce(preview)
      .mockRejectedValueOnce(new Error('Checksum mismatch')),
    selectLegacyBackup: vi.fn().mockResolvedValue(null),
  });
  render(<LegacyMigration api={api} />);
  source();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  confirmation();
  const importButton = screen.getByRole('button', {
    name: 'Import Old Data',
  });
  expect(importButton).toBeEnabled();
  await user.click(
    screen.getByRole('button', { name: 'Choose Old Backup File' }),
  );
  expect(importButton).toBeEnabled();
  expect(screen.getByLabelText(/Confirm Import/)).toHaveValue(
    'IMPORT INTO NEW PROFILE',
  );
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Checksum mismatch',
  );
  expect(importButton).toBeDisabled();
  expect(
    screen.queryByText('Backup checked successfully'),
  ).not.toBeInTheDocument();
});

it('discards a delayed preview when source identity changes', async () => {
  const user = userEvent.setup();
  let resolve: (value: LegacyImportPreview) => void = () => {};
  const api = makeApi({
    previewLegacyImport: vi.fn().mockImplementation(
      () =>
        new Promise<LegacyImportPreview>((done) => {
          resolve = done;
        }),
    ),
  });
  const onBusy = vi.fn();
  render(<LegacyMigration api={api} onBusy={onBusy} />);
  source();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  expect(onBusy).toHaveBeenLastCalledWith(true);
  // A queued input event must revoke an in-flight result as well.
  fireEvent.change(screen.getByLabelText(/Last Date to Import/), {
    target: { value: '2026-10-16' },
  });
  await act(async () => resolve(preview));
  expect(
    screen.queryByText('Backup checked successfully'),
  ).not.toBeInTheDocument();
  expect(onBusy).toHaveBeenLastCalledWith(false);
});

it('blocks source errors and production mode without owner acknowledgement; retries import without losing confirmed inputs', async () => {
  const user = userEvent.setup();
  const importLegacy = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic disk failure'))
    .mockResolvedValueOnce({
      directory: 'C:\\Synthetic\\Imported',
      batchId: 'batch-1',
      sourceSha256: preview.sourceSha256,
      partyCount: 1,
      itemCount: 1,
      archiveCount: 3,
      openingTotalPaise: '0',
      invoiceOutstandingPaise: '2000000',
      invoiceCount: 2,
      paymentCount: 1,
      executablePath: 'C:\\XL Billing\\xl-billing-desktop.exe',
    });
  const api = makeApi({
    previewLegacyImport: vi
      .fn()
      .mockResolvedValueOnce({ ...preview, errors: ['Ambiguous source Party'] })
      .mockResolvedValue(preview),
    importLegacy,
  });
  render(<LegacyMigration api={api} />);
  source();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Ambiguous source Party');
  confirmation();
  const importButton = screen.getByRole('button', {
    name: 'Import Old Data',
  });
  expect(importButton).toBeDisabled();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  confirmation();
  await user.selectOptions(screen.getByLabelText('Import Type'), 'PRODUCTION');
  confirmation();
  expect(importButton).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Import Type'), 'SYNTHETIC');
  confirmation();
  await user.click(importButton);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic disk failure',
  );
  expect(screen.getByLabelText(/Confirm Import/)).toHaveValue(
    'IMPORT INTO NEW PROFILE',
  );
  await user.click(importButton);
  const instructions = await screen.findByRole('complementary', {
    name: 'Open imported profile',
  });
  expect(instructions).toHaveTextContent(
    'Reopen XL Billing using the normal installed-app shortcut.',
  );
  expect(instructions).toHaveTextContent(
    'No command line or shortcut editing is required.',
  );
  expect(instructions).not.toHaveTextContent('--imported-profile');
  await waitFor(() => expect(importLegacy).toHaveBeenCalledTimes(2));
  expect(importLegacy.mock.calls[0][0]).toEqual(importLegacy.mock.calls[1][0]);
  expect(importLegacy.mock.calls[0][0].syntheticOnly).toBe(true);
  fireEvent.change(screen.getByLabelText(/Last Date to Import/), {
    target: { value: '2026-10-15' },
  });
  expect(
    screen.queryByText('Backup checked successfully'),
  ).not.toBeInTheDocument();
});

it('requires explicit independent debt approval in both preview and import and revalidates changes', async () => {
  const user = userEvent.setup();
  const independent = {
    ...preview,
    openingTotalPaise: '2500',
    parties: [{ ...preview.parties[0], openingPaise: '2500' }],
  };
  const previewLegacyImport = vi.fn().mockResolvedValue(independent);
  const importLegacy = vi
    .fn()
    .mockRejectedValue(new Error('Synthetic request stop'));
  render(
    <LegacyMigration api={makeApi({ previewLegacyImport, importLegacy })} />,
  );
  source();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  confirmation();
  const importButton = screen.getByRole('button', {
    name: 'Import Old Data',
  });
  expect(importButton).toBeDisabled();
  const approval = screen.getByRole('checkbox', {
    name: /I have reconciled and approve only genuine independent opening debt/,
  });
  await user.click(approval);
  confirmation();
  expect(importButton).toBeDisabled();
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  expect(previewLegacyImport.mock.calls[1][0].independentOpeningsApproved).toBe(
    true,
  );
  confirmation();
  await user.click(importButton);
  await screen.findByText('Synthetic request stop');
  expect(importLegacy.mock.calls[0][0].independentOpeningsApproved).toBe(true);
  await user.click(
    screen.getByRole('checkbox', {
      name: /I have reconciled and approve only genuine independent opening debt/,
    }),
  );
  confirmation();
  expect(importButton).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Old Backup File \(JSON\)/), {
    target: { value: 'C:\\Synthetic\\new.json' },
  });
  await user.click(
    screen.getByRole('button', { name: 'Check Backup & Preview' }),
  );
  await screen.findByText('Backup checked successfully');
  expect(previewLegacyImport.mock.calls[2][0].independentOpeningsApproved).toBe(
    false,
  );
});
