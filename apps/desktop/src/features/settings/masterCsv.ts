import type { Item, Party } from '../../../../../packages/contracts';
import {
  parsePartyTypeText,
  partyTypeLabel,
  partyTypeOf,
} from '../masters/partyType';

export type MasterKind = 'ITEMS' | 'PARTIES';
export type MasterRow = Item | Party;

const itemFields = [
  'record_id',
  'name',
  'brand',
  'packing',
  'sale_rate_paise',
] as const;
const partyFields = [
  'record_id',
  'name',
  'phone',
  'address',
  'city',
  'type',
] as const;
// Party files exported before #90 have no type column; they keep the saved type.
const oldPartyFields = partyFields.slice(0, -1);
export function masterFields(kind: MasterKind): readonly string[] {
  return kind === 'ITEMS' ? itemFields : partyFields;
}
function cell(value: string): string {
  // Escape spreadsheet formulas even if the text comes from the local master.
  const safe = /^'*[ \t]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function exportMasterCsv(
  kind: MasterKind,
  rows: readonly MasterRow[],
): string {
  const headers = masterFields(kind);
  return (
    '\uFEFF' +
    [
      headers.join(','),
      ...rows.map((row) =>
        headers
          .map((field) => {
            if (field === 'record_id') return cell(row.id);
            if (field === 'sale_rate_paise')
              return cell('saleRatePaise' in row ? row.saleRatePaise : '');
            if (field === 'type')
              return cell(
                'phone' in row ? partyTypeLabel(partyTypeOf(row)) : '',
              );
            return cell(String(row[field as keyof typeof row] ?? ''));
          })
          .join(','),
      ),
    ].join('\r\n')
  );
}

export function parseMasterCsv(
  text: string,
  kind: MasterKind,
): Record<string, string>[] {
  if (text.length > 2_000_000) throw new Error('CSV must be under 2 MB');
  const records: string[][] = [];
  let row: string[] = [];
  let current = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') {
        current += '"';
        i++;
      } else if (c === '"') quoted = false;
      else current += c;
    } else if (c === '"' && current === '') quoted = true;
    else if (c === ',') {
      row.push(current);
      current = '';
    } else if (c === '\n') {
      row.push(current.replace(/\r$/, ''));
      current = '';
      records.push(row);
      row = [];
      if (records.length > 2001)
        throw new Error('Limit 2,000 data rows per file');
    } else current += c;
  }
  if (quoted) throw new Error('CSV has an unmatched quote');
  if (current || row.length) {
    row.push(current.replace(/\r$/, ''));
    records.push(row);
  }
  const header = records[0]?.join(',');
  const headers =
    kind === 'PARTIES' && header === oldPartyFields.join(',')
      ? oldPartyFields
      : masterFields(kind);
  if (header !== headers.join(',')) {
    throw new Error('Wrong master template. Use the exported column headers.');
  }
  const ids = new Set<string>();
  return records.slice(1).map((fields) => {
    if (fields.length !== headers.length)
      throw new Error('CSV column count mismatch');
    const values = Object.fromEntries(
      headers.map((key, i) => [
        key,
        // Strip only the one spreadsheet-formula guard we added on export.
        /^'+[ \t]*[=+@-]/.test(fields[i]) ? fields[i].slice(1) : fields[i],
      ]),
    );
    if (!values.record_id || ids.has(values.record_id))
      throw new Error('Missing or duplicate permanent record_id');
    ids.add(values.record_id);
    if (!values.name.trim() || values.name.length > 180)
      throw new Error('Missing or oversized master name');
    if (kind === 'ITEMS') {
      if (
        !/^(0|[1-9]\d{0,18})$/.test(values.sale_rate_paise) ||
        BigInt(values.sale_rate_paise) > 9223372036854775807n
      )
        throw new Error(
          'Item rates require non-negative signed-64-bit integer paise',
        );
    }
    // Blank Type means Customer; the saved value is always the upper-case code.
    if ('type' in values) values.type = parsePartyTypeText(values.type);
    if (Object.values(values).some((v) => v.length > 2000))
      throw new Error('Oversized CSV value');
    return values;
  });
}

export interface MasterPreviewRow {
  id: string;
  name: string;
  status: 'UNCHANGED' | 'UPDATE' | 'INVALID';
  changes: string[];
}
export function previewMasterCsv(
  kind: MasterKind,
  csv: string,
  existing: readonly MasterRow[],
): MasterPreviewRow[] {
  const parsed = parseMasterCsv(csv, kind);
  const current = new Map(existing.map((row) => [row.id, row]));
  return parsed.map((row) => {
    const master = current.get(row.record_id);
    if (
      !master ||
      (kind === 'ITEMS' && !('saleRatePaise' in master)) ||
      (kind === 'PARTIES' && !('phone' in master))
    ) {
      return {
        id: row.record_id,
        name: row.name,
        status: 'INVALID',
        changes: ['Unknown or mismatched record ID'],
      };
    }
    const changes = masterFields(kind)
      .filter((key) => key !== 'record_id')
      .filter((key) => {
        if (!(key in row)) return false;
        if (key === 'type')
          return 'phone' in master && partyTypeOf(master) !== row.type;
        const internal = key === 'sale_rate_paise' ? 'saleRatePaise' : key;
        return (
          String(master[internal as keyof typeof master] ?? '') !== row[key]
        );
      });
    return {
      id: row.record_id,
      name: row.name,
      status: changes.length ? 'UPDATE' : 'UNCHANGED',
      changes,
    };
  });
}
