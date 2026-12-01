import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { readMyMoviesCsv } from "./csv-parser";

type Suggestion = {
  id?: string;
  l?: string;
  y?: number;
  q?: string;
  qid?: string;
};

type MatchResult = {
  movieId: string;
  title: string;
  year: number | null;
  mediaType: "MOVIE" | "TV_SERIES";
  status: "matched" | "ambiguous" | "not_found";
  imdbId: string | null;
  candidates: string;
};

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
const prisma = new PrismaClient({ adapter });

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function csvValue(value: string | number | null) {
  const text = value === null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

async function lookup(title: string) {
  const url = `https://v2.sg.media-imdb.com/suggestion/x/${encodeURIComponent(title).replace(/%20/g, "_")}.json`;
  const response = await fetch(url, {
    headers: { "user-agent": "MovieShelf-IMDb-Matcher/1.0" },
  });

  if (!response.ok) {
    throw new Error(`IMDb lookup failed with status ${response.status}`);
  }

  const payload = await response.json() as { d?: Suggestion[] };
  return payload.d ?? [];
}

async function main() {
  const apply = process.argv.includes("--apply");
  const csvRows = await readMyMoviesCsv(
    path.join(process.cwd(), "importer", "input", "mymovies.csv")
  );
  const csvIds = new Map<string, string[]>();

  for (const row of csvRows) {
    const imdbId = row.imdbId?.trim();
    if (!/^tt\d{7,}$/.test(imdbId) || imdbId === "tt0000000") continue;

    const key = `${normalize(row.title)}|${row.year ? String(Number(row.year) || "") : ""}`;
    const ids = csvIds.get(key) ?? [];
    if (!ids.includes(imdbId)) ids.push(imdbId);
    csvIds.set(key, ids);
  }

  const movies = await prisma.movie.findMany({
    where: { imdbId: null },
    select: {
      id: true,
      title: true,
      year: true,
      mediaType: true,
    },
    orderBy: { title: "asc" },
  });

  const results: MatchResult[] = [];

  for (const movie of movies) {
    await new Promise((resolve) => setTimeout(resolve, 100));

    const csvKey = `${normalize(movie.title)}|${movie.year ?? ""}`;
    const csvMatches = csvIds.get(csvKey) ?? [];

    let candidates: Suggestion[];
    if (csvMatches.length === 1) {
      candidates = [{
        id: csvMatches[0],
        l: movie.title,
        y: movie.year ?? undefined,
        qid: "csv",
      }];
    } else {
      try {
        candidates = await lookup(movie.title);
      } catch (error) {
        console.error(`Lookup failed for ${movie.title}: ${error instanceof Error ? error.message : error}`);
        candidates = [];
      }
    }

    const titleMatches = candidates.filter((candidate) =>
      /^tt\d+$/.test(candidate.id ?? "") &&
      normalize(candidate.l ?? "") === normalize(movie.title)
    );
    const yearMatches = movie.year
      ? titleMatches.filter((candidate) => candidate.y === movie.year)
      : titleMatches;

    let status: MatchResult["status"] = "not_found";
    let imdbId: string | null = null;

    if (yearMatches.length === 1) {
      status = "matched";
      imdbId = yearMatches[0].id ?? null;
    } else if (yearMatches.length > 1) {
      status = "ambiguous";
    }

    results.push({
      movieId: movie.id,
      title: movie.title,
      year: movie.year,
      mediaType: movie.mediaType,
      status,
      imdbId,
      candidates: titleMatches
        .map((candidate) => `${candidate.id ?? ""}|${candidate.l ?? ""}|${candidate.y ?? ""}|${candidate.qid ?? ""}`)
        .join(" ; "),
    });

    if (apply && status === "matched" && imdbId) {
      await prisma.movie.update({
        where: { id: movie.id },
        data: { imdbId },
      });
    }
  }

  const outputPath = path.join(process.cwd(), "importer", "output", "imdb-matches.csv");
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  const header = ["movieId", "title", "year", "mediaType", "status", "imdbId", "candidates"];
  const rows = results.map((result) => [
    result.movieId,
    result.title,
    result.year,
    result.mediaType,
    result.status,
    result.imdbId,
    result.candidates,
  ].map(csvValue).join(","));

  await fs.writeFile(outputPath, [header.join(","), ...rows].join("\n"), "utf8");

  const summary = {
    mode: apply ? "applied" : "dry-run",
    total: results.length,
    matched: results.filter((result) => result.status === "matched").length,
    ambiguous: results.filter((result) => result.status === "ambiguous").length,
    notFound: results.filter((result) => result.status === "not_found").length,
    outputPath,
  };

  console.log(JSON.stringify(summary, null, 2));
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
