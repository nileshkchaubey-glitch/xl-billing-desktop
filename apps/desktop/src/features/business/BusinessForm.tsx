import { useState } from 'react';
import { z } from 'zod';
import type { BillingApi, Business } from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage } from '../../lib/money';

export function BusinessForm({
  api,
  business,
  onSaved,
}: {
  api: BillingApi;
  business?: Business;
  onSaved: (business: Business) => void;
}) {
  const [name, setName] = useState(business?.name ?? '');
  const [address, setAddress] = useState(business?.address ?? '');
  const [phone, setPhone] = useState(business?.phone ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setError(null);
        setSuccess(false);
        try {
          const cleanName = z
            .string()
            .trim()
            .min(1, 'Business name is required')
            .max(160)
            .parse(name);
          setBusy(true);
          const record = await api.saveBusiness({
            name: cleanName,
            address: address.trim(),
            phone: phone.trim(),
          });
          onSaved(record);
          setSuccess(true);
        } catch (cause) {
          setError(errorMessage(cause));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-stack">
        <ErrorBanner message={error} />
        <Field label="Business name">
          <input
            autoFocus
            required
            value={name}
            maxLength={160}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Business address">
          <textarea
            value={address}
            maxLength={2000}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Field>
        <Field label="Business phone">
          <input
            type="tel"
            value={phone}
            maxLength={60}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <button className="button primary" disabled={busy}>
          {busy
            ? 'Saving…'
            : business
              ? 'Save business details'
              : 'Save business & start'}
        </button>
        {success && (
          <p className="success-label" role="status">
            Business details saved. Existing invoice snapshots remain unchanged.
          </p>
        )}
      </div>
    </form>
  );
}
