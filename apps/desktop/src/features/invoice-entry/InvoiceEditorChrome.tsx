import { Modal } from '../../components/ui';

export function InvoiceHeading({
  onHelp,
  draftStatus,
  saving,
}: {
  onHelp: () => void;
  draftStatus: string;
  saving: boolean;
}) {
  return (
    <header className="page-heading new-sale-heading">
      <div className="new-sale-title">
        <h1>New Sale</h1>
        <span
          className={`draft-chip ${draftStatus.startsWith('Draft not') ? 'draft-chip--error' : ''}`}
          role="status"
        >
          {saving ? 'Saving invoice…' : draftStatus}
        </span>
      </div>
      <div className="new-sale-heading-actions">
        <span className="muted">The invoice number is given when you save</span>
        <button className="button subtle" onClick={onHelp}>
          Keyboard help <kbd>?</kbd>
        </button>
      </div>
    </header>
  );
}

interface ActionsProps {
  draftStatus: string;
  dirty: boolean;
  saving: boolean;
  onCancel: () => void;
  onSave: (print: boolean) => Promise<void>;
}

export function InvoiceActions({
  draftStatus,
  dirty,
  saving,
  onCancel,
  onSave,
}: ActionsProps) {
  return (
    <footer className="invoice-actions">
      <div className="draft-status">
        <span
          className={`status-dot ${draftStatus.startsWith('Draft not') ? 'danger' : ''}`}
        />
        <span>
          {dirty ? 'Your entries are kept until saved' : 'Ready for entry'}
        </span>
        {dirty && <span className="unsaved-label">Unsaved invoice</span>}
      </div>
      <div className="action-buttons">
        <button className="button" onClick={onCancel} disabled={saving}>
          Cancel / Back
        </button>
        <button
          className="button invoice-save-print"
          onClick={() => {
            void onSave(true);
          }}
          disabled={saving}
        >
          Save & Print <kbd>F9</kbd>
        </button>
        <button
          className="button primary invoice-save-primary"
          onClick={() => {
            void onSave(false);
          }}
          disabled={saving}
        >
          {saving ? 'Saving…' : 'Save invoice'} <kbd>F8</kbd>
        </button>
      </div>
    </footer>
  );
}

export function InvoiceKeyboardHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Keyboard help"
      description="Keyboard shortcuts for fast invoice entry."
    >
      <dl className="shortcut-list">
        <div>
          <dt>Create Party or Item from its search field</dt>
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
          <dt>Save invoice</dt>
          <dd>
            <kbd>F8</kbd>
          </dd>
        </div>
        <div>
          <dt>Save & Print</dt>
          <dd>
            <kbd>F9</kbd>
          </dd>
        </div>
        <div>
          <dt>Close dialog</dt>
          <dd>
            <kbd>Esc</kbd>
          </dd>
        </div>
      </dl>
      <p className="muted">
        Use Enter for fast row entry; Tab and Shift+Tab retain the usual field
        order.
      </p>
    </Modal>
  );
}
