import { useMemo, type RefObject } from 'react';
import type { Party } from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { Field } from '../../components/ui';
import { money } from '../../lib/money';
import { isSupplier, type PurchaseForm } from './purchaseModel';

interface Props {
  form: PurchaseForm;
  parties: Party[];
  saving: boolean;
  /** Edit Purchase: the supplier is fixed and shown as text. */
  fixedSupplierName?: string;
  /** The chosen supplier's To pay from Rust (#101); null while unknown. */
  toPay?: string | null;
  supplierInput: RefObject<HTMLInputElement | null>;
  billNoInput: RefObject<HTMLInputElement | null>;
  onChange: (change: Partial<PurchaseForm>) => void;
  onSupplierChosen: () => void;
  onBillNoEnter: () => void;
  onAddSupplier: (initialName: string) => void;
}

export function PurchaseHeader({
  form,
  parties,
  saving,
  fixedSupplierName,
  toPay = null,
  supplierInput,
  billNoInput,
  onChange,
  onSupplierChosen,
  onBillNoEnter,
  onAddSupplier,
}: Props) {
  // Only Supplier and Both parties; the chosen one always stays (old draft).
  const supplierOptions = useMemo(
    () =>
      parties
        .filter(
          (candidate) =>
            isSupplier(candidate) || candidate.id === form.supplierId,
        )
        .map((candidate) => ({
          id: candidate.id,
          name: candidate.name,
          searchText: `${candidate.name} ${candidate.city}`,
          detail: [
            candidate.city ? `City: ${candidate.city}` : 'City not provided',
            candidate.partyType === 'BOTH' ? 'Customer and Supplier' : null,
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    [parties, form.supplierId],
  );
  const supplier = parties.find((party) => party.id === form.supplierId);
  return (
    <div className="invoice-meta card purchase-meta">
      {fixedSupplierName !== undefined ? (
        <div className="party-field">
          <div className="field-label">Supplier</div>
          <p className="purchase-fixed-supplier" aria-label="Supplier">
            {fixedSupplierName}
          </p>
          <div className="party-outstanding">Supplier cannot change</div>
        </div>
      ) : (
        <div className="party-field">
          <div className="field-label">
            Supplier <span className="required">*</span>
            <button
              type="button"
              className="text-button"
              onClick={() => onAddSupplier('')}
              disabled={saving}
            >
              + Add Supplier
            </button>
          </div>
          <Autocomplete
            label="Supplier"
            recordType="Supplier"
            value={form.supplierId}
            options={supplierOptions}
            onChange={(supplierId) => onChange({ supplierId })}
            onChosen={onSupplierChosen}
            onAdd={onAddSupplier}
            inputRef={(element) => {
              supplierInput.current = element;
            }}
            placeholder="Search Supplier name or City · F2"
            disabled={saving}
          />
          <div className="party-outstanding">
            {supplier ? (
              <>
                {supplier.city || 'City not provided'}
                {toPay !== null && (
                  <span className="purchase-supplier-to-pay">
                    {' '}
                    · To pay <strong>{money(toPay)}</strong>
                  </span>
                )}
              </>
            ) : (
              'Select a Supplier to begin'
            )}
          </div>
        </div>
      )}
      <Field label="Supplier bill no. (optional)">
        <input
          ref={billNoInput}
          maxLength={60}
          value={form.supplierBillNo}
          onChange={(event) => onChange({ supplierBillNo: event.target.value })}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.shiftKey
            ) {
              event.preventDefault();
              onBillNoEnter();
            }
          }}
          disabled={saving}
        />
      </Field>
      <Field label="Bill date">
        <input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={form.billDate}
          onChange={(event) => onChange({ billDate: event.target.value })}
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
          value={form.dueDate}
          onChange={(event) => onChange({ dueDate: event.target.value })}
          disabled={saving}
        />
      </Field>
      <Field label="Notes (optional)">
        <input
          maxLength={2000}
          value={form.notes}
          onChange={(event) => onChange({ notes: event.target.value })}
          disabled={saving}
        />
      </Field>
    </div>
  );
}
