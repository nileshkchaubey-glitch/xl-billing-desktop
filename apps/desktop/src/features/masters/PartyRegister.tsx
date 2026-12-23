import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import { ListTable } from '../../components/register/ListTable';
import type { BillingApi, Party } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { DiscardDialog } from '../../components/DiscardDialog';
import { Button, Select } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import {
  filterRegisterRows,
  RegisterSearch,
} from '../../components/RegisterSearch';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import {
  focusFirstRow,
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import {
  nextSort,
  SortHeader,
  type RegisterSort,
} from '../../components/register/SortHeader';
import { money } from '../../lib/money';
import {
  matchesPartyTypeFilter,
  PARTY_TYPE_FILTERS,
  partyTypeLabel,
  partyTypeOf,
  type PartyTypeFilter,
} from '../../lib/partyType';
import { usePartyDueTotal } from './usePartyDueTotal';

type PartySortField = 'PARTY' | 'DUE';

/** Exact Due order; Parties with the same Due stay in name order. */
function sortParties(parties: Party[], sort: RegisterSort<PartySortField>) {
  const byName = (left: Party, right: Party) =>
    left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
  const direction = sort.descending ? -1 : 1;
  return [...parties].sort((left, right) => {
    if (sort.field === 'PARTY') return direction * byName(left, right);
    const difference =
      BigInt(left.outstandingPaise) - BigInt(right.outstandingPaise);
    return difference === 0n
      ? byName(left, right)
      : difference > 0n
        ? direction
        : -direction;
  });
}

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
  loadDueTotal,
  toPay,
  unsaved = false,
  saving = false,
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
  /** Checked Due total from Rust; without it the list has no Total row. */
  loadDueTotal?: BillingApi['partyDueTotal'];
  /** Supplier To pay by party id (#101); never netted with Due. */
  toPay?: Record<string, string>;
  /** Something typed in the details is not saved: ask before another Party. */
  unsaved?: boolean;
  /** The typed work is being saved: the Party cannot change now. */
  saving?: boolean;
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
  const [sort, setSort] = usePageMemory<RegisterSort<PartySortField>>(
    'parties',
    'sort',
    { field: 'PARTY', descending: false },
  );
  const searchInput = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const shownParties = useMemo(
    () =>
      filterRegisterRows(parties, search, (party) => [
        party.name,
        party.city,
        party.phone,
      ]).filter(
        (party) =>
          matchesPartyTypeFilter(party, typeFilter) &&
          (!onlyDue || BigInt(party.outstandingPaise) > 0n),
      ),
    [parties, search, typeFilter, onlyDue],
  );
  const dueTotal = usePartyDueTotal(loadDueTotal, shownParties);
  const matchingParties = useMemo(
    () => sortParties(shownParties, sort),
    [shownParties, sort],
  );
  // The Party with typed work stays open, also when a search hides its row, and
  // after the save until another Party or another search is chosen.
  const filter = JSON.stringify([search, onlyDue, typeFilter]);
  const [held, setHeld] = useState<{ id: string; filter: string } | null>(null);
  const holding = unsaved || saving;
  const selectedParty =
    (held && (holding || held.filter === filter)
      ? parties.find((party) => party.id === held.id)
      : undefined) ??
    shownParties.find((party) => party.id === selectedId) ??
    // Not the first row: sorting must never open another Party by itself.
    shownParties[0];
  const openId = selectedParty?.id;
  useEffect(() => {
    if (holding && openId) {
      setSelectedId(openId);
      setHeld({ id: openId, filter });
    } else if (!holding)
      setHeld((current) => (current?.filter === filter ? current : null));
  }, [holding, openId, filter, setSelectedId]);
  const [nextId, setNextId] = useState<string | null>(null);
  function open(id: string) {
    setHeld(null);
    setSelectedId(id);
  }
  function choose(id: string) {
    if (saving) return;
    if (unsaved && id !== openId) setNextId(id);
    else open(id);
  }
  const selectedType = selectedParty ? partyTypeOf(selectedParty) : null;
  const toPayText = (party: Party) => {
    const value = toPay?.[party.id];
    return partyTypeOf(party) === 'CUSTOMER' || value === undefined
      ? '—'
      : money(value);
  };
  return (
    <>
      <div className="page-heading parties-heading">
        <h1>Parties</h1>
        <Button kind="main" onClick={onAddParty}>
          <Icon name="plus" />
          Add Party
        </Button>
      </div>
      <div className="parties-workspace">
        <section className="card party-list-panel" aria-label="Party directory">
          <div
            className="party-list-toolbar"
            onKeyDown={(event) => {
              if (
                event.key === 'ArrowDown' &&
                event.target === searchInput.current &&
                focusFirstRow(table)
              )
                event.preventDefault();
            }}
          >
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
            <Select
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
            </Select>
          </div>
          <div
            className="register-scroll"
            role="region"
            aria-label="Party list, scroll for all records"
            tabIndex={0}
          >
            <ListTable
              name="Parties"
              ref={table}
              className="party-list-table"
              onKeyDown={registerRowKeys(table, searchInput)}
            >
              <thead>
                <tr>
                  <SortHeader
                    label="Party"
                    field="PARTY"
                    sort={sort}
                    onSort={(field) => setSort(nextSort(sort, field))}
                  />
                  <SortHeader
                    label="Due"
                    field="DUE"
                    sort={sort}
                    onSort={(field) => setSort(nextSort(sort, field))}
                    numeric
                  />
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
                        {...{ [ROW_FOCUS]: '' }}
                        type="button"
                        aria-label={`Select Party ${party.name}`}
                        aria-pressed={selectedParty?.id === party.id}
                        onClick={() => choose(party.id)}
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
                      {money(party.outstandingPaise)}
                    </td>
                    {toPay && (
                      <td className="text-right party-to-pay-amount">
                        {toPayText(party)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              {loadDueTotal && matchingParties.length > 0 && (
                <RegisterTotalRow
                  label={`Total due (${matchingParties.length})`}
                  cells={[
                    {
                      key: 'due',
                      numeric: true,
                      content:
                        dueTotal.duePaise === null
                          ? dueTotal.error
                            ? '—'
                            : '…'
                          : money(dueTotal.duePaise),
                    },
                    ...(toPay ? [{ key: 'to-pay' }] : []),
                  ]}
                />
              )}
            </ListTable>
          </div>
          {dueTotal.error && (
            <p className="party-total-problem" role="alert">
              {dueTotal.error}
            </p>
          )}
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
              <Button
                onClick={() => {
                  onSearch('');
                  setOnlyDue(false);
                  setTypeFilter('ALL');
                  searchInput.current?.focus();
                }}
              >
                Clear Party filters
              </Button>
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
                  <Button
                    aria-label={`Edit Party ${selectedParty.name}`}
                    onClick={() => onEdit(selectedParty)}
                  >
                    Edit
                  </Button>
                )}
                {onReceivePayment &&
                  BigInt(selectedParty.outstandingPaise) > 0n && (
                    <Button
                      kind="main"
                      className="party-receive"
                      aria-label={`Receive Payment for ${selectedParty.name}`}
                      onClick={() => onReceivePayment(selectedParty)}
                    >
                      Receive Payment
                    </Button>
                  )}
                {onViewHistory && (
                  <Button
                    aria-label={`View history for ${selectedParty.name}`}
                    onClick={() => onViewHistory(selectedParty)}
                  >
                    View history
                  </Button>
                )}
                <Button
                  aria-label={`Edit City for ${selectedParty.name}`}
                  onClick={() => onEditCity(selectedParty)}
                >
                  Edit City
                </Button>
              </div>
            </header>
            <div className="party-detail-summary">
              <div
                className="party-due-card"
                data-has-due={BigInt(selectedParty.outstandingPaise) > 0n}
              >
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
            {renderSupplier && (selectedType !== 'CUSTOMER' || holding) && (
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
      <DiscardDialog
        open={nextId !== null}
        message={`What you typed for ${selectedParty?.name ?? 'this Party'} is not saved.`}
        onKeepEditing={() => setNextId(null)}
        onDiscard={() => {
          if (nextId) open(nextId);
          setNextId(null);
        }}
      />
    </>
  );
}
