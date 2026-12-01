"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AddCatalogItem from "./AddCatalogItem";
import EditMovieForm, { type EditableMovie } from "./EditMovieForm";

type Movie = EditableMovie & { omdbPoster: string | null };
type MovieEdition = Movie["editions"][number];
type MovieEditionEntry = { movie: Movie; edition: MovieEdition | null };
type CatalogEntry =
  | { type: "collection"; collection: CollectionSummary }
  | { type: "movie"; entry: MovieEditionEntry };

type CatalogViewState = {
  view: "grid" | "list";
  displayMode: "all" | "collections";
  showCollectionCards: boolean;
  mediaType: string;
  search: string;
  format: string;
  sort: string;
  selectedCollectionId: string | null;
};

type SavedCatalogState = CatalogViewState & { scrollY: number };

type CollectionSummary = {
  id: string;
  name: string;
  coverUrl: string | null;
  movieCount: number;
  movieIds: Set<string>;
  movies: Movie[];
};

type CollectionRecord = Pick<CollectionSummary, "id" | "name" | "coverUrl">;

const CATALOG_STATE_KEY = "movieshelf-catalog-state";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readCatalogState(): SavedCatalogState | null {
  try {
    const storedState = window.sessionStorage.getItem(CATALOG_STATE_KEY);
    if (!storedState) return null;

    const value: unknown = JSON.parse(storedState);
    if (
      !isRecord(value) ||
      (value.view !== "grid" && value.view !== "list") ||
      (value.displayMode !== "all" && value.displayMode !== "collections") ||
      typeof value.showCollectionCards !== "boolean" ||
      typeof value.mediaType !== "string" ||
      typeof value.search !== "string" ||
      typeof value.format !== "string" ||
      typeof value.sort !== "string" ||
      (value.selectedCollectionId !== undefined &&
        value.selectedCollectionId !== null &&
        typeof value.selectedCollectionId !== "string") ||
      typeof value.scrollY !== "number" ||
      !Number.isFinite(value.scrollY) ||
      value.scrollY < 0
    ) {
      return null;
    }

    return {
      view: value.view,
      displayMode: value.displayMode,
      showCollectionCards: value.showCollectionCards,
      mediaType: value.mediaType,
      search: value.search,
      format: value.format,
      sort: value.sort,
      selectedCollectionId:
        typeof value.selectedCollectionId === "string" ? value.selectedCollectionId : null,
      scrollY: value.scrollY,
    };
  } catch (error) {
    console.error("Could not restore the saved catalogue state.", error);
    return null;
  }
}

function saveCatalogState(state: CatalogViewState, scrollY: number) {
  try {
    window.sessionStorage.setItem(
      CATALOG_STATE_KEY,
      JSON.stringify({ ...state, scrollY })
    );
  } catch (error) {
    console.error("Could not save the catalogue state.", error);
  }
}

function MovieDetailsLink({ movieId, title }: { movieId: string; title: string }) {
  return (
    <Link
      href={`/movies/${movieId}`}
      className="absolute right-11 top-2 z-10 rounded-full border border-slate-600/70 bg-slate-950/75 p-2 text-slate-300 opacity-80 transition hover:bg-slate-800 hover:text-white hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
      aria-label={`Dettagli IMDb di ${title}`}
      title={`Dettagli IMDb di ${title}`}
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
    </Link>
  );
}

function buildCollections(
  items: Movie[],
  knownCollections: CollectionRecord[] = []
): CollectionSummary[] {
  const groups = new Map<string, CollectionSummary>();

  for (const movie of items) {
    for (const edition of movie.editions) {
      if (!edition.collection) continue;

      const key = edition.collection.id || edition.collection.name;
      const existing = groups.get(key);

      if (existing) {
        existing.movieIds.add(movie.id);
        if (!existing.movies.some((item) => item.id === movie.id)) {
          existing.movies.push(movie);
        }
        if (!existing.coverUrl) {
          existing.coverUrl = edition.collection.coverUrl;
        }
        continue;
      }

      groups.set(key, {
        id: edition.collection.id || key,
        name: edition.collection.name,
        coverUrl: edition.collection.coverUrl,
        movieCount: 0,
        movieIds: new Set([movie.id]),
        movies: [movie],
      });
    }
  }

  for (const collection of knownCollections) {
    if (groups.has(collection.id)) continue;

    groups.set(collection.id, {
      ...collection,
      movieCount: 0,
      movieIds: new Set(),
      movies: [],
    });
  }

  return Array.from(groups.values()).map((group) => ({
    ...group,
    movieCount: group.movieIds.size,
  }));
}

function sortMovies(items: Movie[], sort: string) {
  return [...items].sort((a, b) => {
    switch (sort) {
      case "TITLE_DESC":
        return b.title.localeCompare(a.title);
      case "YEAR_DESC":
        return (b.year ?? 0) - (a.year ?? 0);
      case "YEAR_ASC":
        return (a.year ?? 0) - (b.year ?? 0);
      default:
        return a.title.localeCompare(b.title);
    }
  });
}

function sortMoviesByYear(items: Movie[]) {
  return [...items].sort((a, b) => {
    if (a.year === null) return b.year === null ? a.title.localeCompare(b.title) : 1;
    if (b.year === null) return -1;
    return a.year - b.year || a.title.localeCompare(b.title);
  });
}

function expandMovieEditions(movies: Movie[], standaloneOnly = false): MovieEditionEntry[] {
  const entries: MovieEditionEntry[] = [];

  for (const movie of movies) {
    if (movie.editions.length === 0) {
      entries.push({ movie, edition: null });
      continue;
    }

    for (const edition of movie.editions) {
      if (standaloneOnly && edition.collection) continue;
      entries.push({ movie, edition });
    }
  }

  return entries;
}

function sortCollections(items: CollectionSummary[], sort: string) {
  return [...items].sort((a, b) => {
    switch (sort) {
      case "TITLE_DESC":
        return b.name.localeCompare(a.name);
      case "YEAR_DESC":
        return b.movieCount - a.movieCount;
      case "YEAR_ASC":
        return a.movieCount - b.movieCount;
      default:
        return a.name.localeCompare(b.name);
    }
  });
}

function sortCatalogEntries(items: CatalogEntry[], sort: string) {
  const getTitle = (item: CatalogEntry) =>
    item.type === "collection" ? item.collection.name : item.entry.movie.title;
  const getYear = (item: CatalogEntry) => {
    if (item.type === "movie") return item.entry.movie.year;

    const years = item.collection.movies
      .map((movie) => movie.year)
      .filter((year): year is number => year !== null);

    if (years.length === 0) return null;
    return years.reduce(
      (representativeYear, year) =>
        sort === "YEAR_DESC"
          ? Math.max(representativeYear, year)
          : Math.min(representativeYear, year),
      years[0]
    );
  };

  return [...items].sort((a, b) => {
    if (sort === "YEAR_ASC" || sort === "YEAR_DESC") {
      const yearDifference = (getYear(a) ?? 0) - (getYear(b) ?? 0);
      if (yearDifference !== 0) {
        return sort === "YEAR_DESC" ? -yearDifference : yearDifference;
      }
    }

    return sort === "TITLE_DESC"
      ? getTitle(b).localeCompare(getTitle(a))
      : getTitle(a).localeCompare(getTitle(b));
  });
}

export default function MovieCatalog({
  movies,
  collections,
}: {
  movies: Movie[];
  collections: CollectionRecord[];
}) {
  const [view, setView] = useState<"grid" | "list">("grid");
  const [displayMode, setDisplayMode] = useState<"all" | "collections">("all");
  const [showCollectionCards, setShowCollectionCards] = useState(true);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [collectionAddRequest, setCollectionAddRequest] = useState<{
    requestId: number;
    collection: CollectionRecord;
  } | null>(null);
  const [mediaType, setMediaType] = useState("ALL");
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState("ALL");
  const [sort, setSort] = useState("TITLE_ASC");
  const [hasRestoredState, setHasRestoredState] = useState(false);

  const catalogViewStateRef = useRef<CatalogViewState>({
    view,
    displayMode,
    showCollectionCards,
    mediaType,
    search,
    format,
    sort,
    selectedCollectionId,
  });

  useEffect(() => {
    const savedState = readCatalogState();
    let frame = window.requestAnimationFrame(() => {
      if (savedState) {
        setView(savedState.view);
        setDisplayMode(savedState.displayMode);
        setShowCollectionCards(savedState.showCollectionCards);
        setMediaType(savedState.mediaType);
        setSearch(savedState.search);
        setFormat(savedState.format);
        setSort(savedState.sort);
        setSelectedCollectionId(savedState.selectedCollectionId);

        frame = window.requestAnimationFrame(() => {
          window.scrollTo(0, savedState.scrollY);
          setHasRestoredState(true);
        });
      } else {
        setHasRestoredState(true);
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    catalogViewStateRef.current = {
      view,
      displayMode,
      showCollectionCards,
      mediaType,
      search,
      format,
      sort,
      selectedCollectionId,
    };
  }, [
    displayMode,
    format,
    mediaType,
    search,
    showCollectionCards,
    selectedCollectionId,
    sort,
    view,
  ]);

  useEffect(() => {
    if (!hasRestoredState) return;

    saveCatalogState({
      view,
      displayMode,
      showCollectionCards,
      mediaType,
      search,
      format,
      sort,
      selectedCollectionId,
    }, window.scrollY);
  }, [
    displayMode,
    format,
    hasRestoredState,
    mediaType,
    search,
    showCollectionCards,
    selectedCollectionId,
    sort,
    view,
  ]);

  useEffect(() => {
    if (!hasRestoredState) return;

    let frame = 0;
    const saveScrollPosition = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        saveCatalogState(catalogViewStateRef.current, window.scrollY);
      });
    };

    window.addEventListener("scroll", saveScrollPosition, { passive: true });
    return () => {
      window.removeEventListener("scroll", saveScrollPosition);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [hasRestoredState]);

  const filteredMovies = useMemo(
    () =>
      sortMovies(
        movies
          .filter((movie) =>
            movie.title.toLowerCase().includes(search.toLowerCase())
          )
          .filter((movie) => {
            if (mediaType === "ALL") return true;

            return movie.mediaType === mediaType;
          })
          .map((movie) => ({
            ...movie,
            editions: movie.editions.filter(
              (edition) => format === "ALL" || edition.format === format
            ),
          }))
          .filter((movie) => format === "ALL" || movie.editions.length > 0),
        sort
      ),
    [format, mediaType, movies, search, sort]
  );

  const filteredMovieEntries = useMemo(
    () => expandMovieEditions(filteredMovies),
    [filteredMovies]
  );
  const standaloneMovieEntries = useMemo(
    () => expandMovieEditions(filteredMovies, true),
    [filteredMovies]
  );
  const allMovieEntryCount = useMemo(() => expandMovieEditions(movies).length, [movies]);
  const allStandaloneMovieEntryCount = useMemo(
    () => expandMovieEditions(movies, true).length,
    [movies]
  );

  const allCollections = useMemo(
    () => sortCollections(buildCollections(movies, collections), sort),
    [collections, movies, sort]
  );
  const selectedCollection =
    allCollections.find((collection) => collection.id === selectedCollectionId) ?? null;
  const filteredCollections = useMemo(
    () => {
      const collectionsWithMatchingMovies = new Set(
        buildCollections(filteredMovies).map((collection) => collection.id)
      );
      const normalizedSearch = search.toLowerCase();

      return sortCollections(
        allCollections.filter((collection) =>
          !normalizedSearch ||
          collection.name.toLowerCase().includes(normalizedSearch) ||
          collectionsWithMatchingMovies.has(collection.id)
        ),
        sort
      );
    },
    [allCollections, filteredMovies, search, sort]
  );
  const catalogEntries = useMemo(() => {
    const movieEntries = showCollectionCards ? standaloneMovieEntries : filteredMovieEntries;
    const entries: CatalogEntry[] = movieEntries.map((entry) => ({
      type: "movie",
      entry,
    }));

    if (showCollectionCards) {
      entries.push(
        ...filteredCollections.map((collection) => ({
          type: "collection" as const,
          collection,
        }))
      );
    }

    return sortCatalogEntries(entries, sort);
  }, [
    filteredCollections,
    filteredMovieEntries,
    showCollectionCards,
    sort,
    standaloneMovieEntries,
  ]);

  const selectedCollectionMovies = useMemo(() => {
    return sortMoviesByYear(selectedCollection?.movies ?? []);
  }, [selectedCollection]);

  const totalDisplayCount =
    displayMode === "collections"
      ? filteredCollections.length
      : showCollectionCards
        ? filteredCollections.length + standaloneMovieEntries.length
        : filteredMovieEntries.length;

  const totalDatasetCount =
    displayMode === "collections"
      ? allCollections.length
      : showCollectionCards
        ? allCollections.length + allStandaloneMovieEntryCount
        : allMovieEntryCount;

  const openCollection = (collectionId: string) => {
    const collection = allCollections.find((item) => item.id === collectionId);
    if (!collection) {
      console.error(`Collection ${collectionId} was not found in the catalogue.`);
      return;
    }

    setSelectedCollectionId(collection.id);
  };

  const renderCollectionLink = (collection: NonNullable<MovieEdition["collection"]>) => (
    <button
      type="button"
      onClick={() => openCollection(collection.id)}
      aria-label={`Apri il cofanetto ${collection.name}`}
      className="mt-2 inline-flex w-full items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-left text-sm font-semibold text-amber-950 transition hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-0.5 h-4 w-4 shrink-0"
      >
        <path d="m12 3 8 4-8 4-8-4 8-4Z" />
        <path d="m4 12 8 4 8-4" />
        <path d="m4 17 8 4 8-4" />
      </svg>
      <span className="min-w-0 flex-1 break-words">{collection.name}</span>
    </button>
  );

  const renderCollectionCard = (collection: CollectionSummary, compact = false) => {
    const collectionCover = collection.coverUrl;

    if (compact) {
      return (
        <button
          key={collection.id}
          type="button"
          onClick={() => setSelectedCollectionId(collection.id)}
          className="flex w-full items-center gap-4 border rounded-lg p-3 text-left text-foreground"
        >
          {collectionCover ? (
            <img
              src={collectionCover}
              alt={collection.name}
              className="w-20 h-28 object-cover rounded"
            />
          ) : (
            <div className="w-20 h-28 bg-gray-200 flex items-center justify-center text-xs text-slate-600">
              No cover
            </div>
          )}

          <div>
            <span className="mb-1 inline-flex rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
              Cofanetto
            </span>
            <h2 className="font-bold text-lg text-foreground">{collection.name}</h2>
            <p className="text-sm text-foreground opacity-75">{collection.movieCount} film</p>
          </div>
        </button>
      );
    }

    return (
      <button
        key={collection.id}
        type="button"
        onClick={() => setSelectedCollectionId(collection.id)}
        className="border rounded-lg p-3 text-left text-foreground transition hover:shadow-md"
      >
        {collectionCover ? (
          <img
            src={collectionCover}
            alt={collection.name}
            className="w-full aspect-[2/3] object-cover rounded"
          />
        ) : (
          <div className="w-full aspect-[2/3] bg-gray-200 flex items-center justify-center text-slate-600">
            No cover
          </div>
        )}

        <span className="mt-3 inline-flex w-fit rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
          Cofanetto
        </span>
        <h2 className="font-bold mt-3 text-foreground">{collection.name}</h2>
        <p className="text-sm text-foreground opacity-75">{collection.movieCount} film</p>
      </button>
    );
  };

  const renderMovieCard = ({ movie, edition }: MovieEditionEntry) => {
    const cover = edition?.coverUrl ?? (edition?.collection ? movie.omdbPoster : null);

    return (
      <div key={edition?.id ?? movie.id} className="relative flex h-full flex-col rounded-lg border p-3">
        {cover ? (
          <img
            src={cover}
            alt={movie.title}
            className="w-full aspect-[2/3] object-cover rounded"
          />
        ) : (
          <div className="w-full aspect-[2/3] bg-gray-200 flex items-center justify-center">
            No cover
          </div>
        )}

        <div className="flex flex-1 flex-col pt-3">
          <h2 className="min-h-12 font-bold">{movie.title}</h2>
          <div className="flex-1">
            {movie.mediaType === "TV_SERIES" && edition?.seasonNumber && (
              <p className="text-sm">Stagione: {edition.seasonNumber}</p>
            )}
            {movie.year && <p className="text-sm">{movie.year}</p>}
            {movie.director && <p className="text-sm">{movie.director}</p>}

            {edition ? (
              <div className="mt-2 text-xs text-slate-600">
                <p>{edition.format}{edition.editionTitle ? ` · ${edition.editionTitle}` : ""}</p>
                <p>Barcode: {edition.barcode ?? "Non disponibile"}</p>
                {edition.collection && renderCollectionLink(edition.collection)}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">Nessuna edizione fisica</p>
            )}
          </div>
        </div>
        <MovieDetailsLink movieId={movie.id} title={movie.title} />
        <EditMovieForm movie={movie} instanceId={edition?.id ?? movie.id} />
      </div>
    );
  };

  const renderMovieListItem = ({ movie, edition }: MovieEditionEntry) => {
    const cover = edition?.coverUrl ?? (edition?.collection ? movie.omdbPoster : null);

    return (
      <div key={edition?.id ?? movie.id} className="relative flex gap-4 rounded-lg border p-3">
        {cover ? (
          <img
            src={cover}
            alt={movie.title}
            className="w-20 h-28 object-cover rounded"
          />
        ) : (
          <div className="w-20 h-28 bg-gray-200 flex items-center justify-center text-xs">
            No cover
          </div>
        )}

        <div className="min-w-0 flex-1 pr-20">
          <h2 className="font-bold text-lg">{movie.title}</h2>
          {movie.mediaType === "TV_SERIES" && edition?.seasonNumber && (
            <p className="text-sm">Stagione: {edition.seasonNumber}</p>
          )}
          <p>{movie.year}</p>
          <p>{movie.director}</p>
          {edition ? (
            <div className="mt-2 text-sm text-slate-600">
              <p>{edition.format}{edition.editionTitle ? ` · ${edition.editionTitle}` : ""}</p>
              <p>Barcode: {edition.barcode ?? "Non disponibile"}</p>
              {edition.collection && renderCollectionLink(edition.collection)}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Nessuna edizione fisica</p>
          )}
          <EditMovieForm movie={movie} instanceId={edition?.id ?? movie.id} />
        </div>
        <MovieDetailsLink movieId={movie.id} title={movie.title} />
      </div>
    );
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <input
          type="text"
          placeholder="🔍 Cerca film..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="border rounded p-2"
        />

        <select
          value={mediaType}
          onChange={(e) => setMediaType(e.target.value)}
          className="border rounded p-2"
        >
          <option value="ALL">Tutti</option>
          <option value="MOVIE">🎬 Film</option>
          <option value="TV_SERIES">📺 Serie TV</option>
        </select>

        <select
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          className="border rounded p-2"
        >
          <option value="ALL">Tutti i formati</option>
          <option value="DVD">DVD</option>
          <option value="BLURAY">Blu-ray</option>
          <option value="UHD4K">4K UHD</option>
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="border rounded p-2 md:col-span-1"
        >
          <option value="TITLE_ASC">Titolo A-Z</option>
          <option value="TITLE_DESC">Titolo Z-A</option>
          <option value="YEAR_DESC">Anno più recente</option>
          <option value="YEAR_ASC">Anno più vecchio</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex gap-2">
          <button
            onClick={() => setDisplayMode("all")}
            className={`px-4 py-2 rounded border ${
              displayMode === "all" ? "bg-black text-white" : ""
            }`}
          >
            🔍 Tutti
          </button>
          <button
            onClick={() => setDisplayMode("collections")}
            className={`px-4 py-2 rounded border ${
              displayMode === "collections" ? "bg-black text-white" : ""
            }`}
          >
            📚 Collezioni
          </button>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setView("grid")}
            className={`px-4 py-2 rounded border ${
              view === "grid" ? "bg-black text-white" : ""
            }`}
          >
            🖼️ Copertine
          </button>

          <button
            onClick={() => setView("list")}
            className={`px-4 py-2 rounded border ${
              view === "list" ? "bg-black text-white" : ""
            }`}
          >
            📋 Lista
          </button>
        </div>

        <AddCatalogItem
          key={collectionAddRequest?.requestId ?? 0}
          collections={collections}
          requestedCollection={collectionAddRequest?.collection}
        />
      </div>

      {displayMode === "all" && (
        <div className="mb-4 flex items-center gap-2">
          <input
            id="show-collections-toggle"
            type="checkbox"
            checked={showCollectionCards}
            onChange={(e) => setShowCollectionCards(e.target.checked)}
            className="h-4 w-4"
          />
          <label htmlFor="show-collections-toggle" className="text-sm text-slate-700">
            Mostra le collezioni come boxset nella vista completa
          </label>
        </div>
      )}

      <p className="text-sm text-gray-500 mb-4">
        {displayMode === "collections"
          ? `Collezioni visualizzate: ${totalDisplayCount} / ${totalDatasetCount}`
          : `Visualizzati: ${totalDisplayCount} / ${totalDatasetCount}`}
      </p>

      {(displayMode === "collections" || displayMode === "all") && (
        <>
          {displayMode === "collections" && (
            view === "grid" ? (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-6">
                {filteredCollections.map((collection) => renderCollectionCard(collection))}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCollections.map((collection) => renderCollectionCard(collection, true))}
              </div>
            )
          )}

          {selectedCollection && (
            <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4">
              <div className="my-auto max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
                <div className="mb-5 flex items-start gap-4">
                  {selectedCollection.coverUrl ? (
                    <img
                      src={selectedCollection.coverUrl}
                      alt={`Copertina di ${selectedCollection.name}`}
                      className="h-28 w-20 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded bg-slate-700 text-xs text-slate-200">
                      No cover
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-2xl font-bold text-white">{selectedCollection.name}</h3>
                    <p className="mt-1 text-sm text-slate-300">{selectedCollection.movieCount} film</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCollectionId(null)}
                    className="rounded border border-slate-600 bg-slate-800 px-3 py-1 text-sm font-medium text-slate-100 hover:bg-slate-700"
                  >
                    Chiudi
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {selectedCollectionMovies.map((movie) => {
                    const cover =
                      movie.editions.find((edition) => edition.coverUrl)?.coverUrl ??
                      movie.omdbPoster;

                    return (
                      <div key={movie.id} className="relative flex gap-3 rounded border border-slate-700 bg-slate-800 p-3 text-slate-100">
                        {cover ? (
                          <img src={cover} alt={movie.title} className="h-24 w-16 object-cover rounded" />
                        ) : (
                          <div className="flex h-24 w-16 items-center justify-center rounded bg-slate-700 text-[10px] font-medium text-slate-200">
                            No cover
                          </div>
                        )}

                        <div className="min-w-0 flex-1 pr-20">
                          <h4 className="font-semibold text-white">{movie.title}</h4>
                          {movie.mediaType === "TV_SERIES" && (() => {
                            const seasonNumbers = Array.from(new Set(
                              movie.editions
                                .filter((edition) => edition.collection?.id === selectedCollection.id)
                                .map((edition) => edition.seasonNumber)
                                .filter((season): season is string => Boolean(season))
                            ));

                            return seasonNumbers.length > 0 ? (
                              <p className="text-sm text-slate-300">
                                Stagione: {seasonNumbers.join(", ")}
                              </p>
                            ) : null;
                          })()}
                          <p className="text-sm text-slate-300">{movie.year}</p>
                          <p className="text-sm text-slate-300">{movie.director}</p>
                          <MovieDetailsLink movieId={movie.id} title={movie.title} />
                          <EditMovieForm movie={movie} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCollectionId(null);
                      setCollectionAddRequest((request) => ({
                        requestId: (request?.requestId ?? 0) + 1,
                        collection: {
                          id: selectedCollection.id,
                          name: selectedCollection.name,
                          coverUrl: selectedCollection.coverUrl,
                        },
                      }));
                    }}
                    className="rounded border border-slate-500 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                  >
                    + Aggiungi film
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {displayMode === "all" && (
        <>
          {view === "grid" ? (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-6">
              {catalogEntries.map((item) =>
                item.type === "collection"
                  ? renderCollectionCard(item.collection)
                  : renderMovieCard(item.entry)
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {catalogEntries.map((item) =>
                item.type === "collection"
                  ? renderCollectionCard(item.collection, true)
                  : renderMovieListItem(item.entry)
              )}
            </div>
          )}
        </>
      )}

    </>
  );
}