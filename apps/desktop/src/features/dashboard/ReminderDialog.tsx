import { useRef, useState } from 'react';
import { Button, TextArea } from '../../components/FormControls';
import { useToast } from '../../components/SaveMessages';
import { Field, Modal } from '../../components/ui';
import {
  languages,
  reminderText,
  type DueParty,
  type Language,
} from './reminder';

/** A ready message to copy. Nothing is sent and nothing is saved. */
export function ReminderDialog({
  shop,
  party,
  onClose,
  onCopied,
}: {
  shop: string;
  party: DueParty;
  onClose: () => void;
  onCopied: () => void;
}) {
  const toast = useToast();
  const [language, setLanguage] = useState<Language>('English');
  const [message, setMessage] = useState(() =>
    reminderText(shop, party, 'English'),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  function choose(next: Language) {
    if (next === language) return;
    setLanguage(next);
    setMessage(reminderText(shop, party, next));
    setProblem(null);
  }
  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(party.phone);
      setProblem(null);
      toast.saved('Phone number copied.');
    } catch {
      setProblem(
        'Could not copy the phone number. Select it and press Ctrl+C.',
      );
    }
  }
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      toast.saved(`Message for ${party.name} copied. Paste it in WhatsApp.`);
      onCopied();
    } catch {
      box.current?.querySelector('textarea')?.select();
      setProblem('Could not copy. The message is selected: press Ctrl+C.');
    }
  }
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Payment reminder"
      description={`For ${party.name}. Copy it and paste it in WhatsApp or SMS. The app does not send anything.`}
    >
      <div className="home-reminder" ref={box}>
        <div className="home-kind" role="group" aria-label="Language">
          {languages.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={language === value}
              onClick={() => choose(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <Field label="Message" hint="You can change the words." error={problem}>
          <TextArea
            rows={12}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </Field>
        <p className="home-phone">
          {party.phone ? (
            <>
              Phone: <strong>{party.phone}</strong>
              <Button onClick={() => void copyPhone()}>Copy phone</Button>
            </>
          ) : (
            'No phone number is saved for this party.'
          )}
        </p>
        <div className="home-actions">
          <Button
            kind="main"
            autoFocus
            disabled={!message.trim()}
            onClick={() => void copyMessage()}
          >
            Copy message
          </Button>
          <Button shortcut="Esc" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
