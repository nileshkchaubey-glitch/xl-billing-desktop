import type { Party } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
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
}: {
  parties: Party[];
  search: string;
  onSearch: (search: string) => void;
  onAddParty: () => void;
  onEditCity: (party: Party) => void;
  onEdit?: (party: Party) => void;
  onViewHistory?: (party: Party) => void;
  onReceivePayment?: (party: Party) => void;
}) {
  const matches = (value: string) =>
    value.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CUSTOMER MASTER</p>
          <h1>Parties</h1>
          <p className="muted">Customers and their invoice balances.</p>
        </div>
        <button className="button primary" onClick={onAddParty}>
          + Add Party
        </button>
      </div>
      <div className="card register">
        <div className="register-toolbar">
          <input
            className="search-input"
            aria-label="Search Parties"
            placeholder="Search Party name, City or phone…"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
          />
          <span className="muted">{parties.length} Parties</span>
        </div>
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th>Party name</th>
                <th>City</th>
                <th>Phone</th>
                <th>Address</th>
                <th className="text-right">Outstanding</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {parties
                .filter((party) =>
                  matches(`${party.name} ${party.city} ${party.phone}`),
                )
                .map((party) => (
                  <tr key={party.id}>
                    <td>
                      <strong>{party.name}</strong>
                    </td>
                    <td>{party.city || 'City not provided'}</td>
                    <td>{party.phone || '—'}</td>
                    <td>{party.address || '—'}</td>
                    <td className="text-right">
                      {money(party.outstandingPaise)}
                    </td>
                    <td>
                      <div className="action-buttons">
                        {onEdit && (
                          <button
                            className="text-button"
                            aria-label={`Edit Party ${party.name}`}
                            onClick={() => onEdit(party)}
                          >
                            Edit
                          </button>
                        )}
                        {onReceivePayment &&
                          BigInt(party.outstandingPaise) > 0n && (
                            <button
                              className="text-button"
                              aria-label={`Receive Payment for ${party.name}`}
                              onClick={() => onReceivePayment(party)}
                            >
                              Receive Payment
                            </button>
                          )}
                        {onViewHistory && (
                          <button
                            className="text-button"
                            aria-label={`View history for ${party.name}`}
                            onClick={() => onViewHistory(party)}
                          >
                            View history
                          </button>
                        )}
                        <button
                          className="text-button"
                          aria-label={`Edit City for ${party.name}`}
                          onClick={() => onEditCity(party)}
                        >
                          Edit City
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!parties.length && (
          <EmptyState
            title="Add your first Party"
            description="Only a name is required. You can also create a Party while entering a sale."
            action="Add Party"
            onAction={onAddParty}
          />
        )}
      </div>
    </>
  );
}
