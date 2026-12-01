import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { modalDismissedWithRestoredFocus } from './native-modal-focus.mjs';

test('serialized native readiness waits for both dismissal and original focus', () => {
  const opener = { isConnected: true };
  const other = { isConnected: true };
  let dialog = {};
  const document = {
    activeElement: other,
    querySelector(selector) {
      assert.equal(selector, '[role="dialog"]:not([aria-modal="false"])');
      return dialog;
    },
  };
  const ready = () =>
    runInNewContext(`(${modalDismissedWithRestoredFocus.toString()})(opener)`, {
      document,
      opener,
    });

  assert.equal(ready(), false, 'open modal blocks readiness');
  document.activeElement = opener;
  assert.equal(
    ready(),
    false,
    'focus alone is insufficient while modal exists',
  );
  dialog = null;
  document.activeElement = other;
  assert.equal(
    ready(),
    false,
    'unmount alone is insufficient before restoration',
  );
  document.activeElement = opener;
  assert.equal(ready(), true, 'both observable conditions are satisfied');
  opener.isConnected = false;
  assert.equal(ready(), false, 'a detached opener cannot satisfy readiness');
});
