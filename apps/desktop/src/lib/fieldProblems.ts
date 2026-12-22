/**
 * Red text under the fields after a refused save, for a bill with rows. The
 * keys are field names, or 'qty-0' for a field of the first row.
 */
export type FieldProblems = Record<string, string>;

/** Changing a field takes its red text away; the other fields keep theirs. */
export function withoutProblems(
  problems: FieldProblems,
  match: (field: string) => boolean,
): FieldProblems {
  const left = Object.entries(problems).filter(([field]) => !match(field));
  return left.length === Object.keys(problems).length
    ? problems
    : Object.fromEntries(left);
}

/** The rows below a removed row move up, and their red text goes with them. */
export function withoutRow(
  problems: FieldProblems,
  removed: number,
): FieldProblems {
  return Object.fromEntries(
    Object.entries(problems).flatMap(([field, message]) => {
      const [name, row] = field.split('-');
      if (row === undefined || Number(row) < removed) return [[field, message]];
      return Number(row) === removed
        ? []
        : [[`${name}-${Number(row) - 1}`, message]];
    }),
  );
}
