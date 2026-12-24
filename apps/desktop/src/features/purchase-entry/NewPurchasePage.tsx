import {
  forwardRef,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type {
  BillingApi,
  Item,
  Party,
  PurchaseBill,
  PurchaseInput,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { useToast } from '../../components/SaveMessages';
import { ErrorBanner, Modal } from '../../components/ui';
import { errorMessage, money } from '../../lib/money';
import { PurchaseSavedSummary } from './PurchaseChrome';
import { PurchaseEditor, type PurchaseEditorHandle } from './PurchaseEditor';

interface Props {
  api: BillingApi;
  parties: Party[];
  items: Item[];
  workspaceControls?: ReactNode;
  onParty: (party: Party) => void;
  onItem: (item: Item) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  /** Cancel / Back; the app asks first when there is unsaved work. */
  onBack: () => void;
  /** F2 on the saved bill, where no form uses it. */
  onNewSale: () => void;
  /** Quick Pay (#101) from the saved bill. */
  onQuickPay?: (bill: PurchaseBill) => void;
}

type Phase =
  | { kind: 'checking' }
  | { kind: 'ask'; draft: PurchaseInput }
  | { kind: 'editing'; draft: PurchaseInput | null }
  | { kind: 'saved'; bill: PurchaseBill };

/**
 * New Purchase page (#98): offers the saved purchase draft (Resume or
 * Discard, separate from the New Sale draft), then the entry form. F8 shows
 * the saved bill; F9 opens a fresh form at once.
 */
export const NewPurchasePage = forwardRef<PurchaseEditorHandle, Props>(
  function NewPurchasePage(
    {
      api,
      parties,
      items,
      workspaceControls,
      onParty,
      onItem,
      onDirty,
      onBusy,
      onBack,
      onNewSale,
      onQuickPay,
    },
    ref,
  ) {
    const [phase, setPhase] = useState<Phase>({ kind: 'checking' });
    const [version, setVersion] = useState(0);
    const [banner, setBanner] = useState<string | null>(null);
    const [discarding, setDiscarding] = useState(false);
    const toast = useToast();
    // For the Save bar of the next form, until something is typed there.
    const [lastSaved, setLastSaved] = useState<string | null>(null);
    const changed = useCallback(
      (dirty: boolean) => {
        onDirty(dirty);
        if (dirty) setLastSaved(null);
      },
      [onDirty],
    );
    useEffect(() => {
      let current = true;
      void Promise.resolve()
        .then(() => api.purchaseDraft())
        .then((draft) => {
          if (!current) return;
          setPhase(
            draft ? { kind: 'ask', draft } : { kind: 'editing', draft: null },
          );
        })
        .catch((cause) => {
          if (!current) return;
          setBanner(
            `Cannot open the kept purchase draft: ${errorMessage(cause)}`,
          );
          setPhase({ kind: 'editing', draft: null });
        });
      return () => {
        current = false;
      };
    }, [api]);
    const saved = useCallback(
      (bill: PurchaseBill, andNew: boolean) => {
        // The editor closes now, so release the app's guards here.
        onBusy(false);
        onDirty(false);
        setBanner(null);
        setVersion((value) => value + 1);
        toast.saved(
          `Purchase ${bill.purchaseNumber} saved · ${money(bill.totalPaise)} · ${bill.supplierName}`,
        );
        setLastSaved(`${bill.purchaseNumber} · ${money(bill.totalPaise)}`);
        setPhase(
          andNew ? { kind: 'editing', draft: null } : { kind: 'saved', bill },
        );
      },
      [onBusy, onDirty, toast],
    );
    useEffect(() => {
      if (phase.kind !== 'saved') return;
      function keyboard(event: KeyboardEvent) {
        if (
          (event.key !== 'Escape' && event.key !== 'F2') ||
          event.defaultPrevented ||
          event.repeat ||
          document.querySelector('[role=dialog]')
        )
          return;
        event.preventDefault();
        if (event.key === 'F2') onNewSale();
        else onBack();
      }
      window.addEventListener('keydown', keyboard);
      return () => window.removeEventListener('keydown', keyboard);
    }, [phase.kind, onBack, onNewSale]);

    return (
      <>
        <ErrorBanner message={phase.kind === 'ask' ? null : banner} />
        {phase.kind === 'checking' && (
          <p className="muted" role="status">
            Opening New Purchase…
          </p>
        )}
        {phase.kind === 'editing' && (
          <PurchaseEditor
            key={version}
            ref={ref}
            api={api}
            parties={parties}
            items={items}
            initialDraft={phase.draft}
            lastSaved={lastSaved}
            workspaceControls={workspaceControls}
            onParty={onParty}
            onItem={onItem}
            onDirty={changed}
            onBusy={onBusy}
            onSaved={saved}
            onCancel={onBack}
          />
        )}
        {phase.kind === 'saved' && (
          <PurchaseSavedSummary
            bill={phase.bill}
            workspaceControls={workspaceControls}
            onBack={onBack}
            onQuickPay={onQuickPay ? () => onQuickPay(phase.bill) : undefined}
            onNew={() => {
              setVersion((value) => value + 1);
              setPhase({ kind: 'editing', draft: null });
            }}
          />
        )}
        <Modal
          open={phase.kind === 'ask'}
          onOpenChange={(open) => {
            // Esc or ×: the draft stays, and this page asks again next time.
            if (!open && !discarding) onBack();
          }}
          title="Resume your purchase draft?"
          description="A purchase that is not finished is kept on this PC. It has no purchase number yet."
        >
          <ErrorBanner message={phase.kind === 'ask' ? banner : null} />
          <div className="dialog-actions">
            <Button
              busyText={discarding ? 'Discarding…' : undefined}
              onClick={async () => {
                setDiscarding(true);
                try {
                  await api.clearPurchaseDraft();
                  setBanner(null);
                  setPhase({ kind: 'editing', draft: null });
                } catch (cause) {
                  setBanner(errorMessage(cause));
                } finally {
                  setDiscarding(false);
                }
              }}
            >
              Discard saved draft
            </Button>
            <Button
              kind="main"
              disabled={discarding}
              onClick={() => {
                if (phase.kind === 'ask')
                  setPhase({ kind: 'editing', draft: phase.draft });
              }}
            >
              Resume draft
            </Button>
          </div>
        </Modal>
      </>
    );
  },
);
