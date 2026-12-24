import { useMemo, useRef, type RefObject } from 'react';
import type { Party } from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { onEnter } from '../../components/entryKeys';
import { Input } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { futureDateWarning } from '../../lib/futureDate';
import { money } from '../../lib/money';
import { isSupplier, type PurchaseForm } from './purchaseModel';
import type { PurchaseProblems } from './purchaseProblems';

interface Props {
  form: PurchaseForm;
  parties: Party[];
  saving: boolean;
  problems: PurchaseProblems;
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
  problems,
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
  const dueInput = useRef<HTMLInputElement>(null);
  const supplier = parties.find((party) => party.id === form.supplierId);
  return (
    <div className="invoice-meta card purchase-meta">
      <div className="party-field">
        {fixedSupplierName === undefined && (
          <button
            type="button"
            className="text-button"
            onClick={() => onAddSupplier('')}
            disabled={saving}
          >
            + Add Supplier
          </button>
        )}
        <Field label="Supplier" required error={problems.supplier}>
          {fixedSupplierName !== undefined ? (
            <Input
              ref={supplierInput}
              aria-label="Supplier"
              readOnly
              value={fixedSupplierName}
            />
          ) : (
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
          )}
        </Field>
      </div>
      <Field
        label="Supplier bill no. (optional)"
        error={problems.supplierBillNo}
      >
        <Input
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
      <Field
        label="Bill date"
        required
        warning={futureDateWarning(form.billDate)}
        error={problems.billDate}
      >
        <Input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={form.billDate}
          onChange={(event) => onChange({ billDate: event.target.value })}
          onKeyDown={onEnter(() => dueInput.current)}
          disabled={saving}
        />
      </Field>
      <Field label="Due date (optional)" error={problems.dueDate}>
        <Input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={form.dueDate}
          ref={dueInput}
          onChange={(event) => onChange({ dueDate: event.target.value })}
          onKeyDown={onEnter(() => {
            onBillNoEnter();
            return null;
          })}
          disabled={saving}
        />
      </Field>
      <div className="party-info">
        <div className="party-outstanding">
          {fixedSupplierName !== undefined ? (
            'Supplier cannot change'
          ) : supplier ? (
            <>
              {toPay !== null && (
                <span
                  className={`party-due-chip purchase-supplier-to-pay ${BigInt(toPay) > 0n ? 'party-due-chip--pending' : 'party-due-chip--clear'}`}
                >
                  To pay <strong>{money(toPay)}</strong>
                </span>
              )}
              {supplier.city && (
                <span className="party-city">{supplier.city}</span>
              )}
            </>
          ) : (
            'Choose a Supplier to start'
          )}
        </div>
      </div>
    </div>
  );
}
