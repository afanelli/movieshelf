import { prisma } from "@/lib/prisma";
import MovieCatalog from "./components/MovieCatalog";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [movies, collections] = await Promise.all([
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

  return (
    <main className="p-8">
      <div className="mb-8 text-center">
        <p className="mb-2 text-[0.7rem] font-bold tracking-[0.28em] text-sky-400">
          MOVIESHELF
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          La mia collezione
        </h1>
        <span aria-hidden="true" className="mx-auto mt-4 block h-[3px] w-[54px] rounded-full bg-blue-500" />
      </div>

      <MovieCatalog movies={catalogMovies} collections={collections} />
    </main>
  );
}
