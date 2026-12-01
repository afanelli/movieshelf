import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
const prisma = new PrismaClient({ adapter });

function csvValue(value: string | number | null) {
  const text = value === null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

async function main() {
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

  const outputPath = path.join(process.cwd(), "importer", "output", "no-match.csv");
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  const header = ["movieId", "title", "year", "mediaType", "status", "imdbId", "candidates"];
  const rows = movies.map((movie) => [
    movie.id,
    movie.title,
    movie.year,
    movie.mediaType,
    "not_found",
    "",
    "",
  ].map(csvValue).join(","));

  await fs.writeFile(outputPath, [header.join(","), ...rows].join("\n"), "utf8");
  console.log(`Film senza IMDb ID: ${movies.length}`);
  console.log(`File creato: ${outputPath}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
