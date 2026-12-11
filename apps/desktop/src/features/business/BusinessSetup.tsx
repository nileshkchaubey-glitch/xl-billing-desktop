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
    <div className="setup-screen">
      <div className="setup-brand">
        <div className="brand-mark">XL</div>
        <strong>XL Billing</strong>
      </div>
      <section className="setup-card card">
        <h1>Set up your business</h1>
        <p className="muted">
          Your business name and contact details appear on new invoices.
        </p>
        {recovery}
        {cloudRecovery}
        <fieldset className="workflow-fieldset" disabled={busy}>
          <BusinessForm api={api} onSaved={onSaved} />
        </fieldset>
      </section>
    </div>
  );
}
