import type { BillingApi, Business } from '../../../../../packages/contracts';
import { BusinessForm } from './BusinessForm';

export function BusinessSetup({
  api,
  onSaved,
}: {
  api: BillingApi;
  onSaved: (business: Business) => void;
}) {
  return (
    <div className="setup-screen">
      <div className="setup-brand">
        <div className="brand-mark">XL</div>
        <strong>XL Billing</strong>
      </div>
      <section className="setup-card card">
        <span className="eyebrow">WELCOME TO YOUR WORKSPACE</span>
        <h1>Set up your business</h1>
        <p className="muted">
          Your business name and contact details appear on new invoices.
          Everything stays on this device.
        </p>
        <BusinessForm api={api} onSaved={onSaved} />
        <p className="setup-note">
          Phase 1A is for evaluation with a test database. Backups and Windows
          release validation follow in later phases.
        </p>
      </section>
    </div>
  );
}
