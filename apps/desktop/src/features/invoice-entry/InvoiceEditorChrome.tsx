import { Modal } from '../../components/ui';
import { Icon } from '../../components/Icon';

export function InvoiceHeading({
  editing = false,
  onHelp,
  draftStatus,
  saving,
  onSettings,
  numberPreview,
}: {
  editing?: boolean;
  onHelp: () => void;
  draftStatus: string;
  saving: boolean;
  onSettings?: () => void;
  numberPreview: string;
}) {
  return (
    <header className="page-heading new-sale-heading">
      <div className="new-sale-title">
        <h1>{editing ? 'Edit Invoice' : 'New Sale'}</h1>
        <span
          className={`draft-chip ${draftStatus.startsWith('Draft not') ? 'draft-chip--error' : ''}`}
          role="status"
        >
          {saving ? 'Saving invoice…' : draftStatus}
        </span>
      </div>
      <div className="new-sale-heading-actions">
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
        <button className="button subtle" onClick={onHelp}>
          Keyboard help <kbd>?</kbd>
        </button>
      </div>
    </header>
  );
}

interface ActionsProps {
  editing?: boolean;
  draftStatus: string;
  dirty: boolean;
  saving: boolean;
  onCancel: () => void;
  onSave: (print: boolean) => Promise<void>;
}

export function InvoiceActions({
  editing = false,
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
          {dirty ? (editing ? 'Changes pending' : 'Draft pending') : 'Ready'}
        </span>
        {dirty && (
          <span className="unsaved-label">
            {editing ? 'Unsaved changes' : 'Unsaved invoice'}
          </span>
        )}
      </div>
      <div className="action-buttons">
        <button className="button" onClick={onCancel} disabled={saving}>
          Cancel / Back
        </button>
        {!editing && (
          <button
            className="button invoice-save-print"
            onClick={() => {
              void onSave(true);
            }}
            disabled={saving}
          >
            Save & Print <kbd>F9</kbd>
          </button>
        )}
        <button
          className="button primary invoice-save-primary"
          onClick={() => {
            void onSave(false);
          }}
          disabled={saving}
        >
          {saving ? 'Saving…' : editing ? 'Save Changes' : 'Save invoice'}{' '}
          <kbd>F8</kbd>
        </button>
      </div>
    </footer>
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
            <kbd>F8</kbd>
          </dd>
        </div>
        {!editing && (
          <div>
            <dt>Save & Print</dt>
            <dd>
              <kbd>F9</kbd>
            </dd>
          </div>
        )}
        <div>
          <dt>Close dialog</dt>
          <dd>
            <kbd>Esc</kbd>
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
