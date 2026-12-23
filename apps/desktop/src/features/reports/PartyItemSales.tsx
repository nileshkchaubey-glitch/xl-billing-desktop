import { useRef, useState, type ReactNode } from 'react';
import type {
  BillingApi,
  Item,
  Party,
  PartyItemSalesFilter,
  PartyItemSalesDetailPage,
  PartyItemSalesPage,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import {
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import { ErrorBanner } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
import {
  useCsvDownload,
  useUpdateActivity,
} from '../../services/update-activity';
import { purchaseCsv, type PurchaseView } from './purchaseExport';
import { dateRange, savedQuantity } from './reportFilters';
import {
  datesText,
  ReportDates,
  ReportFilters,
  ReportItemField,
  ReportPage,
  ReportPages,
  ReportPartyField,
  ReportResults,
  ReportShowing,
  without,
  type FilterProblems,
} from './ReportParts';
import { ReportHeading } from './ReportTable';

const PAGE_SIZE = 50;

export function PartyItemSales({
  api,
  parties,
  items,
  onOpenInvoice,
}: {
  api: BillingApi;
  parties: Party[];
  items: Item[];
  onOpenInvoice?: (id: string) => void;
}) {
  const runActivity = useUpdateActivity();
  const downloadCsv = useCsvDownload();
  const [range, setRange] = useState(() =>
    dateRange('this-month', todayInIndia()),
  );
  const [partyId, setPartyId] = useState('');
  const [itemId, setItemId] = useState('');
  const [applied, setApplied] = useState<PartyItemSalesFilter | null>(null);
  const [page, setPage] = useState<PartyItemSalesPage | null>(null);
  const [detailPage, setDetailPage] = useState<PartyItemSalesDetailPage | null>(
    null,
  );
  const [view, setView] = useState<PurchaseView>('summary');
  const result = view === 'summary' ? page : detailPage;
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<FilterProblems>({});
  const request = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const locked = loading || exporting;
  const changed =
    applied !== null &&
    (range.fromDate !== applied.fromDate ||
      range.toDate !== applied.toDate ||
      (partyId || null) !== applied.partyId ||
      (itemId || null) !== applied.itemId);

  async function load(
    filter: PartyItemSalesFilter,
    nextView: PurchaseView,
    totalRows?: number,
  ) {
    if (request.current) return;
    request.current = true;
    setLoading(true);
    setError(null);
    setPage(null);
    setDetailPage(null);
    setView(nextView);
    setApplied(filter);
    try {
      const response =
        nextView === 'summary'
          ? { view: 'summary' as const, data: await api.partyItemSales(filter) }
          : {
              view: 'details' as const,
              data: await api.partyItemSalesDetails(filter),
            };
      const result = response.data;
      if (
        !result.datasetToken ||
        (filter.expectedDatasetToken !== null &&
          result.datasetToken !== filter.expectedDatasetToken) ||
        (totalRows !== undefined && result.totalRows !== totalRows) ||
        result.rows.length !==
          Math.min(filter.limit, Math.max(0, result.totalRows - filter.offset))
      ) {
        throw new Error(
          'Sale bills changed or some rows are missing. Run the report again.',
        );
      }
      if (response.view === 'summary') setPage(response.data);
      else setDetailPage(response.data);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      request.current = false;
      setLoading(false);
    }
  }

  function changePage(offset: number) {
    if (!applied || !result || changed || loading || exporting) return;
    heading.current?.focus();
    void load(
      { ...applied, offset, expectedDatasetToken: result.datasetToken },
      view,
      result.totalRows,
    );
  }

  function switchView(next: PurchaseView) {
    if (!applied || !result || next === view || changed || loading || exporting)
      return;
    heading.current?.focus();
    void load(
      { ...applied, offset: 0, expectedDatasetToken: result.datasetToken },
      next,
    );
  }

  async function exportRows() {
    if (!applied || !result || changed || request.current) return;
    request.current = true;
    setExporting(true);
    setError(null);
    try {
      await runActivity('print', async () => {
        const csv = await purchaseCsv(api, applied, view, result);
        await downloadCsv(
          csv,
          `xl-billing-purchases-${view}-${applied.fromDate}-${applied.toDate}.csv`,
        );
      });
    } catch (cause) {
      setError(errorMessage(cause));
      setPage(null);
      setDetailPage(null);
    } finally {
      request.current = false;
      setExporting(false);
    }
  }

  const billCell = (id: string, number: string): ReactNode =>
    onOpenInvoice ? (
      <button
        type="button"
        className="invoice-link"
        {...{ [ROW_FOCUS]: '' }}
        disabled={changed || exporting}
        onClick={() => onOpenInvoice(id)}
      >
        {number}
      </button>
    ) : (
      number
    );
  const viewButton = (next: PurchaseView, text: string) => (
    <Button
      aria-pressed={view === next}
      disabled={changed || locked}
      onClick={() => switchView(next)}
    >
      {text}
    </Button>
  );

  return (
    <ReportPage label="Party and Item sales analytics">
      <ReportHeading
        work="sale"
        chip="SALE"
        title="Party / Item wise Sale"
        note="Items on saved bills, for up to 366 days. Amounts are before bill discount; this is not profit or money received."
      />
      <ReportFilters
        loading={loading}
        disabled={exporting}
        problems={problems}
        onRun={() => {
          if (
            !range.fromDate ||
            !range.toDate ||
            range.fromDate > range.toDate
          ) {
            setProblems({ dates: 'From date must be on or before To date.' });
            return;
          }
          setProblems({});
          void load(
            {
              ...range,
              partyId: partyId || null,
              itemId: itemId || null,
              offset: 0,
              limit: PAGE_SIZE,
              expectedDatasetToken: null,
            },
            'summary',
          );
        }}
      >
        <ReportPartyField
          parties={parties}
          value={partyId}
          disabled={locked}
          onChange={setPartyId}
        />
        <ReportItemField
          items={items}
          value={itemId}
          disabled={locked}
          onChange={setItemId}
        />
        <ReportDates
          from={range.fromDate}
          to={range.toDate}
          needed
          disabled={locked}
          problem={problems.dates}
          onChange={(next) => {
            setRange(next);
            setProblems(without('dates'));
          }}
        />
      </ReportFilters>
      <ErrorBanner message={error} />
      {applied && (
        <>
          <ReportShowing
            label="Applied sale filters"
            parts={[
              applied.partyId
                ? (parties.find((p) => p.id === applied.partyId)?.name ??
                  'Selected party')
                : 'All parties',
              applied.itemId
                ? (items.find((i) => i.id === applied.itemId)?.name ??
                  'Selected item')
                : 'All items',
              datesText(applied.fromDate, applied.toDate),
            ]}
            changed={changed}
          />
          <ReportResults
            title={view === 'summary' ? 'Party and item totals' : 'Bill lines'}
            titleRef={heading}
            status={loading ? 'Loading sale lines…' : null}
            rowsLabel={
              view === 'summary'
                ? 'Purchase summary records'
                : 'Purchase detail records'
            }
            actions={
              result && (
                <>
                  {viewButton('summary', 'Summary')}
                  {viewButton('details', 'Details')}
                  <Button
                    disabled={changed || locked || result.totalRows > 10000}
                    onClick={() => void exportRows()}
                  >
                    {exporting ? 'Exporting…' : 'Export all rows (CSV)'}
                  </Button>
                </>
              )
            }
            below={
              result && (
                <>
                  {!result.rows.length && (
                    <p className="report-empty">
                      No sale lines match these filters.
                    </p>
                  )}
                  <p className="report-note">
                    Only bills that are saved and not cancelled today are
                    counted. {result.excludedUnresolvedLinesInWindow} imported
                    lines without a matched item are left out.
                    {result.totalRows > 10000 &&
                      ' Choose fewer dates to export: one file can have 10,000 rows.'}
                  </p>
                  <ReportPages
                    offset={applied.offset}
                    total={result.totalRows}
                    noun={view === 'summary' ? 'rows' : 'lines'}
                    disabled={changed || exporting}
                    onOffset={changePage}
                  />
                </>
              )
            }
          >
            {result && result.rows.length > 0 && (
              <ListTable
                key={view}
                name={`Party and item sale, ${view}`}
                ref={table}
                className="report-table report-table--wide bill-table"
                onKeyDown={registerRowKeys(table)}
              >
                {page && (
                  <>
                    <caption className="sr-only">
                      Sale of each item to each party, biggest amount first
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Party</th>
                        <th scope="col">Item</th>
                        <th scope="col" className="text-right">
                          Quantity
                        </th>
                        <th scope="col">Unit</th>
                        <th scope="col" className="text-right">
                          Amount before bill discount
                        </th>
                        <th scope="col" className="text-right">
                          Bills
                        </th>
                        <th scope="col" className="text-right">
                          Sale days
                        </th>
                        <th scope="col">First sale</th>
                        <th scope="col">Last sale</th>
                        <th scope="col">Last bill</th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.rows.map((row) => (
                        <tr
                          key={JSON.stringify([
                            row.partyId,
                            row.itemId,
                            row.unit,
                          ])}
                        >
                          <td className="report-name">{row.partyName}</td>
                          <td className="report-name">{row.itemName}</td>
                          <td className="sales-money">
                            {savedQuantity(row.quantityMicroUnits)}
                          </td>
                          <td>{row.unit}</td>
                          <td className="sales-money">
                            {money(row.lineValuePaise)}
                          </td>
                          <td className="sales-money">{row.invoiceCount}</td>
                          <td className="sales-money">
                            {row.purchaseDayCount}
                          </td>
                          <td>{displayDate(row.firstPurchaseDate)}</td>
                          <td>{displayDate(row.lastPurchaseDate)}</td>
                          <td>
                            {billCell(
                              row.lastPurchaseInvoiceId,
                              row.lastPurchaseInvoiceNumber,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
                {detailPage && (
                  <>
                    <caption className="sr-only">
                      Every saved bill line with its rate
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Bill</th>
                        <th scope="col">Party</th>
                        <th scope="col">Item</th>
                        <th scope="col" className="text-right">
                          Quantity
                        </th>
                        <th scope="col">Unit</th>
                        <th scope="col" className="text-right">
                          Rate on bill
                        </th>
                        <th scope="col" className="text-right">
                          Amount before bill discount
                        </th>
                        <th scope="col">Made in</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailPage.rows.map((row) => (
                        <tr key={JSON.stringify([row.invoiceId, row.position])}>
                          <td>{displayDate(row.date)}</td>
                          <td>{billCell(row.invoiceId, row.invoiceNumber)}</td>
                          <td className="report-name">{row.partyName}</td>
                          <td className="report-name">{row.itemName}</td>
                          <td className="sales-money">
                            {savedQuantity(row.quantityMicroUnits)}
                          </td>
                          <td>{row.unit}</td>
                          <td className="sales-money">
                            {money(row.ratePaise)}
                          </td>
                          <td className="sales-money">
                            {money(row.lineValuePaise)}
                          </td>
                          <td>{row.imported ? 'Imported' : 'This app'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
              </ListTable>
            )}
          </ReportResults>
        </>
      )}
    </ReportPage>
  );
}
