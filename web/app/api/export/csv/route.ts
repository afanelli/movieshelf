import { prisma } from "@/lib/prisma";

const formatLabels: Record<string, string> = {
  DVD: "DVD",
  BLURAY: "Blu-ray",
  UHD4K: "UHD 4K",
  HDDVD: "HD DVD",
  VHS: "VHS",
  OTHER: "Altro",
};

const editionTypeLabels: Record<string, string> = {
  STANDARD: "Standard",
  STEELBOOK: "Steelbook",
  COLLECTOR: "Collector",
  DIGIBOOK: "Digibook",
  LIMITED: "Limitata",
  OTHER: "Altro",
};

type ExportRow = {
  title: string;
  format: string;
  barcode: string;
  editionType: string;
};

function quoteCsv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function joinDistinct(values: string[], labels: Record<string, string>) {
  return [...new Set(values)].map((value) => labels[value] ?? value).join(", ");
}

export async function GET() {
  const editions = await prisma.physicalEdition.findMany({
    orderBy: [{ movie: { title: "asc" } }, { createdAt: "asc" }],
    select: {
      id: true,
      barcode: true,
      format: true,
      editionType: true,
      isBoxSet: true,
      collectionName: true,
      movie: { select: { title: true } },
      collection: {
        select: {
          id: true,
          name: true,
          barcode: true,
        },
      },
    },
  });

  const rows: ExportRow[] = [];
  const editionsByCollection = new Map<string, typeof editions>();

  for (const edition of editions) {
    if (!edition.collection) {
      rows.push({
        title: edition.isBoxSet ? edition.collectionName?.trim() || edition.movie.title : edition.movie.title,
        format: formatLabels[edition.format] ?? edition.format,
        barcode: edition.barcode ?? "",
        editionType: editionTypeLabels[edition.editionType] ?? edition.editionType,
      });
      continue;
    }

    const collectionEditions = editionsByCollection.get(edition.collection.id) ?? [];
    collectionEditions.push(edition);
    editionsByCollection.set(edition.collection.id, collectionEditions);
  }

  for (const collectionEditions of editionsByCollection.values()) {
    const collection = collectionEditions[0]?.collection;
    if (!collection) continue;

    rows.push({
      title: collection.name,
      format: joinDistinct(collectionEditions.map((edition) => edition.format), formatLabels),
      barcode: collection.barcode ?? "",
      editionType: joinDistinct(collectionEditions.map((edition) => edition.editionType), editionTypeLabels),
    });
  }

  rows.sort((a, b) => a.title.localeCompare(b.title, "it"));

  const header = ["Titolo", "Formato", "Barcode", "Tipologia edizione"];
  const csv = [header, ...rows.map((row) => [row.title, row.format, row.barcode, row.editionType])]
    .map((row) => row.map(quoteCsv).join(";"))
    .join("\r\n");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");

  return new Response(`\uFEFF${csv}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="movieshelf-collezione-${timestamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
