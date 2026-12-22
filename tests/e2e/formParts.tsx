// Test-only page with the shared form parts (#130). form-parts.spec.ts loads it
// into the running test app, so the old screen styles are on the page too.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DiscardDialog } from '../../apps/desktop/src/components/DiscardDialog';
import {
  Button,
  Input,
  Select,
} from '../../apps/desktop/src/components/FormControls';
import {
  LastSaved,
  ToastProvider,
  useToast,
} from '../../apps/desktop/src/components/SaveMessages';
import { StatusBadge } from '../../apps/desktop/src/components/StatusBadge';
import { Field, Modal } from '../../apps/desktop/src/components/ui';

function Parts() {
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  const [editing, setEditing] = useState(false);
  return (
    <main className="app-shell premium-workspace" data-screen="payments">
      <div className="form-stack">
        <h1>Form parts</h1>
        <Field label="Party" hint="Search by name, city or phone" required>
          <Input defaultValue="Demo Traders" />
        </Field>
        <Field label="Amount (₹)" error="Amount must be more than 0." required>
          <Input money defaultValue="0.00" />
        </Field>
        <Field label="Method">
          <Select>
            <option>Cash</option>
          </Select>
        </Field>
        <Field label="Bill date">
          <Input defaultValue="22/12/2026" disabled />
        </Field>
        <Button
          kind="main"
          shortcut="F8"
          onClick={() =>
            toast.saved('Receipt saved · ₹5,000.00 · Demo Traders')
          }
        >
          Save receipt
        </Button>
        <Button shortcut="Esc" onClick={() => setLeaving(true)}>
          Cancel
        </Button>
        <Button
          kind="danger"
          onClick={() => toast.notSaved('Check Due and save again.')}
        >
          Reverse receipt
        </Button>
        <Button kind="main" busyText="Saving…">
          Save
        </Button>
        <Button onClick={() => setEditing(true)}>Edit party</Button>
        <StatusBadge tone="paid">Paid</StatusBadge>
        <StatusBadge tone="part">Part paid</StatusBadge>
        <StatusBadge tone="due">Due</StatusBadge>
        <StatusBadge tone="off">Cancelled</StatusBadge>
        <LastSaved record="R/2026-27/0012 · ₹5,000.00" />
        <DiscardDialog
          open={leaving}
          onKeepEditing={() => setLeaving(false)}
          onDiscard={() => setLeaving(false)}
        />
        {editing && (
          <Modal open onOpenChange={setEditing} title="Edit party">
            <Field label="City">
              <Input autoFocus />
            </Field>
            <Button kind="main">Save party</Button>
          </Modal>
        )}
      </div>
    </main>
  );
}

export function showFormParts() {
  const app = document.getElementById('root');
  if (app) app.hidden = true;
  const page = document.createElement('div');
  document.body.append(page);
  createRoot(page).render(
    <ToastProvider>
      <Parts />
    </ToastProvider>,
  );
}
