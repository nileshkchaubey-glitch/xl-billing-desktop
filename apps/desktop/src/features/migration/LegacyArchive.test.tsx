import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { LegacyArchive } from './LegacyArchive';

it('searches read-only source records and renders markup as printable text without injecting HTML', async () => {
  const user = userEvent.setup();
  const legacyArchive = vi.fn().mockResolvedValue({
    rows: [
      {
        id: 'archive-1',
        batchId: 'batch-1',
        collection: 'invoices',
        sourceId: 'source-1',
        reference: 'OLD/001',
        date: '2026-10-16',
        partyName: 'Synthetic Party',
        status: 'CANCELLED',
        totalPaise: '20000',
        paidPaise: '0',
        bodyJson: JSON.stringify({
          invoiceNumber: 'OLD/001',
          items: [{ name: '<img src=x onerror=alert(1)>', quantity: '4' }],
          importReferenceResolution: {
            items: [
              { line: 1, sourceItemId: 'deleted-item', status: 'unresolved' },
            ],
            partyStatus: 'unresolved',
          },
        }),
      },
    ],
    totalRows: 1,
  });
  const { container } = render(
    <LegacyArchive api={makeApi({ legacyArchive })} />,
  );
  await user.click(await screen.findByRole('button', { name: 'View OLD/001' }));
  expect(
    screen.getByRole('article', { name: 'Historical source snapshot' }),
  ).toHaveTextContent('<img src=x onerror=alert(1)>');
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('article')).toHaveTextContent(
    'Unresolved Item references; Unresolved Party reference — archive only',
  );
  expect(screen.getByRole('article')).toHaveTextContent('deleted-item');
  expect(
    screen.getByRole('button', { name: 'Print historical snapshot' }),
  ).toBeEnabled();
  // Esc closes the record and goes back to its row; Esc there goes to search.
  expect(screen.getByRole('button', { name: /^Close snapshot/ })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'View OLD/001' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.getByLabelText('Search historical records')).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'View OLD/001' }));
  await user.type(screen.getByLabelText('Search historical records'), 'OLD');
  await waitFor(() =>
    expect(legacyArchive).toHaveBeenLastCalledWith({
      search: 'OLD',
      collection: null,
      offset: 0,
      limit: 25,
    }),
  );
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
});
