import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { defaultPresentation } from './dashboardView';
import { ShowMenu } from './ShowMenu';

function setup() {
  function Subject() {
    const [show, setShow] = useState({
      ...defaultPresentation,
      format: 'Table' as (typeof defaultPresentation)['format'],
    });
    return (
      <>
        <ShowMenu show={show} onShow={setShow} />
        <button type="button">Elsewhere</button>
        <output>{JSON.stringify(show)}</output>
      </>
    );
  }
  render(<Subject />);
  return userEvent.setup();
}
const opener = () => screen.getByRole('button', { name: /^Choose what shows/ });
const box = () => screen.queryByRole('group', { name: 'Choose what shows' });

it('turns parts off and on at once, and says how many are hidden', async () => {
  const user = setup();
  await user.click(opener());
  expect(opener()).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('switch', { name: 'Sales trend' })).toHaveFocus();
  expect(screen.getAllByRole('switch')).toHaveLength(4);
  expect(
    screen.getByRole('button', { name: 'Show everything' }),
  ).toBeDisabled();
  await user.keyboard(' ');
  await user.click(screen.getByText('Short and low items'));
  expect(opener()).toHaveTextContent('Choose what shows 2 hidden');
  expect(screen.getByText(/"trend":false/)).toHaveTextContent('"stock":false');
  await user.click(screen.getByRole('button', { name: 'Show everything' }));
  expect(opener()).not.toHaveTextContent('hidden');
  // The chart type is not a part: it stays.
  expect(screen.getByText(/"format":"Table"/)).toBeInTheDocument();
});

it('closes with Esc, Close and a click outside, and gives the focus back', async () => {
  const user = setup();
  await user.click(opener());
  await user.keyboard('{Escape}');
  expect(box()).toBeNull();
  expect(opener()).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(box()).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^Close/ }));
  expect(box()).toBeNull();
  expect(opener()).toHaveFocus();
  await user.click(opener());
  await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
  expect(box()).toBeNull();
  expect(opener()).toHaveAttribute('aria-expanded', 'false');
});
