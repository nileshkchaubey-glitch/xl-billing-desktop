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
  /** Quick Pay (#101) from the saved bill. */
  onQuickPay?: (bill: PurchaseBill) => void;
}

type Phase =
  | { kind: 'checking' }
  | { kind: 'ask'; draft: PurchaseInput }
  | { kind: 'editing'; draft: PurchaseInput | null; notice: string | null }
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
      onQuickPay,
    },
    ref,
  ) {
    const [phase, setPhase] = useState<Phase>({ kind: 'checking' });
    const [version, setVersion] = useState(0);
    const [banner, setBanner] = useState<string | null>(null);
    const [discarding, setDiscarding] = useState(false);
    useEffect(() => {
      let current = true;
      void Promise.resolve()
        .then(() => api.purchaseDraft())
        .then((draft) => {
          if (!current) return;
          setPhase(
            draft
              ? { kind: 'ask', draft }
              : { kind: 'editing', draft: null, notice: null },
          );
        })
        .catch((cause) => {
          if (!current) return;
          setBanner(`Purchase draft could not be read: ${errorMessage(cause)}`);
          setPhase({ kind: 'editing', draft: null, notice: null });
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
        setPhase(
          andNew
            ? {
                kind: 'editing',
                draft: null,
                notice: `Saved ${bill.purchaseNumber} · ${bill.supplierName} · Total ${money(bill.totalPaise)}`,
              }
            : { kind: 'saved', bill },
        );
      },
      [onBusy, onDirty],
    );
    useEffect(() => {
      if (phase.kind !== 'saved') return;
      function escape(event: KeyboardEvent) {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          document.querySelector('[role=dialog]')
        )
          return;
        event.preventDefault();
        onBack();
      }
      window.addEventListener('keydown', escape);
      return () => window.removeEventListener('keydown', escape);
    }, [phase.kind, onBack]);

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
            notice={phase.notice}
            workspaceControls={workspaceControls}
            onParty={onParty}
            onItem={onItem}
            onDirty={onDirty}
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
              setPhase({ kind: 'editing', draft: null, notice: null });
            }}
          />
        )}
        <Modal
          open={phase.kind === 'ask'}
          onOpenChange={() => undefined}
          title="Resume your purchase draft?"
          description="An unfinished purchase is saved on this device. No purchase number has been taken."
        >
          <ErrorBanner message={phase.kind === 'ask' ? banner : null} />
          <div className="dialog-actions">
            <button
              type="button"
              className="button"
              disabled={discarding}
              onClick={async () => {
                setDiscarding(true);
                try {
                  await api.clearPurchaseDraft();
                  setBanner(null);
                  setPhase({ kind: 'editing', draft: null, notice: null });
                } catch (cause) {
                  setBanner(errorMessage(cause));
                } finally {
                  setDiscarding(false);
                }
              }}
            >
              {discarding ? 'Discarding…' : 'Discard saved draft'}
            </button>
            <button
              type="button"
              className="button primary purchase-save"
              disabled={discarding}
              onClick={() => {
                if (phase.kind === 'ask')
                  setPhase({
                    kind: 'editing',
                    draft: phase.draft,
                    notice: null,
                  });
              }}
            >
              Resume draft
            </button>
          </div>
        </Modal>
      </>
    );
  },
);
