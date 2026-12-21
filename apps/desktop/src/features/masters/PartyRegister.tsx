import { useRef, type ReactNode } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type { Party } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import {
  filterRegisterRows,
  RegisterSearch,
} from '../../components/RegisterSearch';
import { money } from '../../lib/money';
import {
  matchesPartyTypeFilter,
  PARTY_TYPE_FILTERS,
  partyTypeLabel,
  partyTypeOf,
  type PartyTypeFilter,
} from '../../lib/partyType';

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
  toPay,
  renderSupplier,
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
  /** Supplier To pay by party id (#101); never netted with Due. */
  toPay?: Record<string, string>;
  /** Supplier side of a Supplier or Both party (#101). */
  renderSupplier?: (party: Party) => ReactNode;
}) {
  // Selected party and the due filter stay while the app is open (#77).
  const [selectedId, setSelectedId] = usePageMemory(
    'parties',
    'selected',
    parties[0]?.id ?? '',
  );
  const [onlyDue, setOnlyDue] = usePageMemory('parties', 'onlyDue', false);
  const [typeFilter, setTypeFilter] = usePageMemory<PartyTypeFilter>(
    'parties',
    'type',
    'ALL',
  );
  const searchInput = useRef<HTMLInputElement>(null);
  const searchMatches = filterRegisterRows(parties, search, (party) => [
    party.name,
    party.city,
    party.phone,
  ]);
  const matchingParties = searchMatches.filter(
    (party) =>
      matchesPartyTypeFilter(party, typeFilter) &&
      (!onlyDue || BigInt(party.outstandingPaise) > 0n),
  );
  const selectedParty =
    matchingParties.find((party) => party.id === selectedId) ??
    matchingParties[0];
  const selectedType = selectedParty ? partyTypeOf(selectedParty) : null;
  const toPayText = (party: Party) => {
    const value = toPay?.[party.id];
    return partyTypeOf(party) === 'CUSTOMER' || value === undefined
      ? '—'
      : money(value);
  };
  return (
    <>
      <PageHeader
        eyebrow="CUSTOMER MASTER"
        title="Parties"
        description="Parties & balances"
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
            <RegisterSearch
              inputRef={searchInput}
              label="Search Parties"
              placeholder="Search name, city or phone…"
              clearLabel="Clear Party search"
              value={search}
              onChange={onSearch}
            />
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
            <select
              className="party-type-filter"
              aria-label="Party type filter"
              title="Both type Parties show under Customers and Suppliers"
              value={typeFilter}
              onChange={(event) =>
                setTypeFilter(event.target.value as PartyTypeFilter)
              }
            >
              {PARTY_TYPE_FILTERS.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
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
                  {toPay && (
                    <th scope="col" className="text-right">
                      To pay
                    </th>
                  )}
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
                          {partyTypeOf(party) !== 'CUSTOMER' &&
                            ` · ${partyTypeLabel(partyTypeOf(party))}`}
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
                    {toPay && (
                      <td className="text-right party-to-pay-amount">
                        {toPayText(party)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!parties.length ? (
            <EmptyState
              title="Add your first Party"
              description="Add Party"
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
                  setTypeFilter('ALL');
                  searchInput.current?.focus();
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
                    : selectedType === 'BOTH'
                      ? 'To receive'
                      : 'Due now'}
                </span>
                <strong>{money(selectedParty.outstandingPaise)}</strong>
              </div>
              {toPay && selectedType !== 'CUSTOMER' && (
                <div className="party-due-card party-to-pay-card">
                  <span>To pay</span>
                  <strong>{toPayText(selectedParty)}</strong>
                </div>
              )}
              <dl className="party-contact-details">
                <div>
                  <dt>Type</dt>
                  <dd>{partyTypeLabel(partyTypeOf(selectedParty))}</dd>
                </div>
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
            {renderSupplier && selectedType !== 'CUSTOMER' && (
              <div className="party-supplier" key={`s:${selectedParty.id}`}>
                {renderSupplier(selectedParty)}
              </div>
            )}
            {renderHistory && selectedType !== 'SUPPLIER' && (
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
