import type { RefObject } from 'react';
import type { Party } from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { Field } from '../../components/ui';
import { money } from '../../lib/money';

interface Props {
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
  const party = parties.find((candidate) => candidate.id === partyId);
  return (
    <div className="invoice-meta card">
      <div className="party-field">
        <div className="field-label">
          Party <span className="required">*</span>
          <button
            className="text-button"
            onClick={() => onAddParty('')}
            disabled={saving}
          >
            + Add Party
          </button>
        </div>
        <Autocomplete
          label="Party"
          value={partyId}
          options={parties.map((candidate) => ({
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
          }))}
          onChange={onPartyChange}
          onChosen={onPartyChosen}
          onAdd={onAddParty}
          inputRef={(element) => {
            partyInput.current = element;
          }}
          placeholder="Search Party name or City · F2"
          disabled={saving}
        />
        <div className="party-outstanding">
          {party ? (
            <>
              Previous outstanding{' '}
              <strong>{money(party.outstandingPaise)}</strong>
            </>
          ) : (
            'Select a Party to begin'
          )}
        </div>
      </div>
      <div className="number-field">
        <span className="field-label">Invoice number</span>
        <strong>Assigned on save</strong>
        <small className="muted">Unique financial-year series</small>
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
