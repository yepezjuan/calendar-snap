"use client";

import { useRef, useState } from "react";
import { prepareImage, type PreparedImage } from "@/lib/image";
import { Alert, Button, CameraIcon, ImageIcon, Spinner } from "./ui";

export function PhotoStep({
  image,
  onImage,
  onAccept,
}: {
  image: PreparedImage | null;
  onImage: (img: PreparedImage | null) => void;
  onAccept: () => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onImage(await prepareImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open that photo.");
    } finally {
      setBusy(false);
    }
  }

  const inputs = (
    <>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
      <input ref={libraryRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </>
  );

  if (image) {
    return (
      <div className="flex flex-1 flex-col gap-4">
        {inputs}
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Use this photo?</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">Make sure every time is in the picture and readable.</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.previewUrl}
          alt="Your schedule photo"
          className="max-h-[55vh] w-full rounded-2xl bg-zinc-100 object-contain ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800"
        />
        <div className="mt-auto grid gap-3 pb-2">
          <Button onClick={onAccept}>Use this photo</Button>
          <Button variant="secondary" onClick={() => cameraRef.current?.click()} disabled={busy}>
            {busy ? <Spinner /> : <CameraIcon />} Retake
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      {inputs}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Snap your schedule</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Take a photo of the bell schedule and we&apos;ll turn it into Google Calendar events.
        </p>
      </div>

      <button
        type="button"
        onClick={() => cameraRef.current?.click()}
        disabled={busy}
        className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 text-zinc-600 transition-colors hover:border-indigo-400 hover:bg-indigo-50/50 active:bg-indigo-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/30"
      >
        {busy ? (
          <>
            <Spinner className="size-8 text-indigo-600" />
            <span className="font-medium">Preparing photo…</span>
          </>
        ) : (
          <>
            <span className="grid size-16 place-items-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/30">
              <CameraIcon className="size-8" />
            </span>
            <span className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Take photo</span>
            <span className="text-sm">Opens your camera</span>
          </>
        )}
      </button>

      <Button variant="secondary" onClick={() => libraryRef.current?.click()} disabled={busy}>
        <ImageIcon /> Choose from photos
      </Button>

      {error && <Alert tone="error">{error}</Alert>}

      <ul className="mt-auto space-y-1.5 pb-2 text-sm text-zinc-500 dark:text-zinc-400">
        <li>• Lay the paper flat in good light</li>
        <li>• Fill the frame with the schedule</li>
        <li>• Several schedules on one sheet? That&apos;s fine, you&apos;ll pick one</li>
      </ul>
    </div>
  );
}
