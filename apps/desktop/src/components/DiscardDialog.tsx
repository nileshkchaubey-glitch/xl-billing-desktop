import { Button } from './FormControls';
import { Modal } from './ui';

/**
 * Asked when Back, Esc or a page link would lose typed work. Enter and Esc both
 * keep editing. It mounts only while open, so focus goes back to the field or
 * button that was in use.
 */
export function DiscardDialog({
  open,
  message = 'What you typed is not saved.',
  busy = false,
  onKeepEditing,
  onDiscard,
}: {
  open: boolean;
  message?: string;
  /** While the draft is being removed. */
  busy?: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}) {
  if (!open) return null;
  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next && !busy) onKeepEditing();
      }}
      title="Discard changes?"
      description={message}
    >
      <div className="dialog-actions">
        <Button autoFocus disabled={busy} onClick={onKeepEditing}>
          Keep editing
        </Button>
        <Button
          kind="danger"
          busyText={busy ? 'Discarding…' : undefined}
          onClick={onDiscard}
        >
          Discard
        </Button>
      </div>
    </Modal>
  );
}
