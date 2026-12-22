import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  business,
  item,
  makeApi,
  party,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

const supplier = {
  ...party,
  id: 'opening-supplier',
  name: 'Synthetic Opening Supplier',
  partyType: 'SUPPLIER' as const,
};

it('asks before a page link loses a typed opening To pay (#87)', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [supplier],
      items: [item],
      invoices: [],
      draft: null,
    }),
  });
  render(<App api={api} />);
  await openPage(user, 'Parties');
  const amount = await screen.findByRole('textbox', {
    name: 'Opening To pay (₹)',
  });
  await user.type(amount, '500');
  await openPage(user, 'Items');
  expect(
    screen.getByRole('dialog', { name: 'Discard changes?' }),
  ).toHaveTextContent('The opening To pay is not saved.');
  await user.keyboard('{Escape}');
  expect(amount).toHaveValue('500');

  await openPage(user, 'Items');
  await user.click(screen.getByRole('button', { name: 'Discard' }));
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'Items' })).toBeVisible(),
  );
  // Nothing is held back: the next page opens without a question.
  await openPage(user, 'Parties');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    await screen.findByRole('textbox', { name: 'Opening To pay (₹)' }),
  ).toHaveValue('');
  expect(api.createOpeningPayable).not.toHaveBeenCalled();
});
