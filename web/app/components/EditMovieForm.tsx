"use client";

import { type FormEvent, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { loadMovieOmdbPoster, updateMovie } from "../actions";

export type EditableMovie = {
  id: string;
  title: string;
  year: number | null;
  director: string | null;
  mediaType: "MOVIE" | "TV_SERIES";
  omdbPoster?: string | null;
  editions: {
    id: string;
    format: string;
    barcode: string | null;
    coverUrl: string | null;
    seasonNumber: string | null;
    editionType: string;
    editionTitle: string | null;
    quantity: number;
    isBoxSet: boolean;
    collectionName: string | null;
    collection: {
      id: string;
      name: string;
      coverUrl: string | null;
    } | null;
  }[];
};

const fieldClassName =
  "mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-400 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20";

export default function EditMovieForm({
  movie,
  instanceId = movie.id,
  triggerClassName,
}: {
  movie: EditableMovie;
  instanceId?: string;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [mediaType, setMediaType] = useState(movie.mediaType);
  const [message, setMessage] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const omdbPoster = movie.omdbPoster ?? null;
  const [loadedOmdbPoster, setLoadedOmdbPoster] = useState(omdbPoster);
  const [posterLoadState, setPosterLoadState] = useState<"idle" | "loading" | "loaded" | "error">(
    omdbPoster ? "loaded" : "idle"
  );
  const [posterMessage, setPosterMessage] = useState("");
  const posterRequestStarted = useRef(false);
  const displayOmdbPoster = loadedOmdbPoster ?? omdbPoster;

  function requestOmdbPoster() {
    if (displayOmdbPoster || posterRequestStarted.current) return;

    posterRequestStarted.current = true;
    setPosterLoadState("loading");
    setPosterMessage("");
    loadMovieOmdbPoster(movie.id)
      .then((result) => {
        if (result.kind === "error") {
          posterRequestStarted.current = false;
          setPosterMessage(result.message);
          setPosterLoadState("error");
          return;
        }

        setLoadedOmdbPoster(result.poster);
        setPosterMessage(
          result.poster ? "" : "OMDb non ha fornito un poster per questo titolo."
        );
        setPosterLoadState("loaded");
      })
      .catch((error: unknown) => {
        console.error(`Could not load the OMDb poster for movie ${movie.id}.`, error);
        posterRequestStarted.current = false;
        setPosterMessage("Impossibile recuperare il poster OMDb.");
        setPosterLoadState("error");
      });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsPending(true);
    setMessage("");
    setIsSuccess(false);

    try {
      const result = await updateMovie(new FormData(event.currentTarget));
      if (result.kind === "error") {
        setMessage(result.message);
        return;
      }

      setMessage(`“${result.title}” aggiornato.`);
      setIsSuccess(true);
      router.refresh();
    } catch {
      setMessage("Modifica non riuscita. Controlla i dati e riprova.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={`Modifica ${movie.title}`}
        title={`Modifica ${movie.title}`}
        onClick={() => {
          setMediaType(movie.mediaType);
          setMessage("");
          setIsSuccess(false);
          requestOmdbPoster();
          setIsOpen(true);
        }}
        className={triggerClassName ?? "absolute right-2 top-2 z-10 rounded-full border border-slate-600/70 bg-slate-950/75 p-2 text-slate-300 opacity-80 transition hover:bg-slate-800 hover:text-white hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4"
        >
          <path d="m15 5 4 4" />
          <path d="M4 20h4l11-11a2.1 2.1 0 0 0-4-4L4 16v4Z" />
        </svg>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-3 sm:p-5">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`edit-movie-title-${instanceId}`}
            className="my-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl sm:p-8"
          >
            <header className="mb-6 flex items-start gap-4 border-b border-slate-700 pb-6">
              <div className="relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-lg bg-slate-800 shadow-lg sm:w-24">
                {displayOmdbPoster ? (
                  <Image
                    src={displayOmdbPoster}
                    alt={`Poster OMDb di ${movie.title}`}
                    fill
                    sizes="96px"
                    unoptimized
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center px-2 text-center text-xs text-slate-400">
                    {posterLoadState === "loading"
                      ? "Caricamento poster OMDb..."
                      : posterMessage || "Poster OMDb non disponibile"}
                  </div>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                <p className="text-sm text-slate-400">
                  Modifica · {mediaType === "TV_SERIES" ? "Serie TV" : "Film"}
                  {movie.year ? ` · ${movie.year}` : ""}
                </p>
                <h2 id={`edit-movie-title-${instanceId}`} className="mt-1 break-words text-2xl font-bold text-white sm:text-3xl">
                  {movie.title}
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Dati del titolo e delle edizioni fisiche
                </p>
              </div>
              <button
                type="button"
                aria-label="Chiudi modifica film"
                title="Chiudi"
                onClick={() => setIsOpen(false)}
                className="shrink-0 rounded-lg border border-slate-600 bg-slate-800 p-2 text-slate-200 transition hover:bg-slate-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="h-5 w-5"
                >
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </header>

            <form onSubmit={handleSubmit} className="space-y-6">
              <input type="hidden" name="movieId" value={movie.id} />
              <fieldset className="grid gap-4 rounded-xl border border-slate-700 bg-slate-800/40 p-4 sm:grid-cols-2 sm:p-5">
                <legend className="px-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Dati del film</legend>
                <label className="text-sm text-slate-200 sm:col-span-2">
                  Titolo *
                  <input
                    name="title"
                    type="text"
                    required
                    maxLength={200}
                    defaultValue={movie.title}
                    className={fieldClassName}
                  />
                </label>
                <label className="text-sm text-slate-200">
                  Tipo
                  <select
                    name="mediaType"
                    value={mediaType}
                    onChange={(event) => setMediaType(event.target.value as EditableMovie["mediaType"])}
                    className={fieldClassName}
                  >
                    <option value="MOVIE">Film</option>
                    <option value="TV_SERIES">Serie TV</option>
                  </select>
                </label>
                <label className="text-sm text-slate-200">
                  Anno
                  <input
                    name="year"
                    type="number"
                    min="1"
                    max="9999"
                    defaultValue={movie.year ?? ""}
                    className={fieldClassName}
                  />
                </label>
                <label className="text-sm text-slate-200 sm:col-span-2">
                  Regista
                  <input
                    name="director"
                    type="text"
                    maxLength={200}
                    defaultValue={movie.director ?? ""}
                    className={fieldClassName}
                  />
                </label>
              </fieldset>

              {movie.editions.map((edition, index) => (
                <fieldset key={edition.id} className="grid gap-4 rounded-xl border border-slate-700 bg-slate-800/40 p-4 sm:grid-cols-2 sm:p-5">
                  <legend className="px-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
                    Edizione {index + 1}{edition.collection ? ` · ${edition.collection.name}` : ""}
                  </legend>
                  <input type="hidden" name="editionId" value={edition.id} />
                  <label className="text-sm text-slate-200">
                    Formato
                    <select
                      name={`edition.${edition.id}.format`}
                      defaultValue={edition.format}
                      className={fieldClassName}
                    >
                      <option value="DVD">DVD</option>
                      <option value="BLURAY">Blu-ray</option>
                      <option value="UHD4K">4K UHD</option>
                      <option value="HDDVD">HD DVD</option>
                      <option value="VHS">VHS</option>
                      <option value="OTHER">Altro</option>
                    </select>
                  </label>
                  <label className="text-sm text-slate-200">
                    Barcode
                    <input
                      name={`edition.${edition.id}.barcode`}
                      type="text"
                      maxLength={64}
                      defaultValue={edition.barcode ?? ""}
                      className={fieldClassName}
                    />
                  </label>
                  <label className="text-sm text-slate-200">
                    Tipo edizione
                    <select
                      name={`edition.${edition.id}.editionType`}
                      defaultValue={edition.editionType}
                      className={fieldClassName}
                    >
                      <option value="STANDARD">Standard</option>
                      <option value="STEELBOOK">Steelbook</option>
                      <option value="COLLECTOR">Collector</option>
                      <option value="DIGIBOOK">Digibook</option>
                      <option value="LIMITED">Limited</option>
                      <option value="OTHER">Altro</option>
                    </select>
                  </label>
                  <label className="text-sm text-slate-200">
                    Quantità
                    <input
                      name={`edition.${edition.id}.quantity`}
                      type="number"
                      min="1"
                      defaultValue={edition.quantity}
                      className={fieldClassName}
                    />
                  </label>
                  <label className="text-sm text-slate-200 sm:col-span-2">
                    Titolo edizione
                    <input
                      name={`edition.${edition.id}.editionTitle`}
                      type="text"
                      maxLength={200}
                      defaultValue={edition.editionTitle ?? ""}
                      className={fieldClassName}
                    />
                  </label>
                  {mediaType === "TV_SERIES" && (
                    <label className="text-sm text-slate-200">
                      Stagione
                      <input
                        name={`edition.${edition.id}.seasonNumber`}
                        type="text"
                        maxLength={40}
                        defaultValue={edition.seasonNumber ?? ""}
                        className={fieldClassName}
                      />
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-sm text-slate-200 sm:col-span-2">
                    <input
                      name={`edition.${edition.id}.isBoxSet`}
                      type="checkbox"
                      defaultChecked={edition.isBoxSet}
                      className="h-4 w-4 accent-sky-500 focus:ring-2 focus:ring-sky-500/40"
                    />
                    Questa edizione è un cofanetto
                  </label>
                  <div className="grid gap-4 sm:col-span-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
                    <div className="relative aspect-[2/3] w-28 overflow-hidden rounded-lg bg-slate-800">
                      {edition.coverUrl ? (
                        <Image
                          src={edition.coverUrl}
                          alt={`Copertina dell'edizione ${index + 1} di ${movie.title}`}
                          fill
                          sizes="112px"
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center px-2 text-center text-xs text-slate-400">
                          Nessuna copertina
                        </div>
                      )}
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <label className="text-sm text-slate-200">
                        Copertina attuale (URL o /covers/...)
                        <input
                          name={`edition.${edition.id}.coverUrl`}
                          type="text"
                          defaultValue={edition.coverUrl ?? ""}
                          className={fieldClassName}
                          onChange={(event) => {
                            if (!event.currentTarget.value) return;
                            const file = event.currentTarget.form?.elements.namedItem(`edition.${edition.id}.coverFile`);
                            if (file instanceof HTMLInputElement) file.value = "";
                          }}
                        />
                      </label>
                      <label className="text-sm text-slate-200">
                        Sostituisci copertina
                        <input
                          name={`edition.${edition.id}.coverFile`}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className={`${fieldClassName} file:mr-3 file:rounded file:border-0 file:bg-slate-600 file:px-3 file:py-1 file:text-sm file:text-white`}
                          onChange={(event) => {
                            if (!event.currentTarget.files?.length) return;
                            const url = event.currentTarget.form?.elements.namedItem(`edition.${edition.id}.coverUrl`);
                            if (url instanceof HTMLInputElement) url.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </fieldset>
              ))}

              {movie.editions.length === 0 && (
                <p className="text-sm text-slate-300">
                  Questo film non ha edizioni fisiche associate.
                </p>
              )}

              {message && (
                <p
                  role={isSuccess ? "status" : "alert"}
                  className={isSuccess ? "text-sm text-emerald-300" : "text-sm text-red-300"}
                >
                  {message}
                </p>
              )}

              <div className="flex justify-end gap-3 border-t border-slate-700 pt-5">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-400 disabled:cursor-wait disabled:opacity-60"
                >
                  {isPending ? "Salvataggio..." : "Salva modifiche"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}