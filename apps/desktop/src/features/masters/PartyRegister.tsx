import { useState, type ReactNode } from 'react';
import type { Party } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { money } from '../../lib/money';

export function PartyRegister({
  parties,
  search,
  onSearch,
  onAddParty,
  onEditCity,
  onEdit,
  onViewHistory,
  onReceivePayment,
  renderHistory,
}: {
  parties: Party[];
  search: string;
  onSearch: (search: string) => void;
  onAddParty: () => void;
  onEditCity: (party: Party) => void;
  onEdit?: (party: Party) => void;
  onViewHistory?: (party: Party) => void;
  onReceivePayment?: (party: Party) => void;
  renderHistory?: (partyId: string) => ReactNode;
}) {
  const [selectedId, setSelectedId] = useState(parties[0]?.id ?? '');
  const [onlyDue, setOnlyDue] = useState(false);
  const query = search.toLocaleLowerCase();
  const matchingParties = parties.filter(
    (party) =>
      `${party.name} ${party.city} ${party.phone}`
        .toLocaleLowerCase()
        .includes(query) &&
      (!onlyDue || BigInt(party.outstandingPaise) > 0n),
  );
  const selectedParty =
    matchingParties.find((party) => party.id === selectedId) ??
    matchingParties[0];
  return (
    <>
      <PageHeader
        eyebrow="CUSTOMER MASTER"
        title="Parties"
        description="Customers, current balances and saved history."
        actions={
          <button className="button primary" onClick={onAddParty}>
            <Icon name="plus" />
            Add Party
          </button>
        }
      />
      <div className="parties-workspace">
        <section className="card party-list-panel" aria-label="Party directory">
          <div className="party-list-toolbar">
            <div className="search-control">
              <Icon name="search" />
              <input
                className="search-input"
                aria-label="Search Parties"
                placeholder="Search Party, City or phone…"
                autoFocus
                autoComplete="off"
                value={search}
                onChange={(event) => onSearch(event.target.value)}
              />
            </div>
            <div
              className="segmented-control"
              role="group"
              aria-label="Party balance filter"
            >
              <button
                type="button"
                aria-pressed={!onlyDue}
                onClick={() => setOnlyDue(false)}
              >
                All
              </button>
              <button
                type="button"
                aria-pressed={onlyDue}
                onClick={() => setOnlyDue(true)}
              >
                Due
              </button>
            </div>
          </div>
          <div
            className="register-scroll"
            role="region"
            aria-label="Party list, scroll for all records"
            tabIndex={0}
          >
            <table className="party-list-table">
              <thead>
                <tr>
                  <th scope="col">Party</th>
                  <th scope="col" className="text-right">
                    Due
                  </th>
                </tr>
              </thead>
              <tbody>
                {matchingParties.map((party) => (
                  <tr
                    key={party.id}
                    data-selected={selectedParty?.id === party.id}
                    data-has-due={BigInt(party.outstandingPaise) > 0n}
                  >
                    <td>
                      <button
                        className="party-select-button"
                        type="button"
                        aria-label={`Select Party ${party.name}`}
                        aria-pressed={selectedParty?.id === party.id}
                        onClick={() => setSelectedId(party.id)}
                      >
                        <strong>{party.name}</strong>
                        <span className="record-subtitle">
                          {party.city || 'City not provided'}
                        </span>
                      </button>
                    </td>
                    <td className="text-right party-due-amount">
                      <span
                        className={`balance-pill ${BigInt(party.outstandingPaise) > 0n ? 'balance-pill--due' : BigInt(party.outstandingPaise) === 0n ? 'balance-pill--paid' : 'balance-pill--credit'}`}
                      >
                        {money(party.outstandingPaise)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!parties.length ? (
            <EmptyState
              title="Add your first Party"
              description="Only a name is required. You can also create a Party while entering a sale."
              action="Add Party"
              onAction={onAddParty}
            />
          ) : !matchingParties.length ? (
            <div className="party-no-results">
              <p role="status">No Parties match these filters.</p>
              <button
                className="button"
                onClick={() => {
                  onSearch('');
                  setOnlyDue(false);
                }}
              >
                Clear Party filters
              </button>
            </div>
          ) : (
            <p className="muted party-list-footer" role="status">
              {matchingParties.length} matching / {parties.length} Parties
            </p>
          )}
        </section>
        {selectedParty && (
          <section
            className="card party-detail-panel"
            aria-label="Selected Party"
          >
            <header className="party-detail-heading">
              <div>
                <h2>{selectedParty.name}</h2>
                <p className="muted">
                  {selectedParty.city || 'City not provided'}
                </p>
              </div>
              <div className="action-buttons">
                {onEdit && (
                  <button
                    className="button"
                    aria-label={`Edit Party ${selectedParty.name}`}
                    onClick={() => onEdit(selectedParty)}
                  >
                    Edit
                  </button>
                )}
                {onReceivePayment &&
                  BigInt(selectedParty.outstandingPaise) > 0n && (
                    <button
                      className="button primary"
                      aria-label={`Receive Payment for ${selectedParty.name}`}
                      onClick={() => onReceivePayment(selectedParty)}
                    >
                      Receive Payment
                    </button>
                  )}
                {onViewHistory && (
                  <button
                    className="button"
                    aria-label={`View history for ${selectedParty.name}`}
                    onClick={() => onViewHistory(selectedParty)}
                  >
                    View history
                  </button>
                )}
                <button
                  className="text-button"
                  aria-label={`Edit City for ${selectedParty.name}`}
                  onClick={() => onEditCity(selectedParty)}
                >
                  Edit City
                </button>
              </div>
            </header>
            <div className="party-detail-summary">
              <div className="party-due-card">
                <span>
                  {BigInt(selectedParty.outstandingPaise) < 0n
                    ? 'Credit balance'
                    : 'Due now'}
                </span>
                <strong>{money(selectedParty.outstandingPaise)}</strong>
                <small className="muted">
                  Saved invoices and independent opening balances.
                </small>
              </div>
              <dl className="party-contact-details">
                <div>
                  <dt>Phone</dt>
                  <dd>{selectedParty.phone || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>{selectedParty.address || 'Not provided'}</dd>
                </div>
              </dl>
            </div>
            {renderHistory && (
              <div className="party-statement" key={selectedParty.id}>
                {renderHistory(selectedParty.id)}
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
