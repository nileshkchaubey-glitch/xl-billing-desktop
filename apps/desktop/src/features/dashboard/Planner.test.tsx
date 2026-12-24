import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  PlannerLine,
} from '../../../../../packages/contracts';
import { PageMemoryProvider } from '../../components/pageMemory';
import { ToastProvider } from '../../components/SaveMessages';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { Planner } from './Planner';

const today = '2026-12-25';
const line = (id: string, more: Partial<PlannerLine> = {}): PlannerLine => ({
  id,
  kind: 'JOB',
  text: `Job ${id}`,
  day: today,
  doneOn: null,
  createdAt: '2026-12-20T00:00:00.000Z',
  ...more,
});
const sample = [
  line('any', { day: null }),
  line('later', { day: '2026-12-26' }),
  line('now'),
  line('late', { day: '2026-12-22' }),
  line('done', { doneOn: today }),
  line('note', { kind: 'NOTE', day: null, text: 'Tempo at 4 PM' }),
];
function show(lines: PlannerLine[] = [], more: Partial<BillingApi> = {}) {
  const api = makeApi({
    listPlannerLines: vi.fn().mockResolvedValue(lines),
    addPlannerLine: vi.fn().mockResolvedValue(line('saved')),
    changePlannerLine: vi.fn().mockResolvedValue(line('saved')),
    tickPlannerLine: vi.fn().mockResolvedValue(line('saved')),
    deletePlannerLine: vi.fn().mockResolvedValue(undefined),
    ...more,
  });
  const ui = (home: boolean) => (
    <PageMemoryProvider>
      <ToastProvider>
        {home && <Planner api={api} today={today} wait={false} />}
      </ToastProvider>
    </PageMemoryProvider>
  );
  const { rerender } = render(ui(true));
  return {
    api,
    user: userEvent.setup(),
    home: (on: boolean) => rerender(ui(on)),
  };
}
const box = () =>
  screen.findByRole('textbox', { name: 'Write a job or a note' });
const rows = (name = 'Jobs') =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);
const tickOf = (text: string) =>
  screen.getByRole('checkbox', { name: `Done: ${text}` });
const failed = () => vi.fn().mockRejectedValue(new Error('Synthetic problem.'));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the lists', () => {
  it('shows late jobs first, then by day, then any day, with notes and done apart', async () => {
    const { user } = show(sample);
    await box();
    expect(rows()).toEqual([
      'Job lateFrom 22 Dec',
      'Job now',
      'Job laterTomorrow',
      'Job any',
    ]);
    expect(rows('Notes')).toEqual(['Tempo at 4 PM']);
    expect(screen.getByText('1 of 3 done today')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Done jobs' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Done (1)' }));
    expect(rows('Done jobs')).toEqual(['Job done']);
  });
  it('says what to do when it is empty', async () => {
    show();
    await box();
    expect(screen.getByText('No job for today')).toBeVisible();
    expect(screen.getByText(/^No job yet\. Write your first/)).toBeVisible();
  });
  it('shows 5 jobs and the rest on request', async () => {
    const { user } = show([1, 2, 3, 4, 5, 6, 7].map((id) => line(`${id}`)));
    await box();
    expect(rows()).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: 'See 2 more jobs' }));
    expect(rows()).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Show fewer jobs' }));
    expect(rows()).toHaveLength(5);
  });
  it('loads again after a failed read', async () => {
    const { user } = show([], {
      listPlannerLines: vi
        .fn()
        .mockRejectedValueOnce(new Error('Synthetic problem.'))
        .mockResolvedValue(sample),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load the planner. Synthetic problem.',
    );
    await user.click(
      screen.getByRole('button', { name: 'Load planner again' }),
    );
    await box();
    expect(rows()).toHaveLength(4);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('writing', () => {
  it('adds a job with Enter for the chosen day, and a note with Shift + Enter', async () => {
    const { api, user } = show();
    await user.type(await box(), '  Pack order 5  {Enter}');
    expect(rows()).toEqual(['Pack order 5']);
    expect(await box()).toHaveFocus();
    expect(await box()).toHaveValue('');
    expect(await screen.findByText('Job saved')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Tomorrow' }));
    await user.keyboard('Send rates{Enter}');
    await user.click(screen.getByRole('button', { name: 'Any day' }));
    await user.keyboard('Clean the shelf{Enter}');
    await user.keyboard('Rate list changed{Shift>}{Enter}{/Shift}');
    expect(await screen.findByText('Note saved')).toBeVisible();
    expect(rows('Notes')).toEqual(['Rate list changed']);
    expect(
      vi
        .mocked(api.addPlannerLine)
        .mock.calls.map(([input]) => [
          input.kind,
          input.text,
          input.day,
          input.createdAt,
        ]),
    ).toEqual([
      ['JOB', 'Pack order 5', today, null],
      ['JOB', 'Send rates', '2026-12-26', null],
      ['JOB', 'Clean the shelf', null, null],
      ['NOTE', 'Rate list changed', null, null],
    ]);
  });
  it('adds nothing for an empty line or a held Enter, and Esc clears the box', async () => {
    const { api, user } = show();
    await user.type(await box(), '   {Enter}');
    fireEvent.change(await box(), { target: { value: 'Held' } });
    fireEvent.keyDown(await box(), { key: 'Enter', repeat: true });
    expect(api.addPlannerLine).not.toHaveBeenCalled();
    const pageEsc = vi.fn();
    window.addEventListener('keydown', pageEsc);
    await user.keyboard('{Escape}');
    expect(await box()).toHaveValue('');
    expect(pageEsc).not.toHaveBeenCalled();
    // With nothing to clear, Esc is for the page again.
    await user.keyboard('{Escape}');
    expect(pageEsc).toHaveBeenCalledOnce();
    window.removeEventListener('keydown', pageEsc);
  });
  it('takes a job that is not saved away and gives the words back', async () => {
    const { user } = show([], { addPlannerLine: failed() });
    await user.type(await box(), 'Call Asha{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Synthetic problem.',
    );
    expect(await box()).toHaveValue('Call Asha');
    expect(screen.queryByRole('list', { name: 'Jobs' })).toBeNull();
  });
  it('keeps words that are not added yet when another page opens', async () => {
    const { user, home } = show();
    await user.type(await box(), 'Half a jo');
    home(false);
    home(true);
    expect(await box()).toHaveValue('Half a jo');
  });
});

describe('changing the words', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await box();
    await user.click(screen.getByRole('button', { name: 'Job now' }));
    const edit = screen.getByRole('textbox', { name: 'Change: Job now' });
    expect(edit).toHaveFocus();
    await user.clear(edit);
    return edit;
  };
  it('saves once with Enter, and keeps the old words with Esc or no words', async () => {
    const { api, user } = show(sample);
    await user.type(await open(user), 'New words{Escape}');
    expect(screen.getByRole('button', { name: 'Job now' })).toBeVisible();
    await user.type(await open(user), '{Enter}');
    expect(screen.getByRole('button', { name: 'Job now' })).toBeVisible();
    expect(api.changePlannerLine).not.toHaveBeenCalled();
    await user.type(await open(user), 'New words{Enter}');
    expect(screen.getByRole('button', { name: 'New words' })).toBeVisible();
    expect(await box()).toHaveFocus();
    expect(await screen.findByText('Job saved')).toBeVisible();
    expect(api.changePlannerLine).toHaveBeenCalledExactlyOnceWith(
      'now',
      'New words',
    );
  });
  it('puts the old words back when the save fails', async () => {
    const { user } = show(sample, { changePlannerLine: failed() });
    await user.type(await open(user), 'New words{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.');
    expect(screen.getByRole('button', { name: 'Job now' })).toBeVisible();
  });
});

describe('ticking', () => {
  const click = (text: string) => {
    tickOf(text).focus();
    fireEvent.click(tickOf(text));
  };
  it('keeps the job for a moment, moves it to Done, and moves the focus on', async () => {
    const { api } = show(sample);
    await box();
    vi.useFakeTimers();
    click('Job late');
    expect(rows()[0]).toBe('Job late');
    expect(screen.getByText('2 of 3 done today')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(api.tickPlannerLine).toHaveBeenCalledExactlyOnceWith('late', today);
    expect(rows()).toEqual(['Job now', 'Job laterTomorrow', 'Job any']);
    expect(tickOf('Job now')).toHaveFocus();
    // Ticking again brings it back, with the focus on it.
    fireEvent.click(screen.getByRole('button', { name: 'Done (2)' }));
    click('Job late');
    expect(rows()[0]).toBe('Job lateFrom 22 Dec');
    expect(tickOf('Job late')).toHaveFocus();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(api.tickPlannerLine).toHaveBeenLastCalledWith('late', null);
  });
  it('can be taken back at once', async () => {
    show(sample);
    await box();
    vi.useFakeTimers();
    click('Job now');
    click('Job now');
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(rows()).toContain('Job now');
    expect(tickOf('Job now')).toHaveFocus();
  });
  it('gives a second tick its full time', async () => {
    show(sample);
    await box();
    vi.useFakeTimers();
    click('Job now');
    await act(() => vi.advanceTimersByTimeAsync(600));
    click('Job now');
    click('Job now');
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(rows()).toContain('Job now');
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(rows()).not.toContain('Job now');
  });
  it('puts the job back when the save fails', async () => {
    show(sample, { tickPlannerLine: failed() });
    await box();
    click('Job now');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.');
    expect(tickOf('Job now')).not.toBeChecked();
    expect(screen.getByText('1 of 3 done today')).toBeVisible();
  });
  it('says when all is done', async () => {
    show([line('one')]);
    await box();
    click('Job one');
    expect(screen.getByText('All done for today')).toBeVisible();
  });
});

describe('deleting', () => {
  it('deletes at once, and Undo brings the same line back to its place', async () => {
    const { api, user } = show(sample);
    await box();
    await user.click(screen.getByRole('button', { name: 'Delete: Job now' }));
    expect(rows()).toHaveLength(3);
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(rows()[1]).toBe('Job now');
    expect(await box()).toHaveFocus();
    await waitFor(() =>
      expect(api.addPlannerLine).toHaveBeenCalledExactlyOnceWith(line('now')),
    );
    expect(api.deletePlannerLine).toHaveBeenCalledExactlyOnceWith('now');
  });
  it('drops Undo with Esc or the next step', async () => {
    const { user } = show(sample);
    await box();
    await user.click(screen.getByRole('button', { name: 'Delete: Job now' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(await box()).toHaveFocus();
    await user.click(
      screen.getByRole('button', { name: 'Delete: Tempo at 4 PM' }),
    );
    expect(screen.queryByRole('list', { name: 'Notes' })).toBeNull();
    await user.click(tickOf('Job any'));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
  it('puts the line back when the delete fails, and keeps Undo when Undo fails', async () => {
    const { user } = show(sample, {
      deletePlannerLine: vi
        .fn()
        .mockRejectedValueOnce(new Error('Synthetic problem.'))
        .mockResolvedValue(undefined),
      addPlannerLine: failed(),
    });
    await box();
    const press = () =>
      user.click(screen.getByRole('button', { name: 'Delete: Job now' }));
    await press();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.');
    expect(rows()[1]).toBe('Job now');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    await press();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: 'Undo' })).toHaveFocus();
    expect(rows()).toHaveLength(3);
  });
});

it('shows a line once when Undo is faster than a delete that fails', async () => {
  let fail: (problem: Error) => void = () => undefined;
  const { user } = show(sample, {
    deletePlannerLine: vi.fn(
      () => new Promise<void>((_, reject) => (fail = reject)),
    ),
  });
  await box();
  await user.click(screen.getByRole('button', { name: 'Delete: Job now' }));
  await user.keyboard('{Enter}');
  fail(new Error('Synthetic problem.'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Not saved.');
  expect(screen.getAllByRole('button', { name: 'Job now' })).toHaveLength(1);
});

it('takes a failed tick back in lines that were read again, and keeps the rest', async () => {
  let fail: (problem: Error) => void = () => undefined;
  const api = makeApi({
    listPlannerLines: vi.fn(async (day: string) =>
      sample.map((one) =>
        one.id === 'now' && day !== today ? { ...one, doneOn: day } : one,
      ),
    ),
    tickPlannerLine: vi.fn(
      () => new Promise<PlannerLine>((_, reject) => (fail = reject)),
    ),
    addPlannerLine: vi.fn().mockResolvedValue(line('saved')),
  });
  const ui = (day: string) => (
    <ToastProvider>
      <Planner api={api} today={day} wait={false} />
    </ToastProvider>
  );
  const { rerender } = render(ui(today));
  const user = userEvent.setup();
  await box();
  await user.click(tickOf('Job now'));
  rerender(ui('2026-12-26'));
  await user.type(await box(), 'After midnight{Enter}');
  fail(new Error('Synthetic problem.'));
  // Saved one after the other: the new job only after the tick has failed.
  expect(await screen.findByText('Job saved')).toBeVisible();
  expect(rows()).toContain('After midnight');
  expect(tickOf('Job now')).not.toBeChecked();
});

it('moves rows only when Windows shows animations', async () => {
  const animate = vi.fn();
  HTMLElement.prototype.animate = animate;
  try {
    for (const calm of [true, false]) {
      vi.stubGlobal('matchMedia', () => ({ matches: calm }));
      const { user } = show([line('one')]);
      await user.type(
        (await screen.findAllByLabelText('Write a job or a note')).at(-1)!,
        'New one{Enter}',
      );
      expect(animate).toHaveBeenCalledTimes(calm ? 0 : 1);
    }
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  }
});
