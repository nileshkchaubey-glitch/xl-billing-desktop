import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Modal } from './ui';

it('restores the trigger when a conditionally mounted dialog auto-focuses its field', async () => {
  const user = userEvent.setup();
  function Example() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Edit master</button>
        {open && (
          <Modal open onOpenChange={setOpen} title="Edit master record">
            <label>
              Name
              <input autoFocus />
            </label>
            <button onClick={() => setOpen(false)}>Cancel</button>
          </Modal>
        )}
      </>
    );
  }
  render(<Example />);
  const trigger = screen.getByRole('button', { name: 'Edit master' });
  await user.click(trigger);
  expect(screen.getByLabelText('Name')).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(trigger).toHaveFocus());
});

it('returns focus to the opening control after Escape without a Radix Trigger', async () => {
  const user = userEvent.setup();
  function Example() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Keyboard help</button>
        <Modal open={open} onOpenChange={setOpen} title="Shortcuts">
          <button>Inside</button>
        </Modal>
      </>
    );
  }
  render(<Example />);
  const trigger = screen.getByRole('button', { name: 'Keyboard help' });
  await user.click(trigger);
  expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
});

it('preserves a feature-specific close focus handler', async () => {
  const user = userEvent.setup();
  const restore = vi.fn((event: Event) => event.preventDefault());
  function Example() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Create Item</button>
        <Modal
          open={open}
          onOpenChange={setOpen}
          title="Item"
          onCloseAutoFocus={restore}
        >
          <button>Inside</button>
        </Modal>
      </>
    );
  }
  render(<Example />);
  await user.click(screen.getByRole('button', { name: 'Create Item' }));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(restore).toHaveBeenCalledOnce());
});
