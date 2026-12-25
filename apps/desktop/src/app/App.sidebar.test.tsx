import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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
import { displayDate } from '../lib/money';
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

/** The names of the open groups: "Sale", "Purchase" and so on. */
function openGroups() {
  return within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getAllByRole('button', { name: / group$/ })
    .filter((header) => header.getAttribute('aria-expanded') === 'true')
    .map((header) => header.textContent);
}

function groupHeader(name: string) {
  return within(
    screen.getByRole('navigation', { name: 'Main navigation' }),
  ).getByRole('button', { name: `${name} group` });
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
      'Item costs',
      'Parties',
      'Reports',
      'Settings',
      'Old Import Records',
      'Recycle Bin',
    ]);
    // Four groups, each a real button that says whether it is open. Only the
    // group of the page that was on screen is open (#184).
    expect(
      within(navigation)
        .getAllByRole('button', { name: / group$/ })
        .map((header) => [
          header.textContent,
          header.getAttribute('aria-expanded'),
        ]),
    ).toEqual([
      ['Sale', 'true'],
      ['Purchase', 'false'],
      ['Items & Stock', 'false'],
      ['Old records', 'false'],
    ]);
    // Every group holds its own pages, also while it is closed.
    for (const [name, pages] of [
      [
        'Sale group',
        [
          'New Sale',
          'Sale',
          'Payment-In',
          'Pending Payments',
          'Opening receivables',
        ],
      ],
      ['Purchase group', ['New Purchase', 'Purchases', 'Payment-Out']],
      [
        'Items & Stock group',
        ['Items', 'Opening stock', 'Stock Count', 'Item costs'],
      ],
      ['Old records group', ['Old Import Records', 'Recycle Bin']],
    ] as const) {
      const header = within(navigation).getByRole('button', { name });
      const group = document.getElementById(
        header.getAttribute('aria-controls')!,
      )!;
      expect(group).toHaveAttribute('role', 'group');
      expect(group).toHaveAttribute('aria-labelledby', header.id);
      expect(
        Array.from(group.querySelectorAll('.nav-label')).map(
          (label) => label.textContent,
        ),
      ).toEqual(pages);
    }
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
    const oldRecords = groupHeader('Old records');
    oldRecords.focus();
    await user.keyboard('{Enter}');
    expect(oldRecords).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Enter}');
    expect(oldRecords).toHaveAttribute('aria-expanded', 'false');
    expect(openGroups()).toEqual([]);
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

  it('keeps only one group open, with the mouse and with the keyboard (#184)', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Home');
    expect(openGroups()).toEqual(['Sale']);

    await user.click(groupHeader('Purchase'));
    expect(openGroups()).toEqual(['Purchase']);
    expect(screen.queryByRole('button', { name: 'Payment-In' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Payment-Out' })).toBeVisible();
    // The arrow keys go from the closed Sale header to the next header.
    groupHeader('Sale').focus();
    await user.keyboard('{ArrowDown}');
    expect(groupHeader('Purchase')).toHaveFocus();

    groupHeader('Items & Stock').focus();
    await user.keyboard('{Enter}');
    expect(openGroups()).toEqual(['Items & Stock']);
    expect(groupHeader('Items & Stock')).toHaveFocus();
    groupHeader('Old records').focus();
    await user.keyboard(' ');
    expect(openGroups()).toEqual(['Old records']);

    // The open group can be closed too; the page stays as it is.
    await user.click(groupHeader('Old records'));
    expect(openGroups()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('opens the group of the page that opens and closes the other one', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });

    // Ctrl+K finds a page inside a closed group, and its group opens.
    let search = await openSearch(user);
    await user.type(search, 'Recycle');
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Recycle Bin' });
    expect(openGroups()).toEqual(['Old records']);
    expect(screen.getByRole('button', { name: 'Recycle Bin' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // Pages without a group keep the open group as it is.
    await openPage(user, 'Parties');
    expect(openGroups()).toEqual(['Old records']);
    await user.click(groupHeader('Purchase'));
    await openPage(user, 'Settings');
    expect(openGroups()).toEqual(['Purchase']);

    // An item from Ctrl+K opens Items, so Items & Stock opens.
    search = await openSearch(user);
    await user.type(search, 'synthetic item');
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Items' });
    expect(openGroups()).toEqual(['Items & Stock']);

    // Another group is open to look at; the header of the closed group shows
    // that the page on screen is inside it.
    await user.click(groupHeader('Sale'));
    expect(openGroups()).toEqual(['Sale']);
    expect(groupHeader('Items & Stock')).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(groupHeader('Sale')).not.toHaveAttribute('aria-current');
    // Choosing the page on screen again opens its group.
    search = await openSearch(user);
    await user.type(search, 'Items');
    await user.keyboard('{Enter}');
    expect(openGroups()).toEqual(['Items & Stock']);
    expect(groupHeader('Items & Stock')).not.toHaveAttribute('aria-current');

    // The New Sale button of the Sale list opens Focus Mode, which hides the
    // sidebar. When it comes back, the group of the page is the open one.
    await openPage(user, 'Sale');
    await user.click(groupHeader('Purchase'));
    // The sidebar link is in the closed group, so this is the page's button.
    await user.click(screen.getByRole('button', { name: /New Sale/ }));
    await screen.findByRole('heading', { name: 'New Sale' });
    await user.click(screen.getByRole('button', { name: 'Show navigation' }));
    expect(openGroups()).toEqual(['Sale']);
    // A choice made here stays when Focus Mode hides the sidebar for a while.
    await user.click(groupHeader('Purchase'));
    await user.click(screen.getByRole('button', { name: 'Hide navigation' }));
    await user.click(screen.getByRole('button', { name: 'Show navigation' }));
    expect(openGroups()).toEqual(['Purchase']);
  });

  it('ignores the second press of a double-click after the groups moved', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Home');
    const place = { clientX: 60, clientY: 420 };
    fireEvent.click(groupHeader('Items & Stock'), place);
    expect(openGroups()).toEqual(['Items & Stock']);
    // Sale closed, so another page is under the mouse now.
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }), place);
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // A double-click on a header that did not move opens it once.
    fireEvent.click(groupHeader('Items & Stock'), place);
    expect(openGroups()).toEqual(['Items & Stock']);
    // Only the next press is checked: after a press at another place, the old
    // place works again at once.
    fireEvent.click(screen.getByRole('button', { name: 'Items' }), {
      clientX: 60,
      clientY: 260,
    });
    await screen.findByRole('heading', { name: 'Items' });
    fireEvent.click(screen.getByRole('button', { name: 'Parties' }), place);
    expect(
      await screen.findByRole('heading', { name: 'Parties' }),
    ).toBeVisible();
    // A press at another place works at once.
    fireEvent.click(groupHeader('Purchase'), place);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }), {
      clientX: 60,
      clientY: 500,
    });
    expect(
      await screen.findByRole('heading', { name: 'Settings' }),
    ).toBeVisible();
  });

  it('moves the focus to the header when a group closes around it', async () => {
    const user = userEvent.setup();
    render(<App api={sidebarApi()} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Payment-In');
    await screen.findByRole('heading', { name: 'Payment-In' });
    screen.getByRole('button', { name: 'Pending Payments' }).focus();
    act(() => {
      groupHeader('Purchase').click();
    });
    expect(openGroups()).toEqual(['Purchase']);
    expect(groupHeader('Sale')).toHaveFocus();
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
      'Item costs',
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
      `${record.invoiceNumber}Invoice · ${party.name} · ${displayDate(record.invoiceDate)}`,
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
      name: 'Discard changes?',
    });
    expect(api.getInvoice).not.toHaveBeenCalled();
    await user.click(
      within(prompt).getByRole('button', { name: 'Keep editing' }),
    );
    expect(screen.getByRole('heading', { name: 'New Sale' })).toBeVisible();
    expect(api.clearDraft).not.toHaveBeenCalled();

    await user.type(search, record.invoiceNumber);
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(
      await screen.findByRole('heading', { name: record.invoiceNumber }),
    ).toBeVisible();
    await waitFor(() => expect(api.getInvoice).toHaveBeenCalledWith(record.id));
    expect(api.createInvoice).not.toHaveBeenCalled();
  });
});
