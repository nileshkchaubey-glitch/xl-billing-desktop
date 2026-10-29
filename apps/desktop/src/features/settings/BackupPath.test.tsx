import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { BackupPath } from './BackupPath';

it('keeps a long Unicode path complete and copies only after an explicit click', async () => {
  const user = userEvent.setup();
  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue();
  const path =
    'C:\\Synthetic\\' + 'Long folder '.repeat(30) + '\\दुकान\\backup';
  render(<BackupPath path={path} label="backup destination" />);
  expect(screen.getByTitle(path)).toHaveTextContent(path);
  expect(writeText).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole('button', { name: 'Copy backup destination' }),
  );
  expect(writeText).toHaveBeenCalledExactlyOnceWith(path);
  expect(screen.getByRole('status')).toHaveTextContent('Path copied.');
});

it('provides manual copy guidance after failure and allows retry without changing the path', async () => {
  const user = userEvent.setup();
  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockRejectedValueOnce(new Error('Clipboard unavailable'))
    .mockResolvedValueOnce();
  render(
    <BackupPath path="C:\\Synthetic\\backup" label="last backup folder" />,
  );
  const copy = screen.getByRole('button', { name: 'Copy last backup folder' });
  await user.click(copy);
  expect(screen.getByRole('status')).toHaveTextContent('press Ctrl+C');
  expect(copy).toBeEnabled();
  await user.click(copy);
  expect(screen.getByRole('status')).toHaveTextContent('Path copied.');
  expect(writeText).toHaveBeenCalledTimes(2);
});
