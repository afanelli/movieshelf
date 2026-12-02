import { getOmdbDetails } from "../../web/lib/omdb";
import { prisma } from "../../web/lib/prisma";

const REQUEST_DELAY_MS = 1_000;
const IMDB_ID_PATTERN = /^tt\d{7,}$/;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  if (!process.env.OMDB_API_KEY) {
    throw new Error("Configura OMDB_API_KEY in web/.env prima di avviare il comando.");
  }

  const movies = await prisma.movie.findMany({
    where: { imdbId: { not: null } },
    select: { imdbId: true },
    distinct: ["imdbId"],
    orderBy: { imdbId: "asc" },
  });
  const imdbIds = [
    ...new Set(
      movies
        .map(({ imdbId }) => imdbId?.trim())
        .filter((imdbId): imdbId is string => Boolean(imdbId))
    ),
  ];

  if (imdbIds.length === 0) {
    console.log("Nessun film con IMDb ID trovato.");
    return;
  }

  const cachedTitles = await prisma.omdbTitle.findMany({
    where: { imdbId: { in: imdbIds } },
    select: { imdbId: true },
  });
  const cachedIds = new Set(cachedTitles.map(({ imdbId }) => imdbId));
  const missingIds = imdbIds.filter((imdbId) => !cachedIds.has(imdbId));

  if (missingIds.length === 0) {
    console.log(`Tutti i ${imdbIds.length} IMDb ID hanno già dati OMDb in cache.`);
    return;
  }

  console.log(
    `Recupero dati OMDb per ${missingIds.length} titoli senza cache (${imdbIds.length} IMDb ID totali).`
  );
  if (process.argv.includes("--dry-run")) {
    console.log("Anteprima completata: nessuna chiamata a OMDb effettuata.");
    return;
  }

  let saved = 0;
  const failures: { imdbId: string; message: string }[] = [];

  for (const [index, imdbId] of missingIds.entries()) {
    if (!IMDB_ID_PATTERN.test(imdbId)) {
      failures.push({ imdbId, message: "Formato IMDb ID non valido." });
      console.error(`[${index + 1}/${missingIds.length}] ${imdbId}: formato IMDb ID non valido.`);
      continue;
    }

    const result = await getOmdbDetails(imdbId);
    if (result.kind === "details") {
      saved += 1;
      console.log(`[${index + 1}/${missingIds.length}] Salvato ${imdbId}.`);
    } else {
      failures.push({ imdbId, message: result.message });
      console.error(`[${index + 1}/${missingIds.length}] ${imdbId}: ${result.message}`);
      if (result.message.startsWith("OMDb ha rifiutato la chiave API.")) {
        break;
      }
    }

    if (index < missingIds.length - 1) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  console.log(`Import completato: ${saved} salvati, ${failures.length} non recuperati.`);
  if (failures.length > 0) {
    console.error("I titoli non recuperati non sono stati messi in cache; puoi riprovare il comando.");
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error("Importazione OMDb non riuscita.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
