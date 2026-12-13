import { useEffect, useState } from 'react';
import { toCsv } from '../../lib/csv';
import {
  useCoordinatedPrint,
  useCsvDownload,
} from '../../services/update-activity';
import { Icon } from '../Icon';

/**
 * Print state for a register: while `printing` is true the register renders
 * every filtered row (not one page), then the print dialog opens.
 */
export function useRegisterPrint(onError: (message: string) => void) {
  const print = useCoordinatedPrint(onError);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const frame = window.requestAnimationFrame(() => {
      print();
      done();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', done);
    };
  }, [printing, print]);
  return { printing, startPrint: () => setPrinting(true) };
}

/** Export CSV and Print buttons shared by every register. */
export function RegisterExport({
  name,
  rows,
  onPrint,
  disabled = false,
}: {
  /** Shown in labels and used for the file name, for example "Sales". */
  name: string;
  /** Header row first, then one row per record, then the total row. */
  rows: () => string[][];
  onPrint: () => void;
  disabled?: boolean;
}) {
  const download = useCsvDownload();
  const fileName = `XL-${name.replace(/[^A-Za-z0-9]+/g, '-')}-register.csv`;
  return (
    <div
      className="register-export no-print"
      role="group"
      aria-label={`${name} export`}
    >
      <button
        type="button"
        className="button"
        disabled={disabled}
        title="Export the list for Excel (CSV)"
        onClick={() => void download(toCsv(rows()), fileName)}
      >
        <Icon name="download" />
        Excel
      </button>
      <button
        type="button"
        className="button"
        disabled={disabled}
        title="Print the whole list"
        onClick={onPrint}
      >
        <Icon name="print" />
        Print
      </button>
    </div>
  );
}
