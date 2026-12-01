import { Prisma, type OmdbTitle } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type OmdbResponse = {
  Response: string;
  Error?: string;
  Title?: string;
  Poster?: string;
  Type?: string;
  Year?: string;
  Rated?: string;
  Released?: string;
  Genre?: string;
  Director?: string;
  Writer?: string;
  Plot?: string;
  Actors?: string;
  Runtime?: string;
  Country?: string;
  imdbRating?: string;
  imdbVotes?: string;
  Metascore?: string;
  Ratings?: { Source?: string; Value?: string }[];
};

export type OmdbDetails = {
  title: string | null;
  poster: string | null;
  type: string | null;
  year: string | null;
  rated: string | null;
  released: string | null;
  genres: string | null;
  director: string | null;
  writers: string | null;
  plot: string | null;
  cast: string | null;
  runtime: string | null;
  country: string | null;
  rating: string | null;
  votes: string | null;
  metascore: string | null;
  ratings: { source: string; value: string }[];
};

export type OmdbDetailsResult =
  | { kind: "details"; details: OmdbDetails }
  | { kind: "unavailable"; message: string };

function valueOrNull(value: string | undefined) {
  return value && value !== "N/A" ? value : null;
}

export async function fetchOmdbDetails(imdbId: string): Promise<OmdbDetailsResult> {
  const apiKey = process.env.OMDB_API_KEY;
  if (!apiKey) {
    return {
      kind: "unavailable",
      message: "Configura OMDB_API_KEY nel file .env per visualizzare i dettagli.",
    };
  }

  const url = new URL("https://www.omdbapi.com/");
  url.searchParams.set("apikey", apiKey);
  url.searchParams.set("i", imdbId);
  url.searchParams.set("plot", "full");

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (response.status === 401) {
      return {
        kind: "unavailable",
        message: "OMDb ha rifiutato la chiave API. Verifica che sia corretta e attiva in web/.env.",
      };
    }
    if (!response.ok) {
      console.error(`OMDb returned HTTP ${response.status} for ${imdbId}.`);
      return { kind: "unavailable", message: "I dettagli OMDb non sono al momento disponibili." };
    }

    const data = await response.json() as OmdbResponse;
    if (data.Response !== "True") {
      return {
        kind: "unavailable",
        message: data.Error ?? "I dettagli non sono disponibili per questo titolo.",
      };
    }

    return {
      kind: "details",
      details: {
        title: valueOrNull(data.Title),
        poster: valueOrNull(data.Poster),
        type: valueOrNull(data.Type),
        year: valueOrNull(data.Year),
        rated: valueOrNull(data.Rated),
        released: valueOrNull(data.Released),
        genres: valueOrNull(data.Genre),
        director: valueOrNull(data.Director),
        writers: valueOrNull(data.Writer),
        plot: valueOrNull(data.Plot),
        cast: valueOrNull(data.Actors),
        runtime: valueOrNull(data.Runtime),
        country: valueOrNull(data.Country),
        rating: valueOrNull(data.imdbRating),
        votes: valueOrNull(data.imdbVotes),
        metascore: valueOrNull(data.Metascore),
        ratings: (data.Ratings ?? [])
          .filter((rating): rating is { Source: string; Value: string } =>
            Boolean(rating.Source && rating.Value)
          )
          .map(({ Source, Value }) => ({ source: Source, value: Value })),
      },
    };
  } catch (error) {
    console.error(`OMDb request failed for ${imdbId}.`, error);
    return { kind: "unavailable", message: "Impossibile recuperare i dettagli da OMDb." };
  }
}

function parseCachedRatings(ratings: Prisma.JsonValue) {
  if (!Array.isArray(ratings)) return [];

  return ratings.flatMap((rating) => {
    if (typeof rating !== "object" || rating === null || Array.isArray(rating)) {
      return [];
    }

    const source = rating.source;
    const value = rating.value;
    if (typeof source !== "string" || typeof value !== "string") return [];
    return [{ source, value }];
  });
}

function detailsFromCache(cached: OmdbTitle): OmdbDetails {
  return {
    title: cached.title,
    poster: cached.poster,
    type: cached.type,
    year: cached.year,
    rated: cached.rated,
    released: cached.released,
    genres: cached.genre,
    director: cached.director,
    writers: cached.writer,
    plot: cached.plot,
    cast: cached.actors,
    runtime: cached.runtime,
    country: cached.country,
    rating: cached.imdbRating,
    votes: cached.imdbVotes,
    metascore: cached.metascore,
    ratings: parseCachedRatings(cached.ratings),
  };
}

export async function getOmdbDetails(imdbId: string): Promise<OmdbDetailsResult> {
  const cached = await prisma.omdbTitle.findUnique({ where: { imdbId } });
  if (cached) {
    return { kind: "details", details: detailsFromCache(cached) };
  }

  const result = await fetchOmdbDetails(imdbId);
  if (result.kind === "unavailable") return result;

  const { details } = result;
  const ratings: Prisma.InputJsonArray = details.ratings.map(({ source, value }) => ({
    source,
    value,
  }));
  const cacheData = {
    title: details.title,
    poster: details.poster,
    type: details.type,
    year: details.year,
    rated: details.rated,
    released: details.released,
    runtime: details.runtime,
    country: details.country,
    genre: details.genres,
    director: details.director,
    writer: details.writers,
    actors: details.cast,
    plot: details.plot,
    imdbRating: details.rating,
    imdbVotes: details.votes,
    metascore: details.metascore,
    ratings,
  };

  await prisma.omdbTitle.upsert({
    where: { imdbId },
    create: { imdbId, ...cacheData },
    update: {},
  });

  return result;
}
