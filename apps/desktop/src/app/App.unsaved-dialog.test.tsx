import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  makeApi,
  party,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

// The window is closed while an add or edit dialog is open (#231, #235).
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

const WAIT = /Please wait/;
const partyName = () => screen.getByRole('textbox', { name: /Party name/ });
async function openAddParty(api = makeApi()) {
  const user = userEvent.setup();
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: '+ Add Party' }));
  return { user, api };
}

it('New Sale with only a name typed in Add Party: discards it and leaves no draft', async () => {
  const { user, api } = await openAddParty();
  await user.type(partyName(), 'Demo name');
  await closeWindow();
  expect(question()).toHaveTextContent('What you typed is not saved.');
  expect(question()).not.toHaveTextContent(WAIT);
  await user.click(
    within(question()!).getByRole('button', {
      name: 'Discard changes & close',
    }),
  );
  expect(native.close).toHaveBeenCalledOnce();
  expect(api.saveDraft).not.toHaveBeenCalled();
});

it('New Sale with an empty Add Party closes without a question', async () => {
  await openAddParty();
  await closeWindow();
  expect(native.close).toHaveBeenCalledOnce();
});

it('an unfinished bill under Add Party: keeps the draft and says the rest is not kept', async () => {
  const api = makeApi();
  const user = userEvent.setup();
  render(<App api={api} />);
  const notes = await screen.findByRole('textbox', { name: /Notes/ });
  await user.type(notes, 'Demo note');
  await user.click(screen.getByRole('button', { name: '+ Add Party' }));
  await user.type(partyName(), 'Demo name');
  await closeWindow();
  const dialog = screen.getByRole('dialog', {
    name: 'Keep your unfinished invoice?',
  });
  expect(dialog).toHaveTextContent('What you typed in Add Party is not kept.');
  expect(dialog).not.toHaveTextContent(WAIT);
  await user.click(
    within(dialog).getByRole('button', { name: 'Keep draft & close' }),
  );
  expect(api.saveDraft).toHaveBeenLastCalledWith(
    expect.objectContaining({ notes: 'Demo note' }),
  );
  expect(native.close).toHaveBeenCalledOnce();
});

it('asks to wait only while the new party is being saved', async () => {
  let finish!: () => void;
  const { user } = await openAddParty(
    makeApi({
      createParty: vi.fn(
        () =>
          new Promise<typeof party>((resolve) => {
            finish = () => resolve({ ...party, id: 'p9', name: 'Demo name' });
          }),
      ),
    }),
  );
  await user.type(partyName(), 'Demo name{Enter}');
  await closeWindow();
  expect(question()).toHaveTextContent('Please wait for the save to finish.');
  expect(
    within(question()!).getByRole('button', {
      name: 'Discard changes & close',
    }),
  ).toBeDisabled();
  await act(async () => finish());
  // The bill has the new party now, so its draft can stay.
  const dialog = await screen.findByRole('dialog', {
    name: 'Keep your unfinished invoice?',
  });
  expect(dialog).not.toHaveTextContent(WAIT);
  expect(
    within(dialog).getByRole('button', { name: 'Keep draft & close' }),
  ).toBeEnabled();
  expect(native.close).not.toHaveBeenCalled();
});

it('the question goes away when the save it waited for is done', async () => {
  const user = userEvent.setup();
  let finish!: () => void;
  render(
    <App
      api={makeApi({
        createParty: vi.fn(
          () =>
            new Promise<typeof party>((resolve) => {
              finish = () => resolve({ ...party, id: 'p9', name: 'Demo name' });
            }),
        ),
      })}
    />,
  );
  await openPage(user, 'Parties');
  await user.click(await screen.findByRole('button', { name: 'Add Party' }));
  await user.type(partyName(), 'Demo name{Enter}');
  await closeWindow();
  expect(question()).toHaveTextContent('Please wait for the save to finish.');
  await act(async () => finish());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await closeWindow();
  expect(native.close).toHaveBeenCalledOnce();
});
