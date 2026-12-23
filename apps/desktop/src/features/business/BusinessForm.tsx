import { useState } from 'react';
import type { BillingApi, Business } from '../../../../../packages/contracts';
import { Input, TextArea } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { SettingsForm } from '../../components/SettingsForm';

/** First setup (no `business` yet) and Settings use the same form. */
export function BusinessForm({
  api,
  business,
  onSaved,
  onChanged,
  onBusy,
}: {
  api: BillingApi;
  business?: Business;
  onSaved: (business: Business) => void;
  onChanged?: (changed: boolean) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [saved, setSaved] = useState({
    name: business?.name ?? '',
    address: business?.address ?? '',
    phone: business?.phone ?? '',
  });
  const [name, setName] = useState(saved.name);
  const [address, setAddress] = useState(saved.address);
  const [phone, setPhone] = useState(saved.phone);
  const [noName, setNoName] = useState(false);
  return (
    <SettingsForm
      changed={
        name !== saved.name ||
        address !== saved.address ||
        phone !== saved.phone
      }
      saveLabel={business ? 'Save business details' : 'Save business & start'}
      savedText="Business details saved"
      shortcut={!!business}
      problem={noName}
      check={() => {
        setNoName(!name.trim());
        return !!name.trim();
      }}
      onSave={async () => {
        const record = await api.saveBusiness({
          name: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
        });
        setSaved(record);
        setName(record.name);
        setAddress(record.address);
        setPhone(record.phone);
        onSaved(record);
      }}
      onChanged={onChanged}
      onBusy={onBusy}
    >
      <Field
        label="Business name"
        required
        error={noName ? 'Enter the business name.' : null}
      >
        <Input
          autoFocus={!business}
          value={name}
          maxLength={160}
          onChange={(event) => {
            setName(event.target.value);
            setNoName(false);
          }}
        />
      </Field>
      <Field label="Business address">
        <TextArea
          value={address}
          maxLength={2000}
          onChange={(event) => setAddress(event.target.value)}
        />
      </Field>
      <Field label="Business phone">
        <Input
          type="tel"
          value={phone}
          maxLength={60}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field>
    </SettingsForm>
  );
}
