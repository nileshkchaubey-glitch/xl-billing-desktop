import { useRef } from 'react';
import type {
  BillingApi,
  Item,
  Party,
  PartyType,
} from '../../../../../packages/contracts';
import { Input, Select, TextArea } from '../../components/FormControls';
import { FormDialog, useFormDialog } from '../../components/FormDialog';
import { useToast } from '../../components/SaveMessages';
import { Field } from '../../components/ui';
import { money, parseRupees, rupees, todayInIndia } from '../../lib/money';
import { PARTY_TYPES, partyTypeOf } from '../../lib/partyType';

const MAX_NAME = 160;
const length = (text: string) => Array.from(text.trim()).length;
const cityProblem = (city: string) =>
  length(city) > MAX_NAME ? 'City must have at most 160 characters.' : null;

/** Why this name cannot be saved, or null. An unchanged old name is fine. */
function nameProblem(
  kind: 'Party' | 'Item',
  name: string,
  existing: { id: string; name: string }[],
  editing?: { id: string; name: string },
) {
  const key = (text: string) => text.trim().toLocaleLowerCase();
  if (
    name.trim() !== editing?.name &&
    existing.some(
      (row) => row.id !== editing?.id && key(row.name) === key(name),
    )
  )
    return `This ${kind} name already exists. Type another name.`;
  return length(name) > MAX_NAME
    ? 'Name must have at most 160 characters.'
    : null;
}
/** Exact paise, or null when it is not an amount like 500 or 500.50. */
function paiseOf(text: string) {
  try {
    return parseRupees(text.trim());
  } catch {
    return null;
  }
}
const AMOUNT_PROBLEM = 'Enter a number like 500 or 500.50.';

interface PartyDialogProps {
  open: boolean;
  editing?: Party;
  initialName?: string;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  api: BillingApi;
  existing: Party[];
  onCreated: (party: Party) => void;
  /** Types offered in the form. New Sale quick-create offers Customer and Both only. */
  typeOptions?: readonly PartyType[];
}
export function PartyDialog(props: PartyDialogProps) {
  return props.open ? (
    <PartyForm key={props.editing?.id ?? 'new'} {...props} />
  ) : null;
}
function PartyForm({
  editing,
  initialName = '',
  onClose,
  onCloseAutoFocus,
  api,
  existing,
  onCreated,
  typeOptions,
}: PartyDialogProps) {
  const toast = useToast();
  const form = useFormDialog(() => ({
    name: editing?.name ?? initialName.trim(),
    phone: editing?.phone ?? '',
    address: editing?.address ?? '',
    city: editing?.city ?? '',
    // A new Party starts as the first offered type: Customer on New Sale,
    // Supplier on New Purchase (#98).
    partyType: editing
      ? partyTypeOf(editing)
      : (typeOptions?.[0] ?? 'CUSTOMER'),
    opening: '0.00',
    openingDate: todayInIndia(),
  }));
  const { values, problems, bind } = form;
  const partyType = values.partyType as PartyType;
  const typeChoices = PARTY_TYPES.filter(
    (choice) =>
      !typeOptions ||
      typeOptions.includes(choice.value) ||
      choice.value === partyType,
  );
  // Opening balance is money a customer owes; a Supplier only Party has none.
  const showOpening = !editing && partyType !== 'SUPPLIER';
  const requestKey = useRef(crypto.randomUUID());
  const badName = nameProblem('Party', values.name, existing, editing);

  function save() {
    const openingPaise = showOpening ? paiseOf(values.opening) : '0';
    const dateProblem = !values.openingDate
      ? 'Choose the opening date.'
      : values.openingDate > todayInIndia()
        ? 'Date cannot be after today.'
        : null;
    void form.save(
      {
        name: values.name.trim() ? badName : 'Type the Party name.',
        city: cityProblem(values.city),
        opening: openingPaise === null ? AMOUNT_PROBLEM : null,
        openingDate: showOpening ? dateProblem : null,
      },
      () => {
        const contact = {
          name: values.name.trim(),
          phone: values.phone.trim(),
          address: values.address.trim(),
          city: values.city.trim(),
          partyType,
        };
        return editing
          ? api.updateParty({ ...contact, partyId: editing.id })
          : api.createParty({
              ...contact,
              creation: {
                idempotencyKey: requestKey.current,
                openingBalancePaise: openingPaise ?? '0',
                openingDate: values.openingDate,
              },
            });
      },
      (party) => {
        onCreated(party);
        toast.saved(
          `${editing ? 'Party saved' : 'Party added'} · ${party.name}`,
        );
        onClose();
      },
    );
  }
  return (
    <FormDialog
      title={editing ? 'Edit Party' : 'Add Party'}
      description={
        editing
          ? 'Saved bills, payments and the opening balance do not change.'
          : 'Only the name is needed. You can add the rest later.'
      }
      form={form}
      saveLabel={editing ? 'Save Party' : 'Create Party'}
      onSave={save}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <Field label="Party name" required error={problems.name ?? badName}>
        <Input autoFocus maxLength={MAX_NAME} {...bind('name')} />
      </Field>
      <div className="form-dialog-row">
        <Field label="City (optional)" error={problems.city}>
          <Input {...bind('city')} />
        </Field>
        <Field label="Party type">
          <Select {...bind('partyType')}>
            {typeChoices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Phone (optional)">
        <Input type="tel" maxLength={60} {...bind('phone')} />
      </Field>
      <Field label="Address (optional)">
        <TextArea maxLength={2000} {...bind('address')} />
      </Field>
      {showOpening && (
        <div className="form-dialog-row">
          <Field
            label="Opening Balance (INR)"
            hint="Old amount this Party has to pay you. Do not add bills that are in this app."
            error={problems.opening}
          >
            <Input money {...bind('opening')} />
          </Field>
          <Field label="Opening date" required error={problems.openingDate}>
            <Input type="date" max={todayInIndia()} {...bind('openingDate')} />
          </Field>
        </div>
      )}
    </FormDialog>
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
  const toast = useToast();
  const form = useFormDialog(() => ({ city: party.city }));
  const { city } = form.values;
  return (
    <FormDialog
      title="Edit Party City"
      description={`${party.name}. Saved bills do not change.`}
      form={form}
      saveLabel="Save City"
      onSave={() =>
        void form.save(
          { city: cityProblem(city) },
          () => api.updatePartyCity({ partyId: party.id, city: city.trim() }),
          (updated) => {
            onUpdated(updated);
            toast.saved(`City saved · ${party.name}`);
            onClose();
          },
        )
      }
      onClose={onClose}
    >
      <Field
        label="City (optional)"
        hint="Leave it empty if you do not know."
        error={form.problems.city}
      >
        <Input autoFocus {...form.bind('city')} />
      </Field>
    </FormDialog>
  );
}

interface ItemDialogProps {
  open: boolean;
  editing?: Item;
  initialName?: string;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  api: BillingApi;
  existing: Item[];
  onCreated: (item: Item) => void;
}
export function ItemDialog(props: ItemDialogProps) {
  return props.open ? (
    <ItemForm key={props.editing?.id ?? 'new'} {...props} />
  ) : null;
}
function ItemForm({
  editing,
  initialName = '',
  onClose,
  onCloseAutoFocus,
  api,
  existing,
  onCreated,
}: ItemDialogProps) {
  const toast = useToast();
  const form = useFormDialog(() => ({
    name: editing?.name ?? initialName.trim(),
    unit: editing?.unit ?? 'pcs',
    rate: editing ? rupees(editing.saleRatePaise) : '0.00',
    precision: String(editing?.qtyPrecision ?? 0),
    brand: editing?.brand ?? '',
    packing: editing?.packing ?? '',
  }));
  const { values, problems, bind } = form;
  const badName = nameProblem('Item', values.name, existing, editing);

  function save() {
    const saleRatePaise = paiseOf(values.rate);
    void form.save(
      {
        name: values.name.trim() ? badName : 'Type the Item name.',
        unit: values.unit.trim() ? null : 'Type the unit, like pcs or kg.',
        rate: saleRatePaise === null ? AMOUNT_PROBLEM : null,
      },
      () => {
        const details = {
          name: values.name.trim(),
          saleRatePaise: saleRatePaise ?? '0',
          brand: values.brand.trim(),
          packing: values.packing.trim(),
        };
        return editing
          ? api.updateItem({ ...details, itemId: editing.id })
          : api.createItem({
              ...details,
              unit: values.unit.trim(),
              qtyPrecision: Number(values.precision),
            });
      },
      (item) => {
        onCreated(item);
        toast.saved(
          `${editing ? 'Item saved' : 'Item added'} · ${item.name} · ${money(item.saleRatePaise)} / ${item.unit}`,
        );
        onClose();
      },
    );
  }
  return (
    <FormDialog
      title={editing ? 'Edit Item' : 'Add Item'}
      description={
        editing
          ? 'Saved bills and their rates do not change. Unit and qty decimal places are fixed.'
          : 'The sale rate is for one unit. Adding an Item does not change stock.'
      }
      form={form}
      saveLabel={editing ? 'Save Item' : 'Create Item'}
      onSave={save}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <Field label="Item name" required error={problems.name ?? badName}>
        <Input autoFocus maxLength={MAX_NAME} {...bind('name')} />
      </Field>
      <div className="form-dialog-row">
        <Field label="Unit" required error={problems.unit}>
          <Input readOnly={Boolean(editing)} maxLength={30} {...bind('unit')} />
        </Field>
        <Field label="Sale rate (₹)" required error={problems.rate}>
          <Input money {...bind('rate')} />
        </Field>
      </div>
      <Field
        label="Qty decimal places"
        hint="Use 0 for pieces, up to 3 for weight or volume."
      >
        <Select disabled={Boolean(editing)} {...bind('precision')}>
          {[0, 1, 2, 3].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
      </Field>
      <div className="form-dialog-row">
        <Field label="Brand (optional)">
          <Input maxLength={160} {...bind('brand')} />
        </Field>
        <Field label="Packing (optional)">
          <Input maxLength={160} {...bind('packing')} />
        </Field>
      </div>
    </FormDialog>
  );
}
