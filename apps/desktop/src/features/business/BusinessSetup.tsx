import type { ReactNode } from 'react';
import type { BillingApi, Business } from '../../../../../packages/contracts';
import { BusinessForm } from './BusinessForm';

export function BusinessSetup({
  api,
  onSaved,
  recovery,
  cloudRecovery,
  busy = false,
}: {
  api: BillingApi;
  onSaved: (business: Business) => void;
  recovery?: ReactNode;
  cloudRecovery?: ReactNode;
  busy?: boolean;
}) {
  return (
    <div className="first-setup">
      <div className="first-setup-brand">
        <div className="brand-mark">XL</div>
        <strong>XL Billing</strong>
      </div>
      <section className="first-setup-card">
        <h1>Set up your business</h1>
        <p className="settings-note">
          Your bills print these details. You can change them later in Settings.
        </p>
        <fieldset className="settings-lock" disabled={busy}>
          <BusinessForm api={api} onSaved={onSaved} />
        </fieldset>
      </section>
      <section className="first-setup-card" aria-label="Restore a backup">
        <h2>Do you already have a backup?</h2>
        <div className="settings-actions">{cloudRecovery}</div>
        {recovery}
      </section>
    </div>
  );
}
