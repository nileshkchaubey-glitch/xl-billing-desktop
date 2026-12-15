import { useMemo, type RefObject } from 'react';
import type { Party } from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { Field } from '../../components/ui';
import { money } from '../../lib/money';
import { isSaleParty } from '../masters/partyType';

interface Props {
  fixedPartyName?: string;
  parties: Party[];
  partyId: string;
  invoiceDate: string;
  dueDate: string;
  saving: boolean;
  partyInput: RefObject<HTMLInputElement | null>;
  onPartyChange: (id: string) => void;
  onPartyChosen: () => void;
  onAddParty: (initialName: string) => void;
  onInvoiceDateChange: (value: string) => void;
  onDueDateChange: (value: string) => void;
}

export function InvoiceMetadata({
  fixedPartyName,
  parties,
  partyId,
  invoiceDate,
  dueDate,
  saving,
  partyInput,
  onPartyChange,
  onPartyChosen,
  onAddParty,
  onInvoiceDateChange,
  onDueDateChange,
}: Props) {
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
        <div className="field-label">
          Party <span className="required">*</span>
          {fixedPartyName === undefined && (
            <button
              className="text-button"
              onClick={() => onAddParty('')}
              disabled={saving}
            >
              + Add Party
            </button>
          )}
        </div>
        {fixedPartyName !== undefined ? (
          <input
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
        <div className="party-outstanding">
          {party ? (
            <>
              <span
                className={`party-due-chip ${BigInt(party.outstandingPaise) === 0n ? 'party-due-chip--clear' : 'party-due-chip--pending'}`}
              >
                Previous outstanding{' '}
                <strong>{money(party.outstandingPaise)}</strong>
              </span>
              {party.city && <span className="party-city">{party.city}</span>}
            </>
          ) : (
            'Select a Party to begin'
          )}
        </div>
      </div>
      <Field label="Bill date">
        <input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={invoiceDate}
          onChange={(event) => onInvoiceDateChange(event.target.value)}
          disabled={saving}
          required
        />
      </Field>
      <Field label="Due date (optional)">
        <input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={dueDate}
          onChange={(event) => onDueDateChange(event.target.value)}
          disabled={saving}
        />
      </Field>
    </div>
  );
}
