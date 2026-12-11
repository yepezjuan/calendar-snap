"use client";

import { formatDate, newId } from "@/lib/dates";
import {
  BLOCK_KINDS,
  formatTime,
  fromMinutes,
  KIND_LABEL,
  KIND_SWATCH,
  toMinutes,
  type Block,
  type BlockKind,
  type ParseResult,
} from "@/lib/schedule";
import { AlertIcon, Alert, Button, ChevronLeftIcon, PlusIcon, Spinner, XIcon } from "./ui";

export function blockIsValid(b: Block): boolean {
  const s = toMinutes(b.start);
  const e = toMinutes(b.end);
  return s !== null && e !== null && e > s && b.title.trim().length > 0;
}

export function ReviewStep({
  status,
  error,
  result,
  scheduleIndex,
  onSchedule,
  blocks,
  onBlocks,
  includePassing,
  onIncludePassing,
  date,
  onChangeDate,
  onRetry,
  onRetake,
  onAdd,
  adding,
  addProgress,
  addError,
  addInfo,
  leftoverCount,
  cleaning,
  onRemoveLeftover,
  onKeepLeftover,
}: {
  status: "loading" | "done" | "error" | "idle";
  error: string | null;
  result: ParseResult | null;
  scheduleIndex: number;
  onSchedule: (i: number) => void;
  blocks: Block[];
  onBlocks: (b: Block[]) => void;
  includePassing: boolean;
  onIncludePassing: (v: boolean) => void;
  date: string;
  onChangeDate: () => void;
  onRetry: () => void;
  onRetake: () => void;
  onAdd: () => void;
  adding: boolean;
  addProgress: { done: number; total: number } | null;
  addError: string | null;
  addInfo: string | null;
  /** Events from a failed add that are still in the calendar. Adding is blocked until they're handled. */
  leftoverCount: number;
  cleaning: boolean;
  onRemoveLeftover: () => void;
  onKeepLeftover: () => void;
}) {
  const header = (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Review your day</h1>
      <button
        type="button"
        onClick={onChangeDate}
        className="mt-1 inline-flex items-center gap-1 text-zinc-600 hover:text-indigo-600 dark:text-zinc-400"
      >
        <ChevronLeftIcon className="size-4" />
        {formatDate(date, { weekday: "long", month: "long", day: "numeric" })}
        <span className="text-indigo-600 dark:text-indigo-400">· Change</span>
      </button>
    </div>
  );

  if (status === "loading" || status === "idle") {
    return (
      <div className="flex flex-1 flex-col gap-5">
        {header}
        <p className="flex items-center gap-2 font-medium text-indigo-700 dark:text-indigo-300" aria-live="polite">
          <Spinner /> Reading your schedule…
        </p>
        <div className="space-y-2.5" aria-hidden>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />
          ))}
        </div>
      </div>
    );
  }

  if (status === "error" || !result) {
    return (
      <div className="flex flex-1 flex-col gap-5">
        {header}
        <Alert tone="error">{error ?? "Something went wrong reading the photo."}</Alert>
        <div className="mt-auto grid gap-3 pb-2">
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="secondary" onClick={onRetake}>
            Retake photo
          </Button>
        </div>
      </div>
    );
  }

  if (result.schedules.length === 0) {
    return (
      <div className="flex flex-1 flex-col gap-5">
        {header}
        <Alert tone="warn">
          <p className="font-semibold">No schedule found in this photo.</p>
          {result.notes && <p className="mt-1">{result.notes}</p>}
        </Alert>
        <div className="mt-auto grid gap-3 pb-2">
          <Button onClick={onRetake}>Retake photo</Button>
        </div>
      </div>
    );
  }

  const passingCount = blocks.filter((b) => b.kind === "passing").length;
  const toAdd = blocks.filter((b) => includePassing || b.kind !== "passing");
  const invalid = toAdd.some((b) => !blockIsValid(b));
  const uncertain = blocks.filter((b) => !b.confident).length;

  const update = (id: string, patch: Partial<Block>) =>
    onBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch, confident: true } : b)));
  const remove = (id: string) => onBlocks(blocks.filter((b) => b.id !== id));
  const addBlock = () => {
    const last = blocks[blocks.length - 1];
    const start = last ? toMinutes(last.end) ?? 480 : 480;
    const end = Math.min(start + 50, 23 * 60 + 59);
    onBlocks([
      ...blocks,
      { id: newId(), title: "New block", start: fromMinutes(start), end: fromMinutes(end), kind: "other", inferred: false, confident: true },
    ]);
  };

  return (
    <div className="flex flex-1 flex-col gap-4 pb-28">
      {header}

      {result.schedules.length > 1 && (
        <div>
          <p className="mb-2 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            This sheet has {result.schedules.length} schedules. Which one applies?
          </p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {result.schedules.map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onSchedule(i)}
                aria-pressed={i === scheduleIndex}
                className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${
                  i === scheduleIndex
                    ? "bg-indigo-600 text-white"
                    : "bg-white text-zinc-700 ring-1 ring-inset ring-zinc-300 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {result.notes && <Alert tone="info">{result.notes}</Alert>}
      {uncertain > 0 && (
        <Alert tone="warn">
          {uncertain === 1 ? "1 block was" : `${uncertain} blocks were`} hard to read. Check the highlighted ones.
        </Alert>
      )}

      {passingCount > 0 && (
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-white px-4 py-3 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
          <span>
            <span className="block font-semibold">Add passing periods</span>
            <span className="block text-sm text-zinc-500 dark:text-zinc-400">
              {passingCount} found · {includePassing ? "will be added" : "shown here, not added"}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={includePassing}
            onChange={(e) => onIncludePassing(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="relative h-7 w-12 shrink-0 rounded-full bg-zinc-300 transition-colors peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-400 dark:bg-zinc-700 after:absolute after:left-0.5 after:top-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
          />
        </label>
      )}

      <ul className="space-y-2">
        {blocks.map((b) =>
          b.kind === "passing" ? (
            <PassingRow key={b.id} block={b} included={includePassing} onRemove={() => remove(b.id)} />
          ) : (
            <BlockRow key={b.id} block={b} onChange={(p) => update(b.id, p)} onRemove={() => remove(b.id)} />
          ),
        )}
      </ul>

      <Button variant="ghost" onClick={addBlock} className="self-start">
        <PlusIcon /> Add a block
      </Button>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto grid max-w-xl gap-2 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {addError && <Alert tone="error">{addError}</Alert>}
          {addInfo && !addError && <Alert tone="info">{addInfo}</Alert>}
          {invalid && !addError && leftoverCount === 0 && (
            <p className="text-center text-sm text-red-600 dark:text-red-400">Fix the highlighted times before adding.</p>
          )}
          {leftoverCount > 0 ? (
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Button onClick={onRemoveLeftover} disabled={cleaning}>
                {cleaning ? (
                  <>
                    <Spinner /> Removing…
                  </>
                ) : (
                  <>
                    Remove {leftoverCount === 1 ? "that event" : `those ${leftoverCount} events`}
                  </>
                )}
              </Button>
              <Button variant="secondary" onClick={onKeepLeftover} disabled={cleaning}>
                Keep
              </Button>
            </div>
          ) : (
          <Button onClick={onAdd} disabled={adding || invalid || toAdd.length === 0}>
            {adding ? (
              <>
                <Spinner />
                {addProgress ? `Adding ${addProgress.done} of ${addProgress.total}…` : "Connecting to Google…"}
              </>
            ) : (
              <>Add {toAdd.length} {toAdd.length === 1 ? "event" : "events"} to Google Calendar</>
            )}
          </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function PassingRow({ block, included, onRemove }: { block: Block; included: boolean; onRemove: () => void }) {
  const mins = (toMinutes(block.end) ?? 0) - (toMinutes(block.start) ?? 0);
  return (
    <li
      className={`flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm ${
        included ? "bg-zinc-100 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300" : "text-zinc-400 dark:text-zinc-500"
      }`}
    >
      <span className="h-4 w-1 rounded-full" style={{ background: KIND_SWATCH.passing, opacity: included ? 1 : 0.4 }} />
      <span className="flex-1" title={block.inferred ? "Not printed on the sheet; found as a gap between blocks" : undefined}>
        Passing · {mins} min
      </span>
      <span className="tabular-nums">{formatTime(block.start)}</span>
      <button type="button" onClick={onRemove} className="rounded p-1 hover:bg-zinc-200 dark:hover:bg-zinc-800" aria-label="Remove passing period">
        <XIcon className="size-4" />
      </button>
    </li>
  );
}

function BlockRow({ block, onChange, onRemove }: { block: Block; onChange: (p: Partial<Block>) => void; onRemove: () => void }) {
  const valid = blockIsValid(block);
  const ring = !valid
    ? "ring-2 ring-red-500"
    : !block.confident
      ? "ring-2 ring-amber-400"
      : "ring-1 ring-zinc-200 dark:ring-zinc-800";
  const field =
    "rounded-lg bg-zinc-50 px-2 py-1.5 outline-none ring-1 ring-inset ring-transparent focus:bg-white focus:ring-indigo-500 dark:bg-zinc-800/60 dark:focus:bg-zinc-900";

  return (
    <li className={`relative overflow-hidden rounded-xl bg-white pl-4 dark:bg-zinc-900 ${ring}`}>
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: KIND_SWATCH[block.kind] }} />
      <div className="flex items-start gap-2 p-3 pl-1">
        <div className="min-w-0 flex-1 space-y-2">
          {!block.confident && (
            <p className="flex items-center gap-1 px-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <AlertIcon className="size-3.5" /> Hard to read, check this one
            </p>
          )}
          <div className="flex items-center gap-2">
            <input
              value={block.title}
              onChange={(e) => onChange({ title: e.target.value })}
              aria-label="Title"
              className={`${field} min-w-0 flex-1 font-semibold`}
            />
            <select
              value={block.kind}
              onChange={(e) => onChange({ kind: e.target.value as BlockKind })}
              aria-label="Type"
              className={`${field} w-28 shrink-0 text-sm text-zinc-600 dark:text-zinc-300`}
            >
              {BLOCK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
            <input type="time" value={block.start} onChange={(e) => onChange({ start: e.target.value })} aria-label="Start time" className={`${field} min-w-0 tabular-nums max-sm:[&::-webkit-calendar-picker-indicator]:hidden`} />
            <span className="text-zinc-400">–</span>
            <input type="time" value={block.end} onChange={(e) => onChange({ end: e.target.value })} aria-label="End time" className={`${field} min-w-0 tabular-nums max-sm:[&::-webkit-calendar-picker-indicator]:hidden`} />
          </div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-red-600 dark:hover:bg-zinc-800"
          aria-label={`Remove ${block.title}`}
        >
          <XIcon />
        </button>
      </div>
    </li>
  );
}
