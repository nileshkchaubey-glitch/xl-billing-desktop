import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { InvoiceMetadata } from './InvoiceMetadata';

it('identifies a Party by its entered address and exact current outstanding balance', async () => {
  const user = userEvent.setup();
  render(
    <InvoiceMetadata
      parties={[
        {
          id: 'party-1',
          name: 'Synthetic Party',
          phone: '',
          address: '44 Example Society\nSurat',
          outstandingPaise: '10500',
        },
      ]}
      partyId=""
      invoiceDate="16/10/2026"
      dueDate=""
      saving={false}
      partyInput={createRef<HTMLInputElement>()}
      onPartyChange={vi.fn()}
      onPartyChosen={vi.fn()}
      onAddParty={vi.fn()}
      onInvoiceDateChange={vi.fn()}
      onDueDateChange={vi.fn()}
    />,
  );
  await user.type(screen.getByRole('combobox', { name: 'Party' }), 'Synthetic');
  const option = screen.getByRole('option', { name: /Synthetic Party/ });
  expect(option).toHaveTextContent('Address: 44 Example Society Surat');
  expect(option).toHaveTextContent('Outstanding: ₹105.00');
});
