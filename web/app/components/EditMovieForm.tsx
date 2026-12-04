"use client";

import { type FormEvent, type ReactNode, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { loadMovieOmdbDetails, updateMovie } from "../actions";
import type { OmdbDetails } from "@/lib/omdb";
import WatchedToggle from "./WatchedToggle";

export type EditableMovie = {
  id: string;
  title: string;
  year: number | null;
  director: string | null;
  mediaType: "MOVIE" | "TV_SERIES";
  imdbId?: string | null;
  watched?: boolean;
  omdbPoster?: string | null;
  editions: {
    id: string;
    format: string;
    barcode: string | null;
    coverUrl: string | null;
    seasonNumber: string | null;
    editionType: string;
    editionTitle: string | null;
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

const formatLabels: Record<string, string> = {
  DVD: "DVD",
  BLURAY: "Blu-ray",
  UHD4K: "4K UHD",
  HDDVD: "HD DVD",
  VHS: "VHS",
  OTHER: "Altro",
};

const editionTypeLabels: Record<string, string> = {
  STANDARD: "Standard",
  STEELBOOK: "Steelbook",
  COLLECTOR: "Collector",
  DIGIBOOK: "Digibook",
  LIMITED: "Limited",
  OTHER: "Altro",
};

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</h3>
      <div className="mt-1 text-sm text-slate-100">{children}</div>
    </section>
  );
}

function OmdbValue({ value }: { value: string | null | undefined }) {
  return value ?? <span className="text-slate-400">Non disponibile</span>;
}

function PhysicalEditionDetails({
  movie,
  onOpenCollection,
  dialogZIndex,
}: {
  movie: EditableMovie;
  onOpenCollection: (collectionId: string, dialogZIndex?: number) => void;
  dialogZIndex: number;
}) {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-700 bg-slate-800/40 p-4 sm:p-5">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-400">Dati del film</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <DetailField label="Tipo">{movie.mediaType === "TV_SERIES" ? "Serie TV" : "Film"}</DetailField>
          <DetailField label="Anno"><OmdbValue value={movie.year?.toString()} /></DetailField>
          <div className="sm:col-span-2">
            <DetailField label="Regista"><OmdbValue value={movie.director} /></DetailField>
          </div>
        </div>
      </section>

      {movie.editions.length === 0 ? (
        <p className="text-sm text-slate-300">Questo film non ha edizioni fisiche associate.</p>
      ) : movie.editions.map((edition, index) => (
        <section key={edition.id} className="rounded-xl border border-slate-700 bg-slate-800/40 p-4 sm:p-5">
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-400">
            Edizione {index + 1}{edition.collection?.name ? ` · ${edition.collection.name}` : ""}
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <DetailField label="Copertina">
                {edition.coverUrl ? (
                  <div className="mt-2 flex flex-wrap items-start gap-3">
                    <div className="relative aspect-[2/3] w-24 overflow-hidden rounded-lg bg-slate-800">
                      <Image
                        src={edition.coverUrl}
                        alt={`Copertina dell'edizione ${index + 1} di ${movie.title}`}
                        fill
                        sizes="96px"
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                  </div>
                ) : "Nessuna copertina"}
              </DetailField>
            </div>
            <DetailField label="Formato">{formatLabels[edition.format] ?? edition.format}</DetailField>
            <DetailField label="Barcode"><OmdbValue value={edition.barcode} /></DetailField>
            <DetailField label="Tipo edizione">{editionTypeLabels[edition.editionType] ?? edition.editionType}</DetailField>
            <div className="sm:col-span-2">
              <DetailField label="Titolo edizione"><OmdbValue value={edition.editionTitle} /></DetailField>
            </div>
            {movie.mediaType === "TV_SERIES" && (
              <DetailField label="Stagione"><OmdbValue value={edition.seasonNumber} /></DetailField>
            )}
            {edition.collection && (
              <div className="sm:col-span-2">
                <DetailField label="Collection">
                  <button
                    type="button"
                    onClick={() => onOpenCollection(edition.collection!.id, dialogZIndex + 10)}
                    aria-label={`Apri il cofanetto ${edition.collection.name}`}
                    className="text-left text-sky-300 underline decoration-slate-500 underline-offset-4 transition hover:text-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                  >
                    {edition.collection.name}
                  </button>
                </DetailField>
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function OmdbDetailsPanel({
  details,
  loading,
  message,
}: {
  details: OmdbDetails | null;
  loading: boolean;
  message: string;
}) {
  if (loading) {
    return <p role="status" className="py-8 text-center text-sm text-slate-300">Caricamento dei dati OMDb...</p>;
  }

  if (!details) {
    return <p className="py-8 text-center text-sm text-slate-300">{message || "Dettagli OMDb non disponibili."}</p>;
  }

  const ratings = [
    ...(details.rating ? [{ source: "IMDb", value: `${details.rating}/10`, votes: details.votes }] : []),
    ...(details.metascore ? [{ source: "Metascore", value: `${details.metascore}/100`, votes: null }] : []),
    ...details.ratings
      .filter(({ source }) => source !== "Internet Movie Database" && source !== "Metacritic")
      .map((rating) => ({ ...rating, votes: null })),
  ];

  return (
    <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
      <DetailField label="Anno"><OmdbValue value={details.year} /></DetailField>
      <DetailField label="Tipo di titolo"><OmdbValue value={details.type} /></DetailField>
      <DetailField label="Classificazione età"><OmdbValue value={details.rated} /></DetailField>
      <DetailField label="Data di uscita"><OmdbValue value={details.released} /></DetailField>
      <DetailField label="Durata"><OmdbValue value={details.runtime} /></DetailField>
      <DetailField label="Paese"><OmdbValue value={details.country} /></DetailField>
      <DetailField label="Genere"><OmdbValue value={details.genres} /></DetailField>
      <DetailField label="Regia"><OmdbValue value={details.director} /></DetailField>
      <DetailField label="Sceneggiatura"><OmdbValue value={details.writers} /></DetailField>
      <div className="sm:col-span-2">
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Valutazioni</h3>
          {ratings.length > 0 ? (
            <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ratings.map(({ source, value, votes }) => (
                <li key={source} className="rounded-lg border border-slate-700 bg-slate-800 p-4">
                  <p className="text-sm font-medium text-slate-300">{source}</p>
                  <p className="mt-1 text-2xl font-bold text-white">{value}</p>
                  {votes && <p className="mt-1 text-xs text-slate-400">{votes} voti</p>}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-slate-400">Nessuna valutazione disponibile</p>}
        </section>
      </div>
      <div className="sm:col-span-2">
        <DetailField label="Trama">
          {details.plot ?? <span className="text-slate-400">{message || "Non disponibile"}</span>}
        </DetailField>
        <p className="mt-2 text-xs text-slate-500">Dati forniti da OMDb.</p>
      </div>
      <div className="sm:col-span-2">
        <DetailField label="Cast"><OmdbValue value={details.cast} /></DetailField>
      </div>
    </div>
  );
}

export default function EditMovieForm({
  movie,
  instanceId = movie.id,
  trigger,
  onOpenCollection,
  availableCollections,
  dialogZIndex = 60,
}: {
  movie: EditableMovie;
  instanceId?: string;
  trigger?: (onOpen: () => void) => ReactNode;
  onOpenCollection: (collectionId: string, dialogZIndex?: number) => void;
  availableCollections: { id: string; name: string }[];
  dialogZIndex?: number;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"edition" | "omdb">("edition");
  const [isEditing, setIsEditing] = useState(false);
  const [mediaType, setMediaType] = useState(movie.mediaType);
  const [message, setMessage] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [omdbDetails, setOmdbDetails] = useState<OmdbDetails | null>(null);
  const [omdbLoadState, setOmdbLoadState] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [omdbMessage, setOmdbMessage] = useState("");
  const omdbRequestStarted = useRef(false);
  const displayOmdbPoster = omdbDetails?.poster ?? movie.omdbPoster ?? null;

  function requestOmdbDetails() {
    if (omdbDetails || omdbRequestStarted.current || omdbLoadState === "loaded") return;
    if (!movie.imdbId) {
      setOmdbMessage("Dettagli non disponibili senza IMDb ID.");
      setOmdbLoadState("error");
      return;
    }

    omdbRequestStarted.current = true;
    setOmdbLoadState("loading");
    setOmdbMessage("");
    loadMovieOmdbDetails(movie.id)
      .then((result) => {
        if (result.kind === "error") {
          omdbRequestStarted.current = false;
          setOmdbMessage(result.message);
          setOmdbLoadState("error");
          return;
        }

        setOmdbDetails(result.details);
        setOmdbMessage("");
        setOmdbLoadState("loaded");
      })
      .catch((error: unknown) => {
        console.error(`Could not load OMDb details for movie ${movie.id}.`, error);
        omdbRequestStarted.current = false;
        setOmdbMessage("Impossibile recuperare i dettagli OMDb.");
        setOmdbLoadState("error");
      });
  }

  function openDetails() {
    setMediaType(movie.mediaType);
    setActiveTab("edition");
    setIsEditing(false);
    setMessage("");
    setIsSuccess(false);
    requestOmdbDetails();
    setIsOpen(true);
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
      {trigger ? (
        trigger(openDetails)
      ) : (
        <button
          type="button"
          aria-label={`Dettagli di ${movie.title}`}
          title={`Dettagli di ${movie.title}`}
          onClick={openDetails}
          className="absolute right-2 top-2 z-10 rounded-full border border-slate-600/70 bg-slate-950/75 p-2 text-slate-300 opacity-80 transition hover:bg-slate-800 hover:text-white hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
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
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5" />
            <path d="M12 8h.01" />
          </svg>
        </button>
      )}

      {isOpen && (
        <div style={{ zIndex: dialogZIndex }} className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-3 sm:p-5">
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
                    {omdbLoadState === "loading"
                      ? "Caricamento poster OMDb..."
                      : "Poster OMDb non disponibile"}
                  </div>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                <p className="text-sm text-slate-400">
                  {isEditing ? "Modifica · " : ""}{mediaType === "TV_SERIES" ? "Serie TV" : "Film"}
                  {movie.year ? ` · ${movie.year}` : ""}
                </p>
                <h2 id={`edit-movie-title-${instanceId}`} className="mt-1 break-words text-2xl font-bold text-white sm:text-3xl">
                  {movie.title}
                </h2>
                {movie.imdbId ? (
                  <a
                    href={`https://www.imdb.com/title/${encodeURIComponent(movie.imdbId)}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex text-sm text-sky-300 hover:underline"
                  >
                    Apri su IMDb ↗
                  </a>
                ) : (
                  <p className="mt-2 text-sm text-amber-300">IMDb ID non disponibile per questo titolo.</p>
                )}
                {movie.watched !== undefined && (
                  <WatchedToggle
                    movieId={movie.id}
                    title={movie.title}
                    watched={movie.watched}
                    showLabel
                    className="mt-3 self-start"
                  />
                )}
              </div>
              <button
                type="button"
                aria-label="Chiudi dettagli"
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

            <div role="tablist" aria-label="Dettagli del film" className="mb-6 flex gap-1 rounded-xl bg-slate-800 p-1">
              <button
                id={`edition-tab-${instanceId}`}
                type="button"
                role="tab"
                aria-selected={activeTab === "edition"}
                aria-controls={`edition-panel-${instanceId}`}
                onClick={() => setActiveTab("edition")}
                className={`rounded-lg px-4 py-2.5 text-sm font-medium transition ${
                  activeTab === "edition" ? "bg-sky-500 text-white" : "text-slate-300 hover:bg-slate-700 hover:text-white"
                }`}
              >
                Edizione fisica
              </button>
              <button
                id={`omdb-tab-${instanceId}`}
                type="button"
                role="tab"
                aria-selected={activeTab === "omdb"}
                aria-controls={`omdb-panel-${instanceId}`}
                disabled={isEditing}
                onClick={() => setActiveTab("omdb")}
                className={`rounded-lg px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeTab === "omdb" ? "bg-sky-500 text-white" : "text-slate-300 hover:bg-slate-700 hover:text-white"
                }`}
              >
                Film (OMDb)
              </button>
            </div>

            {activeTab === "edition" && !isEditing && (
              <div id={`edition-panel-${instanceId}`} role="tabpanel" aria-labelledby={`edition-tab-${instanceId}`}>
                <div className="mb-5 flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold text-white">Edizione fisica</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaType(movie.mediaType);
                      setMessage("");
                      setIsSuccess(false);
                      setIsEditing(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                      <path d="m15 5 4 4" />
                      <path d="M4 20h4l11-11a2.1 2.1 0 0 0-4-4L4 16v4Z" />
                    </svg>
                    Modifica
                  </button>
                </div>
                <PhysicalEditionDetails movie={movie} onOpenCollection={onOpenCollection} dialogZIndex={dialogZIndex} />
              </div>
            )}

            {activeTab === "omdb" && (
              <div id={`omdb-panel-${instanceId}`} role="tabpanel" aria-labelledby={`omdb-tab-${instanceId}`}>
                <OmdbDetailsPanel
                  details={omdbDetails}
                  loading={omdbLoadState === "loading"}
                  message={omdbMessage}
                />
                <footer className="mt-6 border-t border-slate-700 pt-4 text-xs text-slate-500">
                  Informazioni fornite da{" "}
                  <a href="https://www.omdbapi.com/" target="_blank" rel="noreferrer" className="underline">OMDb API</a>
                  {movie.imdbId && (
                    <>
                      {" "}tramite IMDb ID{" "}
                      <a href={`https://www.imdb.com/title/${encodeURIComponent(movie.imdbId)}/`} target="_blank" rel="noreferrer" className="underline">
                        {movie.imdbId}
                      </a>.
                    </>
                  )}
                </footer>
              </div>
            )}

            {activeTab === "edition" && isEditing && (
            <form id={`edition-panel-${instanceId}`} aria-labelledby={`edition-tab-${instanceId}`} onSubmit={handleSubmit} className="space-y-6">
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
                <label className="text-sm text-slate-200 sm:col-span-2">
                  IMDb ID
                  <input
                    name="imdbId"
                    type="text"
                    maxLength={20}
                    placeholder="tt0133093"
                    defaultValue={movie.imdbId ?? ""}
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
                    Cofanetto / collection
                    <select
                      name={`edition.${edition.id}.collectionId`}
                      defaultValue={edition.collection?.id ?? ""}
                      className={fieldClassName}
                    >
                      <option value="">Nessun cofanetto</option>
                      {availableCollections.map((collection) => (
                        <option key={collection.id} value={collection.id}>
                          {collection.name}
                        </option>
                      ))}
                    </select>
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
                    <div className="grid gap-4">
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
                  onClick={() => {
                    setIsEditing(false);
                    setMediaType(movie.mediaType);
                    setMessage("");
                    setIsSuccess(false);
                  }}
                  className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
                >
                  Annulla modifica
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
            )}
          </section>
        </div>
      )}
    </>
  );
}
