import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type {
  BillingApi,
  PlannerLine,
} from '../../../../../packages/contracts';
import { Button, Input } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import { usePageMemory } from '../../components/pageMemory';
import { useToast } from '../../components/SaveMessages';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner } from '../../components/ui';
import { shiftDays } from './dashboardPeriod';
import { countText } from './dashboardView';
import { usePlannerLines } from './usePlannerLines';

const LONGEST = 200;
const SHOWN = 5;
/** A ticked job stays this long, so the tick can be seen or taken back. */
const STAY_MS = 900;
const days = ['Today', 'Tomorrow', 'Any day'] as const;
type Day = (typeof days)[number];

const shortDay = (date: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

/** Late jobs first, then by day. Jobs for any day come last. */
const byDay = (a: PlannerLine, b: PlannerLine) =>
  (a.day ?? '9999').localeCompare(b.day ?? '9999');

/** Rows glide to their new place. The browser does it; no library, no wait. */
function useGlide() {
  const box = useRef<HTMLElement>(null);
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const rows = box.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [];
    const before = places.current;
    // offsetTop does not see a movement that still runs.
    places.current = new Map(
      [...rows].map((row) => [row.dataset.row ?? '', row.offsetTop]),
    );
    if (
      typeof document.body.animate !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    for (const row of rows) {
      const old = before.get(row.dataset.row ?? '');
      const move = old === undefined ? -8 : old - row.offsetTop;
      // Nothing moves when the panel opens.
      if (!before.size || Math.abs(move) <= 1) continue;
      row.animate(
        [
          {
            transform: `translateY(${move}px)`,
            opacity: old === undefined ? 0 : 1,
          },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 200, easing: 'ease-out' },
      );
    }
  });
  return box;
}

/** Jobs to tick and short notes (#188). Saved in the shop database, no money. */
export function Planner({
  api,
  today,
  wait,
}: {
  api: BillingApi;
  today: string;
  /** The money numbers of Home read first. */
  wait: boolean;
}) {
  const planner = usePlannerLines(api, today, wait);
  const { saved } = useToast();
  // Words that are not saved yet stay when another page opens.
  const [text, setText] = usePageMemory('dashboard', 'planner-text', '');
  const [edit, setEdit] = usePageMemory<{ id: string; text: string } | null>(
    'dashboard',
    'planner-edit',
    null,
  );
  const [day, setDay] = useState<Day>('Today');
  const [gone, setGone] = useState<{ line: PlannerLine; at: number } | null>(
    null,
  );
  /** Ticked a moment ago, still in its place. */
  const [leaving, setLeaving] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  /** Esc: the focus moves on, and leaving the box must not save the words. */
  const dropped = useRef(false);
  /** A job that comes back from Done takes the focus with it. */
  const follow = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const box = useGlide();
  const tickBox = (row: Element | null | undefined) =>
    row?.querySelector<HTMLElement>('input[type="checkbox"]') ?? input.current;
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach((timer) => clearTimeout(timer));
  }, []);
  useEffect(() => {
    if (gone) undo.current?.focus();
  }, [gone]);
  useEffect(() => {
    if (!follow.current) return;
    tickBox(
      box.current?.querySelector(`[data-row="${follow.current}"]`),
    )?.focus();
    follow.current = null;
  });

  const lines = planner.lines ?? [];
  const jobs = lines.filter((line) => line.kind === 'JOB');
  const notes = lines.filter((line) => line.kind === 'NOTE');
  const open = jobs
    .filter((line) => !line.doneOn || leaving.includes(line.id))
    .sort(byDay);
  const done = jobs
    .filter((line) => line.doneOn && !leaving.includes(line.id))
    .sort((a, b) => (b.doneOn ?? '').localeCompare(a.doneOn ?? ''));
  const ofToday = jobs.filter((line) =>
    line.doneOn ? line.doneOn === today : !!line.day && line.day <= today,
  );
  const doneToday = ofToday.filter((line) => line.doneOn).length;
  const part = ofToday.length ? doneToday / ofToday.length : 0;
  const shown = showAll ? open : open.slice(0, SHOWN);

  async function add(kind: PlannerLine['kind']) {
    const words = text.trim();
    input.current?.focus();
    if (!words) return;
    const tomorrow = day === 'Tomorrow' ? shiftDays(today, 1) : null;
    setText('');
    setGone(null);
    const ok = await planner.add({
      id: crypto.randomUUID(),
      kind,
      text: words,
      day: kind === 'NOTE' ? null : day === 'Today' ? today : tomorrow,
      doneOn: null,
      createdAt: new Date().toISOString(),
    });
    if (ok) saved(kind === 'JOB' ? 'Job saved' : 'Note saved');
    // Not saved: the words come back, but never over newer ones.
    else setText((now) => now || words);
  }
  function tick(line: PlannerLine, ticked: boolean) {
    const stays = () =>
      setLeaving((before) => before.filter((id) => id !== line.id));
    setGone(null);
    clearTimeout(timers.current.get(line.id));
    if (!ticked) {
      if (!leaving.includes(line.id)) follow.current = line.id;
      stays();
      void planner.tick(line, null);
      return;
    }
    setLeaving((before) => [...before, line.id]);
    void planner.tick(line, today);
    const timer = setTimeout(() => {
      timers.current.delete(line.id);
      const row = box.current?.querySelector(`[data-row="${line.id}"]`);
      // The focus never falls off the page when its row moves away.
      if (
        row?.querySelector<HTMLInputElement>('input:checked') &&
        row.contains(document.activeElement)
      )
        tickBox(row.nextElementSibling ?? row.previousElementSibling)?.focus();
      stays();
    }, STAY_MS);
    timers.current.set(line.id, timer);
  }
  async function remove(line: PlannerLine) {
    const at = lines.indexOf(line);
    setGone({ line, at });
    if (await planner.remove(line, at)) return;
    setGone(null);
    input.current?.focus();
  }
  async function bringBack() {
    if (!gone) return;
    setGone(null);
    input.current?.focus();
    // Not saved: Undo is there again.
    if (!(await planner.bringBack(gone.line, gone.at))) setGone(gone);
  }
  async function keepEdit(line: PlannerLine) {
    if (!edit || dropped.current) return;
    const words = edit.text.trim();
    setEdit(null);
    if (!words || words === line.text) return;
    setGone(null);
    if (await planner.changeWords(line, words))
      saved(line.kind === 'JOB' ? 'Job saved' : 'Note saved');
  }
  const stop = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const words = (line: PlannerLine) =>
    edit?.id === line.id ? (
      <Input
        className="home-plan-edit"
        aria-label={`Change: ${line.text}`}
        autoFocus
        maxLength={LONGEST}
        value={edit.text}
        onChange={(event) => setEdit({ id: line.id, text: event.target.value })}
        onBlur={() => void keepEdit(line)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          stop(event);
          if (event.key === 'Escape') {
            dropped.current = true;
            setEdit(null);
          }
          // Leaving the box saves the words.
          input.current?.focus();
        }}
      />
    ) : (
      <button
        type="button"
        className="home-plan-text"
        title="Press to change the words"
        onClick={() => {
          dropped.current = false;
          setEdit({ id: line.id, text: line.text });
        }}
      >
        <span>{line.text}</span>
      </button>
    );
  const cross = (line: PlannerLine) => (
    <button
      type="button"
      className="home-plan-delete"
      aria-label={`Delete: ${line.text}`}
      title="Delete"
      onClick={() => void remove(line)}
    >
      <Icon name="trash" />
    </button>
  );
  const when = ({ day: planned, doneOn }: PlannerLine) => {
    if (doneOn)
      return doneOn === today ? null : (
        <span className="home-small">{shortDay(doneOn)}</span>
      );
    if (!planned || planned === today) return null;
    if (planned < today)
      return <StatusBadge tone="part">From {shortDay(planned)}</StatusBadge>;
    return (
      <span className="home-small">
        {planned === shiftDays(today, 1) ? 'Tomorrow' : shortDay(planned)}
      </span>
    );
  };
  const job = (line: PlannerLine) => (
    <li
      key={line.id}
      data-row={line.id}
      className={line.doneOn ? 'home-job home-job--done' : 'home-job'}
    >
      <input
        type="checkbox"
        className="home-tick"
        aria-label={`Done: ${line.text}`}
        checked={!!line.doneOn}
        onChange={(event) => tick(line, event.target.checked)}
      />
      {words(line)}
      {when(line)}
      {cross(line)}
    </li>
  );

  return (
    <section
      className="home-panel home-planner"
      aria-labelledby="home-plan-title"
      ref={box}
    >
      <div className="home-panel-heading">
        <h2 id="home-plan-title">Planner</h2>
        {planner.lines && (
          <span className="home-plan-count" aria-live="polite">
            {!ofToday.length
              ? 'No job for today'
              : part === 1
                ? 'All done for today'
                : `${doneToday} of ${ofToday.length} done today`}
            <svg
              className={part === 1 ? 'home-ring home-ring--full' : 'home-ring'}
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <circle
                className="home-ring-part"
                cx="12"
                cy="12"
                r="9"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 - part * 100}
              />
            </svg>
          </span>
        )}
      </div>
      <ErrorBanner
        message={
          planner.error && `Could not load the planner. ${planner.error}`
        }
      />
      {planner.error && (
        <Button onClick={planner.again}>Load planner again</Button>
      )}
      {!planner.lines && !planner.error && (
        <div className="home-wait" role="status">
          <span className="sr-only">Loading planner…</span>
          <i /> <i />
        </div>
      )}
      {planner.lines && (
        <>
          <div className="home-plan-add">
            <Input
              ref={input}
              aria-label="Write a job or a note"
              placeholder="Write a job, then press Enter"
              maxLength={LONGEST}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  stop(event);
                  // A held Enter adds one line, not many.
                  if (!event.repeat) void add(event.shiftKey ? 'NOTE' : 'JOB');
                } else if (event.key === 'Escape' && text) {
                  stop(event);
                  setText('');
                }
              }}
            />
            <div className="home-plan-tools">
              <div
                className="home-kind"
                role="group"
                aria-label="Day of the job"
              >
                {days.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={day === name}
                    onClick={() => {
                      setDay(name);
                      input.current?.focus();
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <span className="home-plan-buttons">
                <Button title="Shift + Enter" onClick={() => void add('NOTE')}>
                  Add note
                </Button>
                <Button title="Enter" onClick={() => void add('JOB')}>
                  Add job
                </Button>
              </span>
            </div>
          </div>
          {gone && (
            <p className="home-plan-gone">
              <span role="status">Deleted: {gone.line.text}</span>
              <button
                ref={undo}
                type="button"
                onClick={() => void bringBack()}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return;
                  stop(event);
                  setGone(null);
                  input.current?.focus();
                }}
              >
                Undo
              </button>
            </p>
          )}
          {open.length > 0 && (
            <ul className="home-jobs" aria-label="Jobs">
              {shown.map(job)}
            </ul>
          )}
          {!open.length && (
            <p className="home-empty">
              {jobs.length
                ? 'No job is left. Write the next one above.'
                : 'No job yet. Write your first one above, for example "Call the supplier".'}
            </p>
          )}
          {open.length > SHOWN && (
            <Button onClick={() => setShowAll(!showAll)}>
              {showAll
                ? 'Show fewer jobs'
                : `See ${countText(open.length - SHOWN, 'more job')}`}
            </Button>
          )}
          {notes.length > 0 && (
            <ul className="home-notes" aria-label="Notes">
              {notes.map((line) => (
                <li key={line.id} data-row={line.id} className="home-note">
                  {words(line)}
                  {cross(line)}
                </li>
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <>
              <button
                type="button"
                className="home-done-open"
                aria-expanded={showDone}
                title="Jobs done in the last 7 days"
                onClick={() => setShowDone(!showDone)}
              >
                <Icon name="chevron-down" />
                Done ({done.length})
              </button>
              {showDone && (
                <ul className="home-jobs" aria-label="Done jobs">
                  {done.map(job)}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
