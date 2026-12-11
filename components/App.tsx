"use client";

import { useEffect, useRef, useState } from "react";
import type { PreparedImage } from "@/lib/image";
import { localISODate, newId } from "@/lib/dates";
import {
  AddEventsError,
  createEvents,
  deleteEvents,
  DeleteEventsError,
  googleClientId,
  hasValidToken,
  loadGoogleScript,
  type CreatedEvent,
} from "@/lib/google";
import type { Block, ParseResult } from "@/lib/schedule";
import { PhotoStep } from "./PhotoStep";
import { DateStep, type DateMode } from "./DateStep";
import { ReviewStep } from "./ReviewStep";
import { DoneStep } from "./DoneStep";
import { StepHeader } from "./ui";

type Step = "photo" | "date" | "review" | "done";
const STEP_INDEX: Record<Step, number> = { photo: 0, date: 1, review: 2, done: 3 };

type ParseState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; result: ParseResult }
  | { status: "error"; error: string };

function events(n: number): string {
  return `${n} ${n === 1 ? "event" : "events"}`;
}

function withIds(result: ParseResult, index: number): Block[] {
  return (result.schedules[index]?.blocks ?? []).map((b) => ({ ...b, id: newId() }));
}

export default function App({ sampleMode = false }: { sampleMode?: boolean }) {
  const [step, setStep] = useState<Step>("photo");
  const [image, setImage] = useState<PreparedImage | null>(null);
  const [parse, setParse] = useState<ParseState>({ status: "idle" });
  const [dateMode, setDateMode] = useState<DateMode>("today");
  const [otherDate, setOtherDate] = useState("");
  const [scheduleIndex, setScheduleIndex] = useState(0);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [includePassing, setIncludePassing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addProgress, setAddProgress] = useState<{ done: number; total: number } | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [addInfo, setAddInfo] = useState<string | null>(null);
  // Events left in the calendar by a failed add that couldn't be rolled back on its own.
  const [leftover, setLeftover] = useState<CreatedEvent[]>([]);
  const [cleaning, setCleaning] = useState(false);
  const [created, setCreated] = useState<CreatedEvent[]>([]);
  const [addedCount, setAddedCount] = useState(0);
  const [undoing, setUndoing] = useState(false);
  const [undone, setUndone] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const date = dateMode === "today" ? localISODate() : otherDate;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  // Preload Google sign-in so the popup opens right away on tap.
  useEffect(() => {
    if (step === "review" && googleClientId()) loadGoogleScript().catch(() => {});
  }, [step]);

  async function startParse(img: PreparedImage) {
    requestRef.current?.abort();
    const ctrl = new AbortController();
    requestRef.current = ctrl;
    setParse({ status: "loading" });
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: img.base64, mediaType: img.mediaType }),
        signal: ctrl.signal,
      });
      const json = await res.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (!res.ok || !json) {
        setParse({ status: "error", error: json?.error ?? "Something went wrong reading the photo." });
        return;
      }
      const result = json as ParseResult;
      setParse({ status: "done", result });
      setScheduleIndex(0);
      setBlocks(withIds(result, 0));
    } catch (err) {
      if (ctrl.signal.aborted) return;
      console.error(err);
      setParse({ status: "error", error: "Couldn't reach the server. Check your connection and try again." });
    }
  }

  function acceptPhoto() {
    if (!image) return;
    startParse(image);
    setStep("date");
  }

  function chooseSchedule(i: number) {
    if (parse.status !== "done") return;
    setScheduleIndex(i);
    setBlocks(withIds(parse.result, i));
  }

  async function addToCalendar() {
    const toAdd = blocks.filter((b) => includePassing || b.kind !== "passing");
    setAddError(null);
    setAddInfo(null);
    setAdding(true);
    setAddProgress(null);
    try {
      const added = await createEvents(toAdd, date, newId(), (done, total) => setAddProgress({ done, total }));
      setCreated(added);
      setAddedCount(added.length);
      setUndone(false);
      setUndoError(null);
      setStep("done");
    } catch (err) {
      if (!(err instanceof AddEventsError) || err.created.length === 0) {
        setAddError(err instanceof Error ? err.message : "Couldn't add events.");
        return;
      }

      // Some events were added before it failed. Roll them back so the calendar isn't half-filled.
      let remaining = err.created;
      if (hasValidToken()) {
        // Only safe without a tap: a new Google sign-in popup would be blocked here.
        try {
          await deleteEvents(remaining);
          setAddError(
            `Google Calendar only accepted ${err.created.length} of ${err.total} events, so they were removed again ` +
              "and nothing was added. Try again.",
          );
          return;
        } catch (delErr) {
          if (delErr instanceof DeleteEventsError) remaining = delErr.remaining;
        }
      }

      const why = err.authExpired
        ? "Your Google sign-in expired partway through."
        : `Google Calendar only accepted ${err.created.length} of ${err.total} events.`;
      const n = remaining.length;
      setLeftover(remaining);
      setAddError(`${why} ${events(n)} from this try ${n === 1 ? "is" : "are"} still in your calendar.`);
    } finally {
      setAdding(false);
      setAddProgress(null);
    }
  }

  /** Called from a tap, so Google sign-in can reopen if it expired. */
  async function removeLeftover() {
    setCleaning(true);
    try {
      await deleteEvents(leftover);
      setLeftover([]);
      setAddError(null);
      setAddInfo("Removed. Nothing from that try is left in your calendar, so you can add the events again.");
    } catch (err) {
      if (err instanceof DeleteEventsError) {
        setLeftover(err.remaining);
        setAddError(
          `Couldn't remove ${events(err.remaining.length)}. Try again, or delete ${
            err.remaining.length === 1 ? "it" : "them"
          } in Google Calendar.`,
        );
      } else {
        setAddError(err instanceof Error ? err.message : "Couldn't remove the events.");
      }
    } finally {
      setCleaning(false);
    }
  }

  function keepLeftover() {
    const n = leftover.length;
    setLeftover([]);
    setAddError(null);
    setAddInfo(
      `Kept ${events(n)} in your calendar. Adding again will create ${n === 1 ? "a duplicate" : "duplicates"} of ${
        n === 1 ? "it" : "them"
      }.`,
    );
  }

  async function undo() {
    setUndoing(true);
    setUndoError(null);
    try {
      await deleteEvents(created);
      setCreated([]);
      setUndone(true);
    } catch (err) {
      if (err instanceof DeleteEventsError) {
        // Next tap on Undo only retries what's still there.
        setCreated(err.remaining);
        setUndoError(
          `${events(err.remaining.length)} couldn't be removed. Tap Undo to try again, or delete ${
            err.remaining.length === 1 ? "it" : "them"
          } in Google Calendar.`,
        );
      } else {
        setUndoError(err instanceof Error ? err.message : "Couldn't remove the events.");
      }
    } finally {
      setUndoing(false);
    }
  }

  function restart() {
    requestRef.current?.abort();
    if (image) URL.revokeObjectURL(image.previewUrl);
    setImage(null);
    setParse({ status: "idle" });
    setBlocks([]);
    setScheduleIndex(0);
    setCreated([]);
    setAddedCount(0);
    setUndone(false);
    setAddError(null);
    setAddInfo(null);
    setLeftover([]);
    setDateMode("today");
    setOtherDate("");
    setStep("photo");
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <StepHeader step={STEP_INDEX[step]} />
      {sampleMode && (
        <div role="status" className="bg-amber-400 px-4 py-2 text-center text-sm font-semibold text-amber-950">
          Sample mode: photos aren&apos;t read. Every scan shows the same made-up schedule.
        </div>
      )}
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6">
        {step === "photo" && (
          <PhotoStep
            image={image}
            onImage={(img) => {
              if (image) URL.revokeObjectURL(image.previewUrl);
              setImage(img);
            }}
            onAccept={acceptPhoto}
          />
        )}
        {step === "date" && (
          <DateStep
            mode={dateMode}
            otherDate={otherDate}
            parseStatus={parse.status}
            onMode={setDateMode}
            onOtherDate={setOtherDate}
            onBack={() => setStep("photo")}
            onContinue={() => setStep("review")}
          />
        )}
        {step === "review" && (
          <ReviewStep
            status={parse.status}
            error={parse.status === "error" ? parse.error : null}
            result={parse.status === "done" ? parse.result : null}
            scheduleIndex={scheduleIndex}
            onSchedule={chooseSchedule}
            blocks={blocks}
            onBlocks={setBlocks}
            includePassing={includePassing}
            onIncludePassing={setIncludePassing}
            date={date}
            onChangeDate={() => setStep("date")}
            onRetry={() => image && startParse(image)}
            onRetake={() => {
              setImage(null);
              setStep("photo");
            }}
            onAdd={addToCalendar}
            adding={adding}
            addProgress={addProgress}
            addError={addError}
            addInfo={addInfo}
            leftoverCount={leftover.length}
            cleaning={cleaning}
            onRemoveLeftover={removeLeftover}
            onKeepLeftover={keepLeftover}
          />
        )}
        {step === "done" && (
          <DoneStep
            count={addedCount}
            date={date}
            undone={undone}
            undoing={undoing}
            undoError={undoError}
            onUndo={undo}
            onRestart={restart}
          />
        )}
      </main>
    </div>
  );
}
