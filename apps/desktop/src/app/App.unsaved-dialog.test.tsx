import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { makeApi } from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

// The window is closed while an add or edit dialog is open (#231).
const native = vi.hoisted(() => ({
  isTauri: vi.fn(),
  onCloseRequested: vi.fn(),
  close: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: native.isTauri }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => native }));

let requestClose!: (event: { preventDefault: () => void }) => void;
beforeEach(() => {
  native.isTauri.mockReturnValue(true);
  native.close.mockReset().mockResolvedValue(undefined);
  native.onCloseRequested.mockImplementation((listener) => {
    requestClose = listener;
    return Promise.resolve(vi.fn());
  });
});
const closeWindow = () =>
  act(async () => requestClose({ preventDefault: vi.fn() }));
const question = () =>
  screen.queryByRole('dialog', { name: 'Discard changes and close?' });

it.each([
  ['Parties', 'Add Party', 'Party name'],
  ['Items', 'Add Item', 'Item name'],
])(
  'on %s it asks first when something is typed in the dialog',
  async (page, title, field) => {
    const user = userEvent.setup();
    render(<App api={makeApi()} />);
    await openPage(user, page);
    await user.click(await screen.findByRole('button', { name: title }));
    const name = screen.getByRole('textbox', { name: new RegExp(field) });
    await user.type(name, 'Demo name');
    await closeWindow();
    expect(native.close).not.toHaveBeenCalled();
    expect(question()).toHaveTextContent('What you typed is not saved.');

    // Keep editing: the dialog and its text are still there.
    await user.click(
      within(question()!).getByRole('button', { name: 'Keep editing' }),
    );
    expect(question()).toBeNull();
    expect(screen.getByRole('dialog', { name: title })).toBeVisible();
    expect(name).toHaveValue('Demo name');

    await closeWindow();
    await user.click(
      within(question()!).getByRole('button', {
        name: 'Discard changes & close',
      }),
    );
    expect(native.close).toHaveBeenCalledOnce();
  },
);

it.each(['nothing is typed', 'the typed text was discarded'])(
  'does not ask when %s',
  async (state) => {
    const user = userEvent.setup();
    render(<App api={makeApi()} />);
    await openPage(user, 'Parties');
    await user.click(await screen.findByRole('button', { name: 'Add Party' }));
    if (state !== 'nothing is typed') {
      await user.type(
        screen.getByRole('textbox', { name: /Party name/ }),
        'Demo',
      );
      await user.keyboard('{Escape}');
      await user.click(screen.getByRole('button', { name: 'Discard' }));
    }
    await closeWindow();
    expect(question()).toBeNull();
    expect(native.close).toHaveBeenCalledOnce();
  },
);
