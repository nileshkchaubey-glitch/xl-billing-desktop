import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ActionMenu } from './ActionMenu';

it('opens from the keyboard, navigates, selects and restores focus on Escape', async () => {
  const user = userEvent.setup();
  const open = vi.fn();
  render(
    <ActionMenu
      label="Row actions"
      items={[
        { label: 'Open invoice', onSelect: open },
        { label: 'Another action', onSelect: vi.fn() },
      ]}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'Row actions' });
  trigger.focus();
  await user.keyboard('{ArrowUp}');
  expect(
    screen.getByRole('menuitem', { name: 'Another action' }),
  ).toHaveFocus();
  await user.keyboard('{Home}');
  expect(screen.getByRole('menuitem', { name: 'Open invoice' })).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(
    screen.getByRole('menuitem', { name: 'Another action' }),
  ).toHaveFocus();
  await user.keyboard('o{Enter}');
  expect(open).toHaveBeenCalledOnce();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}{Escape}');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

it('keeps checkbox menus open and closes on an outside pointer', async () => {
  const user = userEvent.setup();
  function Columns() {
    const [checked, setChecked] = useState(true);
    return (
      <>
        <ActionMenu
          label="Columns"
          items={[
            { label: 'Date', checked, onSelect: () => setChecked(!checked) },
          ]}
        />
        <button>Outside</button>
      </>
    );
  }
  render(<Columns />);
  await user.click(screen.getByRole('button', { name: 'Columns' }));
  await user.keyboard(' ');
  expect(
    screen.getByRole('menuitemcheckbox', { name: 'Date' }),
  ).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByRole('menu')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Outside' }));
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
});
