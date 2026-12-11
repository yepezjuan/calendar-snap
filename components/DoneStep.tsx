"use client";

import { calendarDayUrl } from "@/lib/google";
import { formatDate } from "@/lib/dates";
import { Alert, Button, CheckIcon, ExternalIcon, Spinner } from "./ui";

export function DoneStep({
  count,
  date,
  undone,
  undoing,
  undoError,
  onUndo,
  onRestart,
}: {
  count: number;
  date: string;
  undone: boolean;
  undoing: boolean;
  undoError: string | null;
  onUndo: () => void;
  onRestart: () => void;
}) {
  const day = formatDate(date, { weekday: "long", month: "long", day: "numeric" });
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col items-center pt-8 text-center">
        <span
          className={`grid size-20 place-items-center rounded-full ${
            undone ? "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" : "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400"
          }`}
        >
          <CheckIcon className="size-10" />
        </span>
        <h1 className="mt-5 text-2xl font-bold tracking-tight">{undone ? "Events removed" : "You're all set"}</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {undone
            ? `The ${count} events were removed from ${day}.`
            : `${count} ${count === 1 ? "event was" : "events were"} added to ${day}.`}
        </p>
      </div>

      {undoError && <Alert tone="error">{undoError}</Alert>}

      <div className="mt-auto grid gap-3 pb-2">
        {!undone && (
          <a
            href={calendarDayUrl(date)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 font-semibold text-white hover:bg-indigo-500"
          >
            Open Google Calendar <ExternalIcon className="size-4" />
          </a>
        )}
        <Button variant={undone ? "primary" : "secondary"} onClick={onRestart}>
          Scan another schedule
        </Button>
        {!undone && (
          <Button variant="danger" onClick={onUndo} disabled={undoing}>
            {undoing ? <Spinner /> : null} Undo, remove these events
          </Button>
        )}
      </div>
    </div>
  );
}
