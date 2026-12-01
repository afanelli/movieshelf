type OmdbResponse = {
  Response: string;
  Error?: string;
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
  otherRatings: { source: string; value: string }[];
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
    const response = await fetch(url, { next: { revalidate: 86400 } });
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
        otherRatings: (data.Ratings ?? [])
          .filter((rating): rating is { Source: string; Value: string } =>
            rating.Source !== "Internet Movie Database" &&
            rating.Source !== "Metacritic" &&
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
