import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type {
  BillingApi,
  Item,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { errorMessage, parseRupees, todayInIndia } from '../../lib/money';

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(160, 'Name must have at most 160 characters');
const citySchema = z
  .string()
  .trim()
  .refine((value) => Array.from(value).length <= 160, {
    message: 'City must have at most 160 characters',
  });
interface PartyDialogProps {
  open: boolean;
  initialName?: string;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  api: BillingApi;
  existing: Party[];
  onCreated: (party: Party) => void;
}
export function PartyDialog(props: PartyDialogProps) {
  return props.open ? <PartyCreateForm {...props} /> : null;
}
function PartyCreateForm({
  open,
  initialName = '',
  onClose,
  onCloseAutoFocus,
  api,
  existing,
  onCreated,
}: PartyDialogProps) {
  const [name, setName] = useState(() => initialName.trim());
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [opening, setOpening] = useState('0.00');
  const [openingDate, setOpeningDate] = useState(todayInIndia);
  const requestKey = useRef(crypto.randomUUID());
  const submitLock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const duplicate = existing.some(
    (party) =>
      party.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  );
  return (
    <Modal
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      title="Add Party"
      description="Create a customer without leaving your invoice."
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (submitLock.current) return;
          setError(null);
          try {
            const cleanName = nameSchema.parse(name);
            const cleanCity = citySchema.parse(city);
            if (duplicate)
              throw new Error(
                'A Party with this name already exists. Choose the existing Party.',
              );
            const openingPaise = parseRupees(opening);
            submitLock.current = true;
            setBusy(true);
            const party = await api.createParty({
              name: cleanName,
              phone: phone.trim(),
              address: address.trim(),
              city: cleanCity,
              creation: {
                idempotencyKey: requestKey.current,
                openingBalancePaise: openingPaise,
                openingDate,
              },
            });
            if (!mounted.current) return;
            onCreated(party);
            onClose();
          } catch (cause) {
            if (mounted.current) setError(errorMessage(cause));
          } finally {
            submitLock.current = false;
            if (mounted.current) setBusy(false);
          }
        }}
      >
        <div className="form-stack">
          <ErrorBanner message={error} />
          <Field label="Party name">
            <input
              autoFocus
              required
              value={name}
              maxLength={160}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="City (optional)" hint="Up to 160 characters.">
            <input
              aria-label="City (optional)"
              value={city}
              onChange={(event) => setCity(event.target.value)}
            />
          </Field>
          <Field label="Phone (optional)">
            <input
              type="tel"
              value={phone}
              maxLength={60}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
          <Field label="Address (optional)">
            <textarea
              value={address}
              maxLength={2000}
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>
          <Field
            label="Opening Balance (INR)"
            hint="Amount this customer already owes you. Exclude debt already recorded in invoices. Later changes require an audited correction."
          >
            <input
              aria-label="Opening Balance (INR)"
              inputMode="decimal"
              value={opening}
              onChange={(event) => setOpening(event.target.value)}
              disabled={busy}
            />
          </Field>
          <Field label="Opening date">
            <input
              type="date"
              required
              value={openingDate}
              max={todayInIndia()}
              onChange={(event) => setOpeningDate(event.target.value)}
              disabled={busy}
            />
          </Field>
          {duplicate && (
            <p className="warning-text">
              A Party with this name already exists.
            </p>
          )}
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Creating…' : 'Create Party'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function PartyCityDialog({
  party,
  onClose,
  api,
  onUpdated,
}: {
  party: Party;
  onClose: () => void;
  api: BillingApi;
  onUpdated: (party: Party) => void;
}) {
  const [city, setCity] = useState(party.city);
  const returnFocus = useRef(document.activeElement);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title="Edit Party City"
      description="Update this Party's City. Saved invoice details stay as issued."
      onCloseAutoFocus={(event) => {
        if (
          returnFocus.current instanceof HTMLElement &&
          returnFocus.current.isConnected
        ) {
          event.preventDefault();
          returnFocus.current.focus();
        }
      }}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setError(null);
          try {
            const cleanCity = citySchema.parse(city);
            setBusy(true);
            const updated = await api.updatePartyCity({
              partyId: party.id,
              city: cleanCity,
            });
            onUpdated(updated);
            onClose();
          } catch (cause) {
            setError(errorMessage(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-stack">
          <ErrorBanner message={error} />
          <p>
            <strong>{party.name}</strong>
          </p>
          <Field
            label="City (optional)"
            hint="Up to 160 characters. Leave blank if unknown."
          >
            <input
              autoFocus
              aria-label="City (optional)"
              value={city}
              disabled={busy}
              onChange={(event) => setCity(event.target.value)}
            />
          </Field>
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save City'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
interface ItemDialogProps {
  open: boolean;
  initialName?: string;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  api: BillingApi;
  existing: Item[];
  onCreated: (item: Item) => void;
}
export function ItemDialog(props: ItemDialogProps) {
  return props.open ? <ItemCreateForm {...props} /> : null;
}
function ItemCreateForm({
  open,
  initialName = '',
  onClose,
  onCloseAutoFocus,
  api,
  existing,
  onCreated,
}: ItemDialogProps) {
  const [name, setName] = useState(() => initialName.trim());
  const [unit, setUnit] = useState('pcs');
  const [rate, setRate] = useState('0.00');
  const [precision, setPrecision] = useState('0');
  const [brand, setBrand] = useState('');
  const [packing, setPacking] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const duplicate = existing.some(
    (item) =>
      item.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  );
  return (
    <Modal
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      title="Add Item"
      description="The sale rate is per final unit. No inventory is deducted."
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setError(null);
          try {
            const cleanName = nameSchema.parse(name);
            if (duplicate)
              throw new Error(
                'An Item with this name already exists. Choose the existing Item.',
              );
            const saleRatePaise = parseRupees(rate);
            const qtyPrecision = z.coerce
              .number()
              .int()
              .min(0)
              .max(3)
              .parse(precision);
            const cleanUnit = z
              .string()
              .trim()
              .min(1, 'Unit is required')
              .max(30)
              .parse(unit);
            setBusy(true);
            const item = await api.createItem({
              name: cleanName,
              unit: cleanUnit,
              saleRatePaise,
              qtyPrecision,
              brand: brand.trim(),
              packing: packing.trim(),
            });
            if (!mounted.current) return;
            onCreated(item);
            onClose();
          } catch (cause) {
            if (mounted.current) setError(errorMessage(cause));
          } finally {
            if (mounted.current) setBusy(false);
          }
        }}
      >
        <div className="form-stack">
          <ErrorBanner message={error} />
          <Field label="Item name">
            <input
              autoFocus
              required
              value={name}
              maxLength={160}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <div className="form-grid">
            <Field label="Unit">
              <input
                required
                value={unit}
                maxLength={30}
                onChange={(event) => setUnit(event.target.value)}
              />
            </Field>
            <Field label="Sale rate (₹)">
              <input
                inputMode="decimal"
                value={rate}
                onChange={(event) => setRate(event.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Qty decimal places"
            hint="Use 0 for pieces; up to 3 for weight or volume."
          >
            <select
              value={precision}
              onChange={(event) => setPrecision(event.target.value)}
            >
              {[0, 1, 2, 3].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </Field>
          <div className="form-grid">
            <Field label="Brand (optional)">
              <input
                value={brand}
                maxLength={160}
                onChange={(event) => setBrand(event.target.value)}
              />
            </Field>
            <Field label="Packing (optional)">
              <input
                value={packing}
                maxLength={160}
                onChange={(event) => setPacking(event.target.value)}
              />
            </Field>
          </div>
          {duplicate && (
            <p className="warning-text">
              An Item with this name already exists.
            </p>
          )}
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Creating…' : 'Create Item'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
