"use client";

import { formatDate, localISODate } from "@/lib/dates";
import { Button, CalendarIcon, CheckIcon, Spinner } from "./ui";

export type DateMode = "today" | "other";

export function DateStep({
  mode,
  otherDate,
  parseStatus,
  onMode,
  onOtherDate,
  onBack,
  onContinue,
}: {
  mode: DateMode;
  otherDate: string;
  parseStatus: "loading" | "done" | "error" | "idle";
  onMode: (m: DateMode) => void;
  onOtherDate: (d: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const today = localISODate();
  const canContinue = mode === "today" || /^\d{4}-\d{2}-\d{2}$/.test(otherDate);

  const option = (m: DateMode, title: string, subtitle: string) => {
    const selected = mode === m;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={() => onMode(m)}
        className={`flex w-full items-center gap-4 rounded-2xl p-4 text-left ring-inset transition-all ${
          selected
            ? "bg-indigo-50 ring-2 ring-indigo-600 dark:bg-indigo-950/40"
            : "bg-white ring-1 ring-zinc-200 hover:ring-zinc-300 dark:bg-zinc-900 dark:ring-zinc-800"
        }`}
      >
        <span
          className={`grid size-6 shrink-0 place-items-center rounded-full ${
            selected ? "bg-indigo-600 text-white" : "ring-2 ring-inset ring-zinc-300 dark:ring-zinc-600"
          }`}
        >
          {selected && <CheckIcon className="size-4" />}
        </span>
        <span>
          <span className="block text-lg font-semibold">{title}</span>
          <span className="block text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</span>
        </span>
      </button>
    );
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Which day is this for?</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">The events will be added to this date.</p>
      </div>

      <div role="radiogroup" className="grid gap-3">
        {option("today", "Today", formatDate(today, { weekday: "long", month: "long", day: "numeric" }))}
        {option(
          "other",
          "Select other date",
          mode === "other" && otherDate ? formatDate(otherDate, { weekday: "long", month: "long", day: "numeric" }) : "Pick a day on the calendar",
        )}
        {mode === "other" && (
          <label className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
            <CalendarIcon className="size-5 text-zinc-500" />
            <span className="sr-only">Date</span>
            <input
              type="date"
              value={otherDate}
              onChange={(e) => onOtherDate(e.target.value)}
              className="min-h-10 flex-1 bg-transparent text-lg outline-none"
              autoFocus
            />
          </label>
        )}
      </div>

      <div className="mt-auto grid gap-3 pb-2">
        <p className="flex items-center justify-center gap-2 text-sm text-zinc-500 dark:text-zinc-400" aria-live="polite">
          {parseStatus === "loading" && (
            <>
              <Spinner className="size-4" /> Reading your schedule…
            </>
          )}
          {parseStatus === "done" && (
            <>
              <CheckIcon className="size-4 text-green-600" /> Schedule read
            </>
          )}
        </p>
        <Button onClick={onContinue} disabled={!canContinue}>
          Continue
        </Button>
        <Button variant="ghost" onClick={onBack}>
          Back to photo
        </Button>
      </div>
    </div>
  );
}
