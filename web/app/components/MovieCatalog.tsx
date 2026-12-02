"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import AddCatalogItem from "./AddCatalogItem";
import EditMovieForm, { type EditableMovie } from "./EditMovieForm";

type Movie = EditableMovie & { omdbPoster: string | null };
type MovieEdition = Movie["editions"][number];
type MovieEditionEntry = { movie: Movie; edition: MovieEdition | null };
type CatalogEntry =
  | { type: "collection"; collection: CollectionSummary }
  | { type: "movie"; entry: MovieEditionEntry };

type CatalogViewState = {
  view: "grid" | "list" | "shelf";
  displayMode: "all" | "collections";
  showCollectionCards: boolean;
  mediaType: string;
  search: string;
  format: string;
  sort: string;
  selectedCollectionId: string | null;
  filtersOpen: boolean;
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
const CATALOG_STATE_VERSION = 2;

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
      (value.view !== "grid" && value.view !== "list" && value.view !== "shelf") ||
      (value.version !== undefined && value.version !== CATALOG_STATE_VERSION) ||
      (value.displayMode !== "all" && value.displayMode !== "collections") ||
      typeof value.showCollectionCards !== "boolean" ||
      typeof value.mediaType !== "string" ||
      typeof value.search !== "string" ||
      typeof value.format !== "string" ||
      typeof value.sort !== "string" ||
      (value.filtersOpen !== undefined && typeof value.filtersOpen !== "boolean") ||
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
      view:
        value.version === CATALOG_STATE_VERSION || value.view !== "grid"
          ? value.view
          : "shelf",
      displayMode: value.displayMode,
      showCollectionCards: value.showCollectionCards,
      mediaType: value.mediaType,
      search: value.search,
      format: value.format,
      sort: value.sort,
      selectedCollectionId:
        typeof value.selectedCollectionId === "string" ? value.selectedCollectionId : null,
      filtersOpen: value.filtersOpen === true,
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
      JSON.stringify({ ...state, version: CATALOG_STATE_VERSION, scrollY })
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
  const [view, setView] = useState<CatalogViewState["view"]>("shelf");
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
  const [filtersOpen, setFiltersOpen] = useState(false);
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
    filtersOpen,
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
        setFiltersOpen(savedState.filtersOpen);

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
      filtersOpen,
    };
  }, [
    displayMode,
    filtersOpen,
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
      filtersOpen,
    }, window.scrollY);
  }, [
    displayMode,
    filtersOpen,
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
      className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded border border-slate-300 bg-slate-100 px-2 py-1 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-3.5 w-3.5 shrink-0"
      >
        <path d="m12 3 8 4-8 4-8-4 8-4Z" />
        <path d="m4 12 8 4 8-4" />
        <path d="m4 17 8 4 8-4" />
      </svg>
      <span className="min-w-0">Cofanetto</span>
    </button>
  );

  const renderShelfCollectionLink = (collection: NonNullable<MovieEdition["collection"]>) => (
    <button
      type="button"
      onClick={() => openCollection(collection.id)}
      aria-label={`Apri il cofanetto ${collection.name}`}
      title={`Apri il cofanetto ${collection.name}`}
      className="absolute bottom-1 left-1 z-10 rounded-full border border-slate-600/70 bg-slate-950/85 p-1.5 text-slate-200 transition hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-3.5 w-3.5"
      >
        <path d="m12 3 8 4-8 4-8-4 8-4Z" />
        <path d="m4 12 8 4 8-4" />
        <path d="m4 17 8 4 8-4" />
      </svg>
    </button>
  );

  const renderCollectionCard = (collection: CollectionSummary, compact = false, shelf = false) => {
    const collectionCover = collection.coverUrl;

    if (shelf) {
      return (
        <button
          key={collection.id}
          type="button"
          onClick={() => setSelectedCollectionId(collection.id)}
          className="group w-full min-w-0 text-left text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          {collectionCover ? (
            <Image
              src={collectionCover}
              alt={collection.name}
              width={96}
              height={144}
              unoptimized
              className="aspect-[2/3] w-full rounded object-cover shadow-sm transition group-hover:shadow-md"
            />
          ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center rounded bg-slate-800 text-center text-[10px] text-slate-400">
              No cover
            </div>
          )}
          <span
            title={collection.name}
            className="mt-1 h-8 overflow-hidden text-center text-xs leading-4"
            style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2 }}
          >
            {collection.name}
          </span>
        </button>
      );
    }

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

  const renderMovieShelfItem = ({ movie, edition }: MovieEditionEntry) => {
    const cover = edition?.coverUrl ?? (edition?.collection ? movie.omdbPoster : null);

    return (
      <div key={edition?.id ?? movie.id} className="group relative w-full min-w-0">
        <Link
          href={`/movies/${movie.id}`}
          aria-label={`Apri i dettagli di ${movie.title}`}
          className="block rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          {cover ? (
            <Image
              src={cover}
              alt={movie.title}
              width={96}
              height={144}
              unoptimized
              className="aspect-[2/3] w-full rounded object-cover shadow-sm transition group-hover:shadow-md"
            />
          ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center rounded bg-slate-800 text-center text-[10px] text-slate-400">
              No cover
            </div>
          )}
          <span
            title={movie.title}
            className="mt-1 h-8 overflow-hidden text-center text-xs leading-4 text-slate-100"
            style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2 }}
          >
            {movie.title}
          </span>
        </Link>
        <EditMovieForm
          movie={movie}
          instanceId={edition?.id ?? movie.id}
          triggerClassName="absolute right-1 top-1 z-10 rounded-full border border-slate-600/70 bg-slate-950/85 p-1 text-slate-200 transition hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 [&_svg]:h-3 [&_svg]:w-3"
        />
        {edition?.collection && renderShelfCollectionLink(edition.collection)}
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
          onClick={() => setFiltersOpen((open) => !open)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-100 shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="h-4 w-4"
          >
            <path d="M4 7h9M17 7h3M4 17h3m5 0h8" />
            <circle cx="15" cy="7" r="2" />
            <circle cx="9" cy="17" r="2" />
          </svg>
          <span>Filtri e ordinamento</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`}
          >
            <path
              fillRule="evenodd"
              d="M5.22 7.47a.75.75 0 0 1 1.06 0L10 11.19l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.53a.75.75 0 0 1 0-1.06Z"
              clipRule="evenodd"
            />
          </svg>
        </button>
        <span className="text-sm text-slate-400">
          Cerca, filtra e scegli come visualizzare il catalogo
        </span>
      </div>

      {filtersOpen && (
      <section
        id="catalog-filters"
        className="mb-6 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-sm sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="block min-w-0 sm:col-span-2 xl:col-span-1" htmlFor="catalog-search">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              Cerca
            </span>
            <span className="relative block">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              >
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4 4" />
              </svg>
              <input
                id="catalog-search"
                type="text"
                placeholder="Cerca per titolo..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 pl-10 pr-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
              />
            </span>
          </label>

          <label className="block min-w-0" htmlFor="catalog-media-type">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              Tipologia
            </span>
            <select
              id="catalog-media-type"
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
            >
              <option value="ALL">Tutti</option>
              <option value="MOVIE">Film</option>
              <option value="TV_SERIES">Serie TV</option>
            </select>
          </label>

          <label className="block min-w-0" htmlFor="catalog-format">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              Formato
            </span>
            <select
              id="catalog-format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
            >
              <option value="ALL">Tutti i formati</option>
              <option value="DVD">DVD</option>
              <option value="BLURAY">Blu-ray</option>
              <option value="UHD4K">4K UHD</option>
            </select>
          </label>

          <label className="block min-w-0" htmlFor="catalog-sort">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              Ordina per
            </span>
            <select
              id="catalog-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
            >
              <option value="TITLE_ASC">Titolo A-Z</option>
              <option value="TITLE_DESC">Titolo Z-A</option>
              <option value="YEAR_DESC">Anno più recente</option>
              <option value="YEAR_ASC">Anno più vecchio</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-4 border-t border-slate-700 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
              Catalogo
            </span>
            <div
              role="group"
              aria-label="Tipologia di catalogo"
              className="inline-flex w-fit rounded-xl bg-slate-800 p-1"
            >
              <button
                type="button"
                aria-pressed={displayMode === "all"}
                onClick={() => setDisplayMode("all")}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  displayMode === "all"
                    ? "bg-slate-700 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                }`}
              >
                Tutti
              </button>
              <button
                type="button"
                aria-pressed={displayMode === "collections"}
                onClick={() => setDisplayMode("collections")}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  displayMode === "collections"
                    ? "bg-slate-700 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                }`}
              >
                Solo cofanetti
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 sm:justify-end">
            {displayMode === "all" && (
              <label
                htmlFor="show-collections-toggle"
                className="inline-flex cursor-pointer items-center gap-2 pb-2 text-sm text-slate-300"
              >
                <input
                  id="show-collections-toggle"
                  type="checkbox"
                  checked={showCollectionCards}
                  onChange={(e) => setShowCollectionCards(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 accent-sky-500 focus:ring-sky-500"
                />
                <span>Mostra i cofanetti come schede</span>
              </label>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                Visualizzazione
              </span>
              <div
                role="group"
                aria-label="Visualizzazione catalogo"
                className="inline-flex w-fit flex-wrap rounded-xl bg-slate-800 p-1"
              >
                <button
                  type="button"
                  aria-pressed={view === "grid"}
                  onClick={() => setView("grid")}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    view === "grid"
                      ? "bg-slate-700 text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                  }`}
                >
                  Copertine
                </button>
                <button
                  type="button"
                  aria-pressed={view === "list"}
                  onClick={() => setView("list")}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    view === "list"
                      ? "bg-slate-700 text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                  }`}
                >
                  Lista
                </button>
                <button
                  type="button"
                  aria-pressed={view === "shelf"}
                  onClick={() => setView("shelf")}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    view === "shelf"
                      ? "bg-slate-700 text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                  }`}
                >
                  Scaffale
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      <p className="mb-4 text-sm text-slate-400">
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
            ) : view === "list" ? (
              <div className="space-y-3">
                {filteredCollections.map((collection) => renderCollectionCard(collection, true))}
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12">
                {filteredCollections.map((collection) => renderCollectionCard(collection, false, true))}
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
          ) : view === "list" ? (
            <div className="space-y-3">
              {catalogEntries.map((item) =>
                item.type === "collection"
                  ? renderCollectionCard(item.collection, true)
                  : renderMovieListItem(item.entry)
              )}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12">
              {catalogEntries.map((item) =>
                item.type === "collection"
                  ? renderCollectionCard(item.collection, false, true)
                  : renderMovieShelfItem(item.entry)
              )}
            </div>
          )}
        </>
      )}

      <AddCatalogItem
        key={collectionAddRequest?.requestId ?? 0}
        collections={collections}
        requestedCollection={collectionAddRequest?.collection}
        triggerClassName="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-slate-900 text-white shadow-xl ring-1 ring-white/20 transition hover:scale-105 hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 sm:bottom-7 sm:right-7"
      />
    </>
  );
}