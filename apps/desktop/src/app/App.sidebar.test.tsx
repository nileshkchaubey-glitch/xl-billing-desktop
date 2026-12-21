import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

const summary = {
  id: record.id,
  invoiceNumber: record.invoiceNumber,
  invoiceDate: record.invoiceDate,
  partyName: record.partyName,
  status: 'ISSUED' as const,
  totalPaise: '100',
  receivedPaise: '0',
  balancePaise: '100',
};

function sidebarApi(withDraft = false) {
  return makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [summary],
      draft: withDraft ? draft : null,
    }),
    getInvoice: vi.fn().mockResolvedValue(record),
  });
}

async function openSearch(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard('{Control>}k{/Control}');
  const search = screen.getByRole('combobox', { name: 'Open anything' });
  expect(search).toHaveFocus();
  return search;
}

describe('sidebar', () => {
  it('lists every page with its name and marks the current page', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Home');
    const navigation = screen.getByRole('navigation', {
      name: 'Main navigation',
    });
    expect(
      Array.from(navigation.querySelectorAll('.nav-label')).map(
        (label) => label.textContent,
      ),
    ).toEqual([
      'Home',
      'New Sale',
      'Sale',
      'Payment-In',
      'Pending Payments',
      'Opening receivables',
      'New Purchase',
      'Purchases',
      'Payment-Out',
      'Items',
      'Opening stock',
      'Stock Count',
      'Parties',
      'Reports',
      'Settings',
      'Old Import Records',
      'Recycle Bin',
    ]);
    // Four groups, each a real button that says whether it is open.
    expect(
      within(navigation).getByRole('button', { name: 'Sale group' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(navigation).getByRole('button', { name: 'Purchase group' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(navigation).getByRole('group', { name: 'Purchase group' }),
    ).toContainElement(
      within(navigation).getByRole('button', { name: 'New Purchase' }),
    );
    expect(
      within(navigation).getByRole('group', { name: 'Purchase group' }),
    ).toContainElement(
      within(navigation).getByRole('button', { name: 'Payment-Out' }),
    );
    expect(
      within(navigation).getByRole('button', { name: 'Items & Stock group' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(navigation).getByRole('group', { name: 'Items & Stock group' }),
    ).toContainElement(
      within(navigation).getByRole('button', { name: 'Opening stock' }),
    );
    expect(
      within(navigation).getByRole('group', { name: 'Items & Stock group' }),
    ).toContainElement(
      within(navigation).getByRole('button', { name: 'Stock Count' }),
    );
    expect(
      within(navigation).getByRole('button', { name: 'Old records group' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(navigation).getByRole('group', { name: 'Sale group' }),
    ).toContainElement(
      within(navigation).getByRole('button', { name: 'Pending Payments' }),
    );
    expect(
      within(navigation).getByRole('button', { name: 'Home' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      within(navigation).getByRole('button', { name: /^New Sale/ }),
    ).toHaveTextContent('F2');
    expect(screen.getByText('Offline ready')).toBeVisible();
    expect(
      screen.queryByRole('navigation', { name: 'Quick navigation' }),
    ).toBeNull();

    // Arrow keys move between group headers and page links.
    within(navigation).getByRole('button', { name: 'Home' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(
      within(navigation).getByRole('button', { name: 'Sale group' }),
    ).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(
      within(navigation).getByRole('button', { name: /^New Sale/ }),
    ).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(await screen.findByRole('heading', { name: 'Sales' })).toBeVisible();
    expect(
      within(navigation).getByRole('button', { name: 'Sale' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('opens and closes a group with Enter and Space and skips its hidden pages', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Parties');
    const navigation = screen.getByRole('navigation', {
      name: 'Main navigation',
    });
    const oldRecords = within(navigation).getByRole('button', {
      name: 'Old records group',
    });
    oldRecords.focus();
    await user.keyboard('{Enter}');
    expect(oldRecords).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(navigation).queryByRole('button', { name: 'Recycle Bin' }),
    ).toBeNull();
    expect(
      screen.getByText('Recycle Bin', { selector: '.nav-label' }),
    ).not.toBeVisible();
    // Closed pages are not in the Tab order or the arrow-key order.
    await user.tab();
    expect(document.activeElement?.closest('nav')).toBeNull();
    oldRecords.focus();
    await user.keyboard('{ArrowUp}');
    expect(
      within(navigation).getByRole('button', { name: 'Settings' }),
    ).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(
      within(navigation).getByRole('button', { name: 'Home' }),
    ).toHaveFocus();

    oldRecords.focus();
    await user.keyboard(' ');
    expect(oldRecords).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{ArrowDown}');
    expect(
      within(navigation).getByRole('button', { name: 'Old Import Records' }),
    ).toHaveFocus();
  });

  it('opens the group of the page that opens and remembers closed groups', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Home');
    let navigation = screen.getByRole('navigation', {
      name: 'Main navigation',
    });
    await user.click(
      within(navigation).getByRole('button', { name: 'Sale group' }),
    );
    await user.click(
      within(navigation).getByRole('button', { name: 'Old records group' }),
    );
    expect(
      within(navigation).queryByRole('button', { name: 'Pending Payments' }),
    ).toBeNull();

    // A closed group stays closed on other pages.
    await openPage(user, 'Parties');
    navigation = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(
      within(navigation).getByRole('button', { name: 'Sale group' }),
    ).toHaveAttribute('aria-expanded', 'false');

    // Opening New Sale opens the Sale group; Old records stays closed
    // through Focus Mode.
    let search = await openSearch(user);
    await user.type(search, 'New Sale');
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Items');
    navigation = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(
      within(navigation).getByRole('button', { name: 'Sale group' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(navigation).getByRole('button', { name: 'Old records group' }),
    ).toHaveAttribute('aria-expanded', 'false');

    // Ctrl+K still finds a page inside a closed group, and its group opens.
    search = await openSearch(user);
    await user.type(search, 'Recycle');
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Recycle Bin' });
    navigation = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(
      within(navigation).getByRole('button', { name: 'Old records group' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(navigation).getByRole('button', { name: 'Recycle Bin' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('finds every page with Ctrl+K', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    for (const page of [
      'Home',
      'New Sale',
      'Sale',
      'Payment-In',
      'Pending Payments',
      'Opening receivables',
      'New Purchase',
      'Purchases',
      'Payment-Out',
      'Items',
      'Opening stock',
      'Stock Count',
      'Parties',
      'Reports',
      'Settings',
      'Old Import Records',
      'Recycle Bin',
    ]) {
      const search = await openSearch(user);
      await user.clear(search);
      await user.type(search, page);
      expect(
        within(
          screen.getByRole('listbox', { name: 'Search results' }),
        ).getByRole('option', { name: `${page}Page` }),
      ).toBeVisible();
      await user.keyboard('{Escape}');
    }
  });

  it('opens New Purchase in Focus Mode from the sidebar and from Ctrl+K', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'New Purchase');
    expect(
      await screen.findByRole('heading', { name: 'New Purchase' }),
    ).toBeVisible();
    // Focus Mode: the sidebar is hidden and Supplier has focus.
    expect(
      screen.queryByRole('navigation', { name: 'Main navigation' }),
    ).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveFocus();

    await openPage(user, 'Home');
    const search = await openSearch(user);
    await user.type(search, 'purchase');
    expect(
      within(screen.getByRole('listbox', { name: 'Search results' })).getByRole(
        'option',
        { name: 'New PurchasePage' },
      ),
    ).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'New Purchase' }),
    ).toBeVisible();
    await openPage(user, 'Home');
    expect(
      within(
        screen.getByRole('navigation', { name: 'Main navigation' }),
      ).getByRole('button', { name: 'Purchase group' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens an empty Payment-In from its + button', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Home');
    const navigation = screen.getByRole('navigation', {
      name: 'Main navigation',
    });
    await user.click(
      within(navigation).getByRole('button', { name: 'New Payment-In' }),
    );
    await screen.findByRole('heading', { name: 'Payment-In' });
    const partyField = screen.getByRole('combobox', { name: 'Party' });
    expect(partyField).toHaveValue('');
    expect(partyField).toHaveFocus();
    expect(
      within(navigation).getByRole('button', { name: 'Payment-In' }),
    ).toHaveAttribute('aria-current', 'page');

    // Already on Payment-In: + moves focus back to Party.
    within(navigation).getByRole('button', { name: 'New Payment-In' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox', { name: 'Party' })).toHaveFocus();
  });

  it('opens a party, an item and an invoice from Ctrl+K', async () => {
    const user = userEvent.setup();
    const api = sidebarApi();
    render(<App api={api} />);
    await screen.findByRole('heading', { name: 'New Sale' });

    let search = await openSearch(user);
    await user.type(search, 'synthetic party');
    const results = screen.getByRole('listbox', { name: 'Search results' });
    expect(
      within(results).getByRole('group', { name: 'Parties' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('navigation', { name: 'Main navigation' }),
    ).toBeNull();
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Parties' });
    expect(screen.getByRole('textbox', { name: 'Search Parties' })).toHaveValue(
      party.name,
    );
    expect(search).toHaveValue('');

    search = await openSearch(user);
    await user.type(search, 'synthetic item');
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Items' });
    expect(screen.getByRole('textbox', { name: 'Search Items' })).toHaveValue(
      item.name,
    );

    search = await openSearch(user);
    await user.type(search, record.invoiceNumber);
    expect(
      screen.getByRole('option', { name: new RegExp(record.invoiceNumber) }),
    ).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: record.invoiceNumber }),
    ).toBeVisible();
    expect(api.getInvoice).toHaveBeenCalledWith(record.id);
    expect(api.createInvoice).not.toHaveBeenCalled();
  });

  it('moves with arrow keys, opens with Enter and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    const search = await openSearch(user);
    await user.type(search, 'synthetic');
    const options = within(
      screen.getByRole('listbox', { name: 'Search results' }),
    ).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      `${party.name}Party`,
      `${item.name}Item`,
      `${record.invoiceNumber}Invoice · ${party.name} · ${record.invoiceDate}`,
    ]);
    expect(search).toHaveAttribute('aria-activedescendant', options[0].id);
    await user.keyboard('{ArrowDown}');
    expect(search).toHaveAttribute('aria-activedescendant', options[1].id);
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(search).toHaveAttribute('aria-activedescendant', options[2].id);
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(
      screen.queryByRole('listbox', { name: 'Search results' }),
    ).toBeNull();
    expect(
      screen.getByRole('navigation', { name: 'Main navigation' }),
    ).toBeVisible();

    await user.type(search, 'nothing like this');
    expect(screen.getByText('No matches')).toHaveAttribute('role', 'status');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'New Sale' })).toBeVisible();
  });

  it('keeps the unsaved invoice guard when Ctrl+K opens an invoice', async () => {
    const user = userEvent.setup();
    const api = sidebarApi(true);
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Resume draft' }),
    );
    const search = await openSearch(user);
    await user.type(search, record.invoiceNumber);
    await user.keyboard('{Enter}');
    const prompt = screen.getByRole('dialog', {
      name: 'Discard unsaved invoice?',
    });
    expect(api.getInvoice).not.toHaveBeenCalled();
    await user.click(
      within(prompt).getByRole('button', { name: 'Continue editing' }),
    );
    expect(screen.getByRole('heading', { name: 'New Sale' })).toBeVisible();
    expect(api.clearDraft).not.toHaveBeenCalled();

    await user.type(search, record.invoiceNumber);
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('button', { name: 'Discard invoice' }));
    expect(
      await screen.findByRole('heading', { name: record.invoiceNumber }),
    ).toBeVisible();
    await waitFor(() => expect(api.getInvoice).toHaveBeenCalledWith(record.id));
    expect(api.createInvoice).not.toHaveBeenCalled();
  });
});
