import { prisma } from "@/lib/prisma";
import MovieCatalog from "./components/MovieCatalog";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [movies, collections, editionCount] = await Promise.all([
    prisma.movie.findMany({
      orderBy: {
        title: "asc",
      },
      select: {
        id: true,
        title: true,
        imdbId: true,
        year: true,
        director: true,
        watched: true,
        mediaType: true,
        editions: {
          select: {
            id: true,
            format: true,
            barcode: true,
            coverUrl: true,
            seasonNumber: true,
            editionType: true,
            editionTitle: true,
            quantity: true,
            isBoxSet: true,
            collectionName: true,

            collection: {
              select: {
                id: true,
                name: true,
                coverUrl: true,
              },
            },
          },
        },
      },
    }),
    prisma.collection.findMany({
      select: {
        id: true,
        name: true,
        coverUrl: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.physicalEdition.count(),
  ]);

  const movieImdbIds = Array.from(
    new Set(
      movies.flatMap((movie) => (movie.imdbId ? [movie.imdbId] : []))
    )
  );
  const omdbMetadata = movieImdbIds.length > 0
    ? await prisma.omdbTitle.findMany({
        where: { imdbId: { in: movieImdbIds } },
        select: {
          imdbId: true,
          poster: true,
          genre: true,
          director: true,
          country: true,
        },
      })
    : [];
  const omdbByImdbId = new Map(
    omdbMetadata.map((metadata) => [metadata.imdbId, metadata])
  );
  const catalogMovies = movies.map((movie) => {
    const metadata = movie.imdbId ? omdbByImdbId.get(movie.imdbId) : undefined;

    return {
      ...movie,
      omdbPoster: metadata?.poster ?? null,
      omdbGenre: metadata?.genre ?? null,
      omdbDirector: metadata?.director ?? null,
      omdbCountry: metadata?.country ?? null,
    };
  });

  const movieCount = movies.filter(
    m => m.mediaType === "MOVIE"
  ).length;

  const tvCount = movies.filter(
    m => m.mediaType === "TV_SERIES"
  ).length;

  return (
    <main className="p-8">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          MovieShelf
        </h1>

        <div
          aria-label="Statistiche del catalogo"
          className="mx-auto mt-4 flex max-w-2xl flex-wrap items-center justify-center gap-2"
        >
          <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4 shrink-0 text-sky-400">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M7 3v18M17 3v18M3 8h4m-4 8h4m10-8h4m-4 8h4" />
            </svg>
            <p className="whitespace-nowrap text-sm leading-tight">
              <span className="font-semibold tabular-nums text-slate-100">{movieCount}</span>
              <span className="ml-1 text-slate-400">Film</span>
            </p>
          </div>

          <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4 shrink-0 text-violet-400">
              <rect x="3" y="7" width="18" height="13" rx="2" />
              <path d="m8 3 4 4 4-4M8 20v1m8-1v1" />
            </svg>
            <p className="whitespace-nowrap text-sm leading-tight">
              <span className="font-semibold tabular-nums text-slate-100">{tvCount}</span>
              <span className="ml-1 text-slate-400">Serie TV</span>
            </p>
          </div>

          <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4 shrink-0 text-amber-400">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="2" />
              <path d="M12 3v7m9 2h-7" />
            </svg>
            <p className="whitespace-nowrap text-sm leading-tight">
              <span className="font-semibold tabular-nums text-slate-100">{editionCount}</span>
              <span className="ml-1 text-slate-400">Edizioni fisiche</span>
            </p>
          </div>
        </div>
      </div>

      <MovieCatalog movies={catalogMovies} collections={collections} />
    </main>
  );
}