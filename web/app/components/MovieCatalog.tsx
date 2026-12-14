"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import AddCatalogItem from "./AddCatalogItem";
import EditMovieForm, { type EditableMovie } from "./EditMovieForm";

type Movie = EditableMovie & {
  watched: boolean;
  omdbPoster: string | null;
  omdbGenre: string | null;
  omdbDirector: string | null;
  omdbCountry: string | null;
};
type MovieEdition = Movie["editions"][number];
type MovieEditionEntry = { movie: Movie; edition: MovieEdition | null };
type CatalogEntry =
  | { type: "collection"; collection: CollectionSummary }
  | { type: "movie"; entry: MovieEditionEntry };

type WatchedFilter = "ALL" | "WATCHED" | "UNWATCHED";

function isWatchedFilter(value: unknown): value is WatchedFilter {
  return value === "ALL" || value === "WATCHED" || value === "UNWATCHED";
}

type CatalogViewState = {
  view: "grid" | "list" | "shelf";
  displayMode: "all" | "collections";
  showCollectionCards: boolean;
  mediaType: string;
  search: string;
  format: string;
  genre: string[];
  director: string;
  country: string;
  watchedFilter: WatchedFilter;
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
      (value.genre !== undefined &&
        typeof value.genre !== "string" &&
        (!Array.isArray(value.genre) || !value.genre.every((item) => typeof item === "string"))) ||
      (value.director !== undefined && typeof value.director !== "string") ||
      (value.country !== undefined && typeof value.country !== "string") ||
      (value.watchedFilter !== undefined && !isWatchedFilter(value.watchedFilter)) ||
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
      genre:
        typeof value.genre === "string"
          ? value.genre === "ALL"
            ? []
            : [value.genre]
          : Array.isArray(value.genre)
            ? value.genre as string[]
            : [],
      director:
        typeof value.director === "string" && value.director !== "ALL"
          ? value.director
          : "",
      country: typeof value.country === "string" ? value.country : "ALL",
      watchedFilter: isWatchedFilter(value.watchedFilter) ? value.watchedFilter : "ALL",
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

function splitMetadataValues(value: string | null) {
  return value?.split(",").map((item) => item.trim()).filter(Boolean) ?? [];
}

function collectMetadataValues(values: (string | null)[]) {
  const uniqueValues = new Map<string, string>();

  for (const value of values) {
    for (const item of splitMetadataValues(value)) {
      const key = item.toLocaleLowerCase();
      if (!uniqueValues.has(key)) uniqueValues.set(key, item);
    }
  }

  return [...uniqueValues.values()].sort((a, b) =>
    a.localeCompare(b, "it", { sensitivity: "base" })
  );
}

function matchesMetadataValue(value: string | null, selectedValue: string) {
  const normalizedSelectedValue = selectedValue.toLocaleLowerCase();
  return splitMetadataValues(value).some(
    (item) => item.toLocaleLowerCase() === normalizedSelectedValue
  );
}

function matchesMetadataSearch(value: string | null, query: string) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return splitMetadataValues(value).some((item) =>
    item.toLocaleLowerCase().includes(normalizedQuery)
  );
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
  const [showCollectionCards, setShowCollectionCards] = useState(false);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [selectedCollectionDialogZIndex, setSelectedCollectionDialogZIndex] = useState(50);
  const [collectionAddRequest, setCollectionAddRequest] = useState<{
    requestId: number;
    collection: CollectionRecord;
  } | null>(null);
  const [mediaType, setMediaType] = useState("ALL");
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState("ALL");
  const [genre, setGenre] = useState<string[]>([]);
  const [genreDropdownOpen, setGenreDropdownOpen] = useState(false);
  const genreFilterRef = useRef<HTMLDivElement>(null);
  const [director, setDirector] = useState("");
  const [directorSuggestionsOpen, setDirectorSuggestionsOpen] = useState(false);
  const [activeDirectorSuggestion, setActiveDirectorSuggestion] = useState(-1);
  const [country, setCountry] = useState("ALL");
  const [watchedFilter, setWatchedFilter] = useState<WatchedFilter>("ALL");
  const [sort, setSort] = useState("TITLE_ASC");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hasRestoredState, setHasRestoredState] = useState(false);

  useEffect(() => {
    if (!genreDropdownOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!genreFilterRef.current?.contains(event.target as Node)) {
        setGenreDropdownOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGenreDropdownOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [genreDropdownOpen]);

  const catalogViewStateRef = useRef<CatalogViewState>({
    view,
    displayMode,
    showCollectionCards,
    mediaType,
    search,
    format,
    genre,
    director,
    country,
    watchedFilter,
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
        setGenre(savedState.genre);
        setDirector(savedState.director);
        setCountry(savedState.country);
        setWatchedFilter(savedState.watchedFilter);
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
      genre,
      director,
      country,
      watchedFilter,
      sort,
      selectedCollectionId,
      filtersOpen,
    };
  }, [
    displayMode,
    filtersOpen,
    format,
    genre,
    director,
    country,
    watchedFilter,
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
      genre,
      director,
      country,
      watchedFilter,
      sort,
      selectedCollectionId,
      filtersOpen,
    }, window.scrollY);
  }, [
    displayMode,
    filtersOpen,
    format,
    genre,
    director,
    country,
    watchedFilter,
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

  const availableGenres = useMemo(
    () => collectMetadataValues(movies.map((movie) => movie.omdbGenre)),
    [movies]
  );
  const selectedGenres = availableGenres.filter((value) => genre.includes(value));
  const unselectedGenres = availableGenres.filter((value) => !genre.includes(value));
  const availableDirectors = useMemo(
    () =>
      collectMetadataValues(
        movies.flatMap((movie) => [movie.omdbDirector, movie.director])
      ),
    [movies]
  );
  const directorSuggestions = useMemo(() => {
    const query = director.trim().toLocaleLowerCase();
    if (!query) return [];

    return availableDirectors
      .filter((value) => value.toLocaleLowerCase().includes(query))
      .slice(0, 8);
  }, [availableDirectors, director]);
  const availableCountries = useMemo(
    () => collectMetadataValues(movies.map((movie) => movie.omdbCountry)),
    [movies]
  );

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
          .filter(
            (movie) =>
              genre.every((selectedGenre) => matchesMetadataValue(movie.omdbGenre, selectedGenre))
          )
          .filter(
            (movie) =>
              !director.trim() ||
              matchesMetadataSearch(movie.omdbDirector, director) ||
              matchesMetadataSearch(movie.director, director)
          )
          .filter(
            (movie) =>
              country === "ALL" || matchesMetadataValue(movie.omdbCountry, country)
          )
          .filter(
            (movie) =>
              watchedFilter === "ALL" ||
              movie.watched === (watchedFilter === "WATCHED")
          )
          .map((movie) => ({
            ...movie,
            editions: movie.editions.filter(
              (edition) => format === "ALL" || edition.format === format
            ),
          }))
          .filter((movie) => format === "ALL" || movie.editions.length > 0),
        sort
      ),
    [country, director, format, genre, mediaType, movies, search, sort, watchedFilter]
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
      const hasActiveMovieFilters =
        mediaType !== "ALL" ||
        format !== "ALL" ||
        genre.length > 0 ||
        Boolean(director.trim()) ||
        country !== "ALL" ||
        watchedFilter !== "ALL";

      return sortCollections(
        allCollections.filter((collection) => {
          const hasMatchingMovie = collectionsWithMatchingMovies.has(collection.id);
          if (hasActiveMovieFilters && !hasMatchingMovie) return false;

          return (
            !normalizedSearch ||
            collection.name.toLowerCase().includes(normalizedSearch) ||
            hasMatchingMovie
          );
        }),
        sort
      );
    },
    [
      allCollections,
      country,
      director,
      filteredMovies,
      format,
      genre,
      mediaType,
      search,
      sort,
      watchedFilter,
    ]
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

  const openCollection = (collectionId: string, dialogZIndex = 50) => {
    const collection = allCollections.find((item) => item.id === collectionId);
    if (!collection) {
      console.error(`Collection ${collectionId} was not found in the catalogue.`);
      return;
    }

    setSelectedCollectionId(collection.id);
    setSelectedCollectionDialogZIndex(dialogZIndex);
  };

  const renderCollectionLink = (
    collection: NonNullable<MovieEdition["collection"]>,
    belowDetailsButton = false
  ) => (
    <button
      type="button"
      onClick={() => openCollection(collection.id)}
      aria-label={`Apri il cofanetto ${collection.name}`}
      title={`Apri il cofanetto ${collection.name}`}
      className={`absolute right-2 z-10 rounded-full border border-slate-600/70 bg-slate-950/85 p-2 text-slate-200 transition hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
        belowDetailsButton ? "top-12" : "top-1"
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
        className="h-4 w-4"
      >
        <path d="m4 8 8 4.5L20 8" />
        <path d="M4 8v9l8 4 8-4V8" />
        <path d="M12 12.5V21" />
        <path d="m4 8 1.5-4L12 8l6.5-4L20 8" />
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
                {edition.collection && renderCollectionLink(edition.collection, true)}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">Nessuna edizione fisica</p>
            )}
          </div>
        </div>
        <EditMovieForm
          movie={movie}
          instanceId={edition?.id ?? movie.id}
          onOpenCollection={openCollection}
          availableCollections={collections}
        />
      </div>
    );
  };

  const renderMovieShelfItem = ({ movie, edition }: MovieEditionEntry) => {
    const cover = edition?.coverUrl ?? (edition?.collection ? movie.omdbPoster : null);

    return (
      <div key={edition?.id ?? movie.id} className="group relative w-full min-w-0">
        <EditMovieForm
          movie={movie}
          instanceId={edition?.id ?? movie.id}
          onOpenCollection={openCollection}
          availableCollections={collections}
          trigger={(onOpen) => (
            <button
              type="button"
              onClick={onOpen}
              aria-label={`Apri i dettagli di ${movie.title}`}
              className="block w-full rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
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
                <span className="flex aspect-[2/3] w-full items-center justify-center rounded bg-slate-800 text-center text-[10px] text-slate-400">
                  No cover
                </span>
              )}
              <span
                title={movie.title}
                className="mt-1 block h-8 overflow-hidden text-center text-xs leading-4 text-slate-100"
                style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2 }}
              >
                {movie.title}
              </span>
            </button>
          )}
        />
        {edition?.collection && renderCollectionLink(edition.collection)}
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
              {edition.collection && renderCollectionLink(edition.collection, true)}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Nessuna edizione fisica</p>
          )}
          <EditMovieForm
            movie={movie}
            instanceId={edition?.id ?? movie.id}
            onOpenCollection={openCollection}
            availableCollections={collections}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="mb-4 flex flex-nowrap items-center justify-between gap-2">
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label="Filtri"
            title="Filtri"
            aria-expanded={filtersOpen}
            aria-controls="catalog-filters"
            onClick={() => setFiltersOpen((open) => !open)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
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
              <path d="M4 7h9M17 7h3M4 17h3m5 0h8" />
              <circle cx="15" cy="7" r="2" />
              <circle cx="9" cy="17" r="2" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Pulisci filtri"
            title="Pulisci filtri"
            onClick={() => {
              setSearch("");
              setMediaType("ALL");
              setFormat("ALL");
              setGenre([]);
              setDirector("");
              setCountry("ALL");
              setWatchedFilter("ALL");
              setShowCollectionCards(false);
              setDirectorSuggestionsOpen(false);
              setActiveDirectorSuggestion(-1);
            }}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M4 5h16l-6.5 7.5v5.5l-3 1.5v-7L4 5Z" />
              <path d="m16 15 4 4m0-4-4 4" />
            </svg>
          </button>
          <label
            title="Ordinamento"
            className="relative inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-300 shadow-sm transition hover:bg-slate-800 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-sky-500"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none h-5 w-5"
            >
              <path d="M4 6h11M4 12h8M4 18h5M19 5v14m0 0-3-3m3 3 3-3" />
            </svg>
            <select
              id="catalog-sort"
              aria-label="Ordinamento"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            >
              <option value="TITLE_ASC">Titolo A-Z</option>
              <option value="TITLE_DESC">Titolo Z-A</option>
              <option value="YEAR_DESC">Anno più recente</option>
              <option value="YEAR_ASC">Anno più vecchio</option>
            </select>
          </label>
        </div>
        <div
          role="group"
          aria-label="Visualizzazione catalogo"
          className="inline-flex shrink-0 rounded-xl bg-slate-800 p-1"
        >
          <button
            type="button"
            aria-label="Copertine"
            title="Copertine"
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${
              view === "grid"
                ? "bg-slate-700 text-white shadow-sm"
                : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
            >
              <rect x="6" y="3" width="12" height="18" rx="1.5" />
              <path d="M9 15h6M9 18h4" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Lista"
            title="Lista"
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${
              view === "list"
                ? "bg-slate-700 text-white shadow-sm"
                : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
            }`}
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
              <path d="M9 6h11M9 12h11M9 18h11" />
              <circle cx="5" cy="6" r=".8" fill="currentColor" stroke="none" />
              <circle cx="5" cy="12" r=".8" fill="currentColor" stroke="none" />
              <circle cx="5" cy="18" r=".8" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Scaffale"
            title="Scaffale"
            aria-pressed={view === "shelf"}
            onClick={() => setView("shelf")}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${
              view === "shelf"
                ? "bg-slate-700 text-white shadow-sm"
                : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
            >
              <rect x="4" y="4" width="7" height="7" rx="1.5" />
              <rect x="13" y="4" width="7" height="7" rx="1.5" />
              <rect x="4" y="13" width="7" height="7" rx="1.5" />
              <rect x="13" y="13" width="7" height="7" rx="1.5" />
            </svg>
          </button>
        </div>
      </div>

      {filtersOpen && (
      <section
        id="catalog-filters"
        className="mb-6 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-sm sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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

          <div className="min-w-0" ref={genreFilterRef}>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              Genere
            </span>
            <div className="relative">
              <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-2 py-1 transition focus-within:border-sky-500 focus-within:ring-4 focus-within:ring-sky-500/20">
                {genre.length === 0 ? (
                  <span className="px-1 text-sm text-slate-400">Tutti i generi</span>
                ) : genre.map((value) => (
                  <span
                    key={value}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-900 px-2 py-1 text-sm text-sky-100"
                  >
                    {value}
                    <button
                      type="button"
                      aria-label={`Rimuovi genere ${value}`}
                      onClick={() => setGenre((selected) => selected.filter((item) => item !== value))}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-sky-100 transition hover:bg-sky-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  aria-label="Apri selezione generi"
                  aria-expanded={genreDropdownOpen}
                  onClick={() => setGenreDropdownOpen((open) => !open)}
                  className="flex min-h-8 min-w-8 flex-1 items-center justify-end rounded-lg px-1 text-slate-400 outline-none transition hover:text-slate-100 focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`h-4 w-4 transition-transform ${genreDropdownOpen ? "rotate-180" : ""}`}
                  >
                    <path d="m5 7.5 5 5 5-5" />
                  </svg>
                </button>
              </div>

              {genreDropdownOpen && (
                <div
                  role="group"
                  aria-label="Generi disponibili"
                  className="absolute left-0 right-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-slate-700 bg-slate-800 py-1 shadow-xl"
                >
                  {availableGenres.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-slate-400">Nessun genere disponibile</p>
                  ) : (
                    <>
                      {selectedGenres.map((value) => (
                        <label
                          key={value}
                          className="flex min-h-10 cursor-pointer items-center gap-2.5 bg-slate-700/70 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked
                            onChange={() => setGenre((selected) => selected.filter((item) => item !== value))}
                            className="h-4 w-4 accent-sky-500"
                          />
                          <span>{value}</span>
                        </label>
                      ))}
                      {selectedGenres.length > 0 && unselectedGenres.length > 0 && (
                        <div className="my-1 border-t border-slate-700" />
                      )}
                      {unselectedGenres.map((value) => (
                        <label
                          key={value}
                          className="flex min-h-10 cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={false}
                            onChange={() => setGenre((selected) => [...selected, value])}
                            className="h-4 w-4 accent-sky-500"
                          />
                          <span>{value}</span>
                        </label>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="block min-w-0">
            <label
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300"
              htmlFor="catalog-director"
            >
              Regia
            </label>
            <div className="relative">
              <input
                id="catalog-director"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={directorSuggestionsOpen && directorSuggestions.length > 0}
                aria-controls={
                  directorSuggestionsOpen && directorSuggestions.length > 0
                    ? "catalog-director-suggestions"
                    : undefined
                }
                aria-activedescendant={
                  activeDirectorSuggestion >= 0
                    ? `catalog-director-suggestion-${activeDirectorSuggestion}`
                    : undefined
                }
                autoComplete="off"
                placeholder="Cerca per regista..."
                value={director}
                onFocus={() => setDirectorSuggestionsOpen(true)}
                onBlur={() => {
                  setDirectorSuggestionsOpen(false);
                  setActiveDirectorSuggestion(-1);
                }}
                onChange={(e) => {
                  setDirector(e.target.value);
                  setDirectorSuggestionsOpen(true);
                  setActiveDirectorSuggestion(-1);
                }}
                onKeyDown={(event) => {
                  if (!directorSuggestionsOpen || directorSuggestions.length === 0) {
                    if (event.key === "Escape") setDirectorSuggestionsOpen(false);
                    return;
                  }

                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveDirectorSuggestion((current) =>
                      (current + 1) % directorSuggestions.length
                    );
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveDirectorSuggestion((current) =>
                      current <= 0 ? directorSuggestions.length - 1 : current - 1
                    );
                  } else if (event.key === "Enter" && activeDirectorSuggestion >= 0) {
                    event.preventDefault();
                    setDirector(directorSuggestions[activeDirectorSuggestion]);
                    setDirectorSuggestionsOpen(false);
                    setActiveDirectorSuggestion(-1);
                  } else if (event.key === "Escape") {
                    setDirectorSuggestionsOpen(false);
                    setActiveDirectorSuggestion(-1);
                  }
                }}
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
              />
              {directorSuggestionsOpen && directorSuggestions.length > 0 && (
                <ul
                  id="catalog-director-suggestions"
                  role="listbox"
                  className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-700 bg-slate-800 p-1 shadow-xl"
                >
                  {directorSuggestions.map((value, index) => (
                    <li
                      id={`catalog-director-suggestion-${index}`}
                      key={value}
                      role="option"
                      aria-selected={activeDirectorSuggestion === index}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        setDirector(value);
                        setDirectorSuggestionsOpen(false);
                        setActiveDirectorSuggestion(-1);
                      }}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-sm text-slate-100 ${
                        activeDirectorSuggestion === index
                          ? "bg-slate-700"
                          : "hover:bg-slate-700/70"
                      }`}
                    >
                      {value}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <label className="block min-w-0" htmlFor="catalog-country">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              Paese
            </span>
            <select
              id="catalog-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
            >
              <option value="ALL">Tutti i paesi</option>
              {availableCountries.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>

          <div className="block min-w-0">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              Stato di visione
            </span>
            <div
              role="group"
              aria-label="Stato di visione"
              className="inline-flex w-fit rounded-xl bg-slate-800 p-1"
            >
              {([
                ["UNWATCHED", "Da vedere"],
                ["WATCHED", "Visti"],
                ["ALL", "Tutti"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={watchedFilter === value}
                  onClick={() => setWatchedFilter(value)}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    watchedFilter === value
                      ? "bg-slate-700 text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

        </div>

        <div className="mt-4 border-t border-slate-700 pt-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
              Catalogo
            </span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
              {displayMode === "all" && (
                <label
                  htmlFor="show-collections-toggle"
                  className="inline-flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-300"
                >
                  <span className="relative inline-flex h-5 w-5 shrink-0">
                    <input
                      id="show-collections-toggle"
                      type="checkbox"
                      checked={showCollectionCards}
                      onChange={(e) => setShowCollectionCards(e.target.checked)}
                      className="peer h-5 w-5 appearance-none rounded-md border border-slate-700 bg-slate-800 transition checked:border-sky-500 checked:bg-sky-500 focus:border-sky-500 focus:outline-none focus:ring-4 focus:ring-sky-500/20"
                    />
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="pointer-events-none absolute inset-0 hidden h-5 w-5 text-white peer-checked:block"
                    >
                      <path d="m5 10 3.2 3.2L15 6.5" />
                    </svg>
                  </span>
                  <span>Mostra i cofanetti come schede</span>
                </label>
              )}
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
            <div style={{ zIndex: selectedCollectionDialogZIndex }} className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4">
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
                    aria-label="Chiudi i dettagli della collection"
                    title="Chiudi"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-4 w-4">
                      <path d="m18 6-12 12M6 6l12 12" />
                    </svg>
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
                          <EditMovieForm
                            movie={movie}
                            onOpenCollection={openCollection}
                            availableCollections={collections}
                            dialogZIndex={selectedCollectionDialogZIndex + 10}
                          />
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
        triggerClassName="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-sky-400 text-slate-950 shadow-xl ring-1 ring-sky-200/50 transition hover:scale-105 hover:bg-sky-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 sm:bottom-7 sm:right-7"
      />
    </>
  );
}
