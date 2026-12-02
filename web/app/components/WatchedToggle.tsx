"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setMovieWatched } from "../actions";

export default function WatchedToggle({
  movieId,
  title,
  watched,
  showLabel = false,
  className,
}: {
  movieId: string;
  title: string;
  watched: boolean;
  showLabel?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [isWatched, setIsWatched] = useOptimistic(watched);
  const [errorMessage, setErrorMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const actionLabel = isWatched
    ? `Segna ${title} come non visto`
    : `Segna ${title} come visto`;

  function toggleWatched() {
    const nextWatched = !isWatched;
    setErrorMessage("");

    startTransition(async () => {
      setIsWatched(nextWatched);
      try {
        const result = await setMovieWatched(movieId, nextWatched);
        if (result.kind === "error") {
          setErrorMessage(result.message);
          return;
        }

        router.refresh();
      } catch (error) {
        console.error(`Could not toggle watched status for movie ${movieId}.`, error);
        setErrorMessage("Impossibile aggiornare lo stato di visione. Riprova.");
      }
    });
  }

  return (
    <div className={`relative inline-flex ${className ?? ""}`}>
      <button
        type="button"
        aria-label={actionLabel}
        aria-pressed={isWatched}
        title={actionLabel}
        disabled={isPending}
        onClick={toggleWatched}
        className={`inline-flex items-center justify-center gap-2 rounded-full border bg-slate-950/85 shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-wait disabled:opacity-60 ${
          showLabel ? "min-h-9 rounded-lg px-3 py-1.5 text-sm" : "h-8 w-8"
        } ${
          isWatched
            ? "border-emerald-500/70 text-emerald-400 hover:border-emerald-400 hover:text-emerald-300"
            : "border-slate-600/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4 shrink-0"
        >
          <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
          <circle cx="12" cy="12" r="2.5" />
          {!isWatched && <path d="m4 4 16 16" strokeWidth="2.2" />}
        </svg>
        {showLabel && <span>{isWatched ? "Visto" : "Da vedere"}</span>}
      </button>
      {errorMessage && (
        <span
          role="alert"
          className="absolute left-0 top-full z-30 mt-1 w-max max-w-56 rounded bg-red-950 px-2 py-1 text-xs text-red-200 shadow-lg"
        >
          {errorMessage}
        </span>
      )}
    </div>
  );
}
