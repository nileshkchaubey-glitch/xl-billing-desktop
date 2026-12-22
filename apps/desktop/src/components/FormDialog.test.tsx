import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FormDialog } from './FormDialog';

// Real timing on purpose: act() would hide the moment this test is about.
beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false));
afterEach(() => vi.unstubAllGlobals());

const question = () =>
  [...document.querySelectorAll('[role="dialog"]')].find((dialog) =>
    dialog.textContent?.includes('Discard changes?'),
  );
const pressEscape = () =>
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  );

it('keeps editing when the second Esc comes the moment the question opens', async () => {
  const close = vi.fn();
  const root = createRoot(
    document.body.appendChild(document.createElement('div')),
  );
  root.render(
    <FormDialog
      title="Add Item"
      description="Type the Item."
      form={{ badSaves: 0, error: null, busy: false, dirty: true }}
      problems={{}}
      saveLabel="Save"
      onSave={vi.fn()}
      onClose={close}
    >
      <input aria-label="Item name" />
    </FormDialog>,
  );
  await vi.waitFor(() =>
    expect(document.activeElement?.closest('[role="dialog"]')).toBeTruthy(),
  );
  await new Promise((done) => setTimeout(done, 50));
  pressEscape();
  // Look again as soon as anything ran, so no time passes for the second Esc.
  for (let turn = 0; turn < 50 && !question(); turn++) await Promise.resolve();
  expect(question()).toBeTruthy();
  pressEscape();
  await vi.waitFor(() => expect(question()).toBeUndefined());
  expect(close).not.toHaveBeenCalled();
  root.unmount();
});
