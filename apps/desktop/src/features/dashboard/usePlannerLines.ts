import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  PlannerLine,
} from '../../../../../packages/contracts';
import { useToast } from '../../components/SaveMessages';
import { errorMessage } from '../../lib/money';
import { useRead } from './useRead';

type Lines = PlannerLine[];
type Change = (lines: Lines) => Lines;

const without =
  (id: string): Change =>
  (lines) =>
    lines.filter((line) => line.id !== id);
const withLine =
  (line: PlannerLine, at: number): Change =>
  (lines) =>
    // Undo can be faster than a delete that then fails: never the line twice.
    lines.some((one) => one.id === line.id)
      ? lines
      : [...lines.slice(0, at), line, ...lines.slice(at)];
const withPart =
  (id: string, part: Partial<PlannerLine>): Change =>
  (lines) =>
    lines.map((line) => (line.id === id ? { ...line, ...part } : line));

/**
 * The planner lines and how to change them (#188). A change shows at once and is
 * saved behind it, one after the other. A save that fails takes the change back
 * and says "Not saved". `wait` lets the money numbers of Home read first.
 */
export function usePlannerLines(api: BillingApi, today: string, wait: boolean) {
  const read = useRead<Lines>(
    useCallback(
      () => (wait ? new Promise(() => undefined) : api.listPlannerLines(today)),
      [api, today, wait],
    ),
  );
  const toast = useToast();
  const base = read.value;
  const [local, setLocal] = useState<{ of: Lines | null; lines: Lines }>({
    of: null,
    lines: [],
  });
  // A save can fail after the lines were read again: take it back in the new ones.
  const latest = useRef(base);
  // Before the lines can be pressed, so no change goes to the old ones.
  useLayoutEffect(() => {
    latest.current = base;
  }, [base]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** True when it is saved. */
  function save(now: Change, back: Change, run: () => Promise<unknown>) {
    const change = (next: Change) => {
      const of = latest.current;
      setLocal((before) => ({
        of,
        lines: next(before.of === of ? before.lines : (of ?? [])),
      }));
    };
    change(now);
    const result = queue.current.then(run).then(
      () => true,
      (cause: unknown) => {
        change(back);
        toast.notSaved(errorMessage(cause));
        return false;
      },
    );
    queue.current = result;
    return result;
  }
  return {
    lines: base && local.of === base ? local.lines : base,
    error: read.error,
    again: read.again,
    add: (line: PlannerLine) =>
      save(
        (lines) => [...lines, line],
        without(line.id),
        () => api.addPlannerLine({ ...line, createdAt: null }),
      ),
    changeWords: (line: PlannerLine, text: string) =>
      save(
        withPart(line.id, { text }),
        withPart(line.id, { text: line.text }),
        () => api.changePlannerLine(line.id, text),
      ),
    tick: (line: PlannerLine, doneOn: string | null) =>
      save(
        withPart(line.id, { doneOn }),
        withPart(line.id, { doneOn: line.doneOn }),
        () => api.tickPlannerLine(line.id, doneOn),
      ),
    remove: (line: PlannerLine, at: number) =>
      save(without(line.id), withLine(line, at), () =>
        api.deletePlannerLine(line.id),
      ),
    /** Undo of a delete: the same line with its old key and time. */
    bringBack: (line: PlannerLine, at: number) =>
      save(withLine(line, at), without(line.id), () =>
        api.addPlannerLine(line),
      ),
  };
}
