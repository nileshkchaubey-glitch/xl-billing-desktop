import type { ReactNode } from 'react';
import { ignoreHeldEnter } from '../../components/entryKeys';
import { Button } from '../../components/FormControls';
import { LastSaved } from '../../components/SaveMessages';
import { Modal } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { money } from '../../lib/money';
import type { InvoicePreview } from './invoiceSnapshot';

export function InvoiceHeading({
  editing = false,
  onHelp,
  draftStatus,
  saving,
  onSettings,
  numberPreview,
  workspaceControls,
}: {
  editing?: boolean;
  onHelp: () => void;
  draftStatus: string;
  saving: boolean;
  onSettings?: () => void;
  numberPreview: string;
  workspaceControls?: ReactNode;
}) {
  return (
    <header className="page-heading new-sale-heading">
      <div className="new-sale-title">
        <h1>{editing ? 'Edit Invoice' : 'New Sale'}</h1>
        <span className="list-chip">Sale</span>
        <span
          className={`draft-chip ${draftStatus.startsWith('Draft not') ? 'draft-chip--error' : ''}`}
          role="status"
          title={draftStatus}
        >
          {saving ? 'Saving invoice…' : draftStatus}
        </span>
      </div>
      <div className="new-sale-heading-actions">
        {workspaceControls}
        <div role="status">
          <span className="muted">{numberPreview}</span>
        </div>
        {onSettings && (
          <button
            type="button"
            className="icon-button"
            aria-label="New Sale settings"
            title="New Sale settings"
            disabled={saving}
            onClick={onSettings}
          >
            <Icon name="settings" />
          </button>
        )}
        <Button onClick={onHelp}>
          Keyboard help <kbd>?</kbd>
        </Button>
      </div>
    </header>
  );
}

interface ActionsProps {
  editing?: boolean;
  draftStatus: string;
  dirty: boolean;
  saving: boolean;
  /** Why the last save did not work. */
  problem: string | null;
  /** About the Bill date, which can be scrolled away above. */
  warning?: string;
  lastSaved: string | null;
  onCancel: () => void;
  onSave: (print: boolean) => Promise<void>;
  compactTotals?: InvoicePreview | null;
}

export function InvoiceActions({
  editing = false,
  draftStatus,
  dirty,
  saving,
  problem,
  warning,
  lastSaved,
  onCancel,
  onSave,
  compactTotals,
}: ActionsProps) {
  return (
    <footer className="invoice-actions">
      {problem && (
        <p className="invoice-problem" role="alert">
          Not saved. <span>{problem}</span>
        </p>
      )}
      {warning && !problem && (
        <p className="invoice-problem invoice-problem--warning" role="status">
          Bill date: {warning}
        </p>
      )}
      {!dirty && lastSaved ? (
        <LastSaved record={lastSaved} />
      ) : (
        <div className="draft-status">
          <span
            className={`status-dot ${draftStatus.startsWith('Draft not') ? 'danger' : ''}`}
          />
          <span>
            {dirty
              ? editing
                ? 'Changes not saved'
                : 'Bill not saved'
              : 'Ready'}
          </span>
        </div>
      )}
      {compactTotals !== undefined && (
        <div
          className="invoice-action-totals"
          role="group"
          aria-label="Billing totals"
        >
          <span>
            Total{' '}
            <strong>{compactTotals ? money(compactTotals.total) : '—'}</strong>
          </span>
          <span>
            Due{' '}
            <strong>
              {compactTotals ? money(compactTotals.balance) : '—'}
            </strong>
          </span>
        </div>
      )}
      <div className="action-buttons">
        <Button shortcut="Esc" onClick={onCancel} disabled={saving}>
          Cancel / Back
        </Button>
        <Button
          className="invoice-save-print"
          aria-keyshortcuts={editing ? 'Control+Shift+S' : 'Control+Shift+S F9'}
          onClick={() => {
            void onSave(true);
          }}
          disabled={saving}
        >
          Save &amp; Print {!editing && <kbd>F9</kbd>}
        </Button>
        {/* The key is part of the name here: "Save invoice F8". */}
        <Button
          kind="main"
          className="invoice-save-primary"
          aria-keyshortcuts="Control+S F8"
          onKeyDown={ignoreHeldEnter}
          onClick={() => {
            void onSave(false);
          }}
          busyText={saving ? 'Saving…' : undefined}
        >
          {editing ? 'Save Changes' : 'Save invoice'} <kbd>F8</kbd>
        </Button>
      </div>
    </footer>
  );
}

export function InvoicePrintConfirmation({
  editing,
  open,
  onOpenChange,
  onConfirm,
  onCloseAutoFocus,
}: {
  editing: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      title="Save before printing?"
      description={
        editing
          ? 'The changes are saved first. Then the new version prints.'
          : 'The bill is saved first and gets its number. Then it prints.'
      }
    >
      <div className="dialog-actions">
        <Button onClick={() => onOpenChange(false)}>Keep editing</Button>
        <Button kind="main" onClick={onConfirm}>
          Save &amp; Print
        </Button>
      </div>
    </Modal>
  );
}

export function InvoiceKeyboardHelp({
  editing = false,
  open,
  onOpenChange,
}: {
  editing?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Keyboard help"
      description="Quick keys"
    >
      <dl className="shortcut-list">
        <div>
          <dt>
            {editing
              ? 'Create Item from its search field'
              : 'Create Party or Item from its search field'}
          </dt>
          <dd>
            <kbd>Alt+N</kbd>
          </dd>
        </div>
        <div>
          <dt>Focus Party</dt>
          <dd>
            <kbd>F2</kbd>
          </dd>
        </div>
        <div>
          <dt>Go to Discount. Enter goes on to Received now</dt>
          <dd>
            <kbd>F4</kbd> <kbd>Enter</kbd>
          </dd>
        </div>
        <div>
          <dt>Choose search result</dt>
          <dd>
            <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd>
          </dd>
        </div>
        <div>
          <dt>Next field</dt>
          <dd>
            <kbd>Tab</kbd>
          </dd>
        </div>
        <div>
          <dt>Next field from Packs or Qty</dt>
          <dd>
            <kbd>Enter</kbd>
          </dd>
        </div>
        <div>
          <dt>Next item from Rate</dt>
          <dd>
            <kbd>Enter</kbd>
          </dd>
        </div>
        <div>
          <dt>Party Item rate history from Rate</dt>
          <dd>
            <kbd>Alt+↓</kbd>
          </dd>
        </div>
        <div>
          <dt>{editing ? 'Save Changes' : 'Save invoice'}</dt>
          <dd>
            <kbd>Ctrl+S</kbd> <kbd>F8</kbd>
          </dd>
        </div>
        <div>
          <dt>Save &amp; Print</dt>
          <dd>
            <kbd>Ctrl+Shift+S</kbd> {!editing && <kbd>F9</kbd>}
          </dd>
        </div>
        <div>
          <dt>Print invoice (asks to save pending changes)</dt>
          <dd>
            <kbd>Ctrl+P</kbd>
          </dd>
        </div>
        <div>
          <dt>Close list or dialog</dt>
          <dd>
            <kbd>Esc</kbd>
          </dd>
        </div>
        <div>
          <dt>Cancel / Back (asks before discarding changes)</dt>
          <dd>
            <kbd>Esc</kbd> when nothing is open
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
