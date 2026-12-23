import {
  useMemo,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Party } from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { Input } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { futureDateWarning } from '../../lib/futureDate';
import { money } from '../../lib/money';
import { isSaleParty } from '../../lib/partyType';
import type { InvoiceProblems } from './invoiceProblems';

interface Props {
  fixedPartyName?: string;
  parties: Party[];
  partyId: string;
  invoiceDate: string;
  dueDate: string;
  saving: boolean;
  problems?: InvoiceProblems;
  partyInput: RefObject<HTMLInputElement | null>;
  onPartyChange: (id: string) => void;
  onPartyChosen: () => void;
  onAddParty: (initialName: string) => void;
  onInvoiceDateChange: (value: string) => void;
  onDueDateChange: (value: string) => void;
  /** Enter in Due date goes on to the first Item. */
  onDatesDone?: () => void;
  /** Old bills of the Party, at the end of the same line. */
  children?: ReactNode;
}

export function InvoiceMetadata({
  fixedPartyName,
  parties,
  partyId,
  invoiceDate,
  dueDate,
  saving,
  problems = {},
  partyInput,
  onPartyChange,
  onPartyChosen,
  onAddParty,
  onInvoiceDateChange,
  onDueDateChange,
  onDatesDone,
  children,
}: Props) {
  const onEnter = (next: () => void) => (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    next();
  };
  const dueInput = useRef<HTMLInputElement>(null);
  // Display filter only (#90): Supplier only Parties are not offered for a
  // sale. The chosen Party always stays, so an old draft still shows it.
  const partyOptions = useMemo(
    () =>
      parties
        .filter(
          (candidate) => isSaleParty(candidate) || candidate.id === partyId,
        )
        .map((candidate) => ({
          ...candidate,
          searchText: `${candidate.name} ${candidate.city}`,
          detail: [
            candidate.city ? `City: ${candidate.city}` : 'City not provided',
            `Current outstanding: ${money(candidate.outstandingPaise)}`,
            candidate.address.trim()
              ? `Address: ${candidate.address.replace(/\s+/g, ' ').trim().slice(0, 70)}`
              : null,
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    [parties, partyId],
  );
  const party = parties.find((candidate) => candidate.id === partyId);
  return (
    <div className="invoice-meta card">
      <div className="party-field">
        {fixedPartyName === undefined && (
          <button
            type="button"
            className="text-button"
            onClick={() => onAddParty('')}
            disabled={saving}
          >
            + Add Party
          </button>
        )}
        <Field label="Party" required error={problems.party}>
          {fixedPartyName !== undefined ? (
            <Input
              aria-label="Party"
              readOnly
              value={fixedPartyName}
              ref={partyInput}
            />
          ) : (
            <Autocomplete
              label="Party"
              value={partyId}
              options={partyOptions}
              onChange={onPartyChange}
              onChosen={onPartyChosen}
              onAdd={onAddParty}
              inputRef={(element) => {
                partyInput.current = element;
              }}
              placeholder="Search Party name or City · F2"
              disabled={saving}
            />
          )}
        </Field>
      </div>
      <Field
        label="Bill date"
        required
        warning={futureDateWarning(invoiceDate)}
        error={problems.invoiceDate}
      >
        <Input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={invoiceDate}
          onChange={(event) => onInvoiceDateChange(event.target.value)}
          onKeyDown={onEnter(() => dueInput.current?.focus())}
          disabled={saving}
        />
      </Field>
      <Field label="Due date (optional)" error={problems.dueDate}>
        <Input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={dueDate}
          ref={dueInput}
          onChange={(event) => onDueDateChange(event.target.value)}
          onKeyDown={onEnter(() => onDatesDone?.())}
          disabled={saving}
        />
      </Field>
      <div className="party-info">
        <div className="party-outstanding">
          {party ? (
            <>
              <span
                className={`party-due-chip ${BigInt(party.outstandingPaise) === 0n ? 'party-due-chip--clear' : 'party-due-chip--pending'}`}
              >
                Party due <strong>{money(party.outstandingPaise)}</strong>
              </span>
              {party.city && <span className="party-city">{party.city}</span>}
            </>
          ) : (
            'Choose a Party to start'
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
