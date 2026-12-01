import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type MediaType } from "@prisma/client";

type MatchRow = {
  movieId: string;
  title: string;
  year: string;
  mediaType: string;
  status: string;
  imdbId: string;
};

type MovieUpdate = {
  movieId: string;
  title: string;
  year: number | null;
  mediaType: MediaType;
  imdbId: string;
};

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
const prisma = new PrismaClient({ adapter });
const IMDb_ID_PATTERN = /^tt\d{7,}$/;
const MEDIA_TYPES = new Set<MediaType>(["MOVIE", "TV_SERIES"]);

function parseYear(value: string, line: number) {
  if (!value) return null;
  const year = Number(value);
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new Error(`Riga ${line}: anno non valido "${value}".`);
  }
  return year;
}

async function main() {
  const fileArgumentIndex = process.argv.indexOf("--file");
  const fileArgument = fileArgumentIndex >= 0 ? process.argv[fileArgumentIndex + 1] : null;
  if (fileArgumentIndex >= 0 && !fileArgument) {
    throw new Error("Specifica il percorso dopo --file.");
  }

  const filePath = path.resolve(
    process.cwd(),
    fileArgument ?? path.join("importer", "output", "imdb-matches.csv")
  );
  const csv = await fs.readFile(filePath, "utf8");
  const records = parse(csv, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
  }) as MatchRow[];

  if (records.length === 0) {
    throw new Error("Il report IMDb è vuoto.");
  }

  const requiredColumns = ["movieId", "title", "year", "mediaType", "status", "imdbId", "candidates"];
  const headers = Object.keys(records[0]);
  const missingColumns = requiredColumns.filter((column) => !headers.includes(column));
  if (missingColumns.length > 0) {
    throw new Error(`Colonne mancanti nel report: ${missingColumns.join(", ")}.`);
  }

  const updates: MovieUpdate[] = [];

  records.forEach((row, index) => {
    if (row.status !== "matched") return;

    const line = index + 2;
    if (!row.movieId || !row.title) {
      throw new Error(`Riga ${line}: movieId e titolo sono obbligatori.`);
    }
    if (!IMDb_ID_PATTERN.test(row.imdbId) || row.imdbId === "tt0000000") {
      throw new Error(`Riga ${line}: inserisci un IMDb ID valido nella colonna imdbId.`);
    }
    if (!MEDIA_TYPES.has(row.mediaType as MediaType)) {
      throw new Error(`Riga ${line}: mediaType non valido "${row.mediaType}".`);
    }

    updates.push({
      movieId: row.movieId,
      title: row.title,
      year: parseYear(row.year, line),
      mediaType: row.mediaType as MediaType,
      imdbId: row.imdbId,
    });
  });

  if (updates.length === 0) {
    throw new Error('Nessuna riga con status "matched" e IMDb ID da applicare.');
  }

  const updateSummary = await prisma.$transaction(async (transaction) => {
    const pending: MovieUpdate[] = [];
    let unchanged = 0;

    for (const update of updates) {
      const movie = await transaction.movie.findUnique({
        where: { id: update.movieId },
        select: { id: true, title: true, year: true, mediaType: true, imdbId: true },
      });

      if (!movie) {
        throw new Error(`Il film della riga "${update.title}" non esiste più.`);
      }
      if (
        movie.title !== update.title ||
        movie.year !== update.year ||
        movie.mediaType !== update.mediaType
      ) {
        throw new Error(
          `I dati del film "${update.title}" non corrispondono più al database; report non applicato.`
        );
      }
      if (movie.imdbId && movie.imdbId !== update.imdbId) {
        throw new Error(
          `Il film "${update.title}" ha già un IMDb ID diverso (${movie.imdbId}); nessuna modifica applicata.`
        );
      }
      if (movie.imdbId === update.imdbId) {
        unchanged++;
      } else {
        pending.push(update);
      }
    }

    for (const update of pending) {
      await transaction.movie.update({
        where: { id: update.movieId },
        data: { imdbId: update.imdbId },
      });
    }

    return { applied: pending.length, unchanged };
  });

  console.log(JSON.stringify({
    report: filePath,
    eligible: updates.length,
    applied: updateSummary.applied,
    unchanged: updateSummary.unchanged,
    skipped: records.length - updates.length,
  }, null, 2));
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
