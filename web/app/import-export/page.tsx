import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function ImportExportPage() {
  const [standaloneEditionsCount, collectionGroups] = await Promise.all([
    prisma.physicalEdition.count({ where: { collectionId: null } }),
    prisma.physicalEdition.groupBy({
      by: ["collectionId"],
      where: { collectionId: { not: null } },
    }),
  ]);
  const exportRowsCount = standaloneEditionsCount + collectionGroups.length;

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-4 pb-8 pt-8 text-slate-100 sm:px-8">
      <header className="mb-8 text-center">
        <p className="mb-2 text-[0.7rem] font-bold tracking-[0.28em] text-sky-400">
          MOVIESHELF
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Import/Export</h1>
        <span aria-hidden="true" className="mx-auto mt-4 block h-[3px] w-[54px] rounded-full bg-blue-500" />
        <p className="mt-2 text-sm text-slate-400">Esporta la tua collezione in un file CSV.</p>
      </header>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Esportazione CSV</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
              Include titolo, formato, barcode e tipologia edizione. I film appartenenti a un cofanetto vengono riepilogati in una sola riga.
            </p>
            <p className="mt-4 inline-flex items-baseline gap-2 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2">
              <span className="text-2xl font-bold tabular-nums text-sky-200">{exportRowsCount.toLocaleString("it-IT")}</span>
              <span className="text-sm text-slate-400">{exportRowsCount === 1 ? "riga prevista nell’export" : "righe previste nell’export"}</span>
            </p>
          </div>
          <a
            href="/api/export/csv"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v3h14v-3" />
            </svg>
            Scarica CSV
          </a>
        </div>
      </section>
    </main>
  );
}
