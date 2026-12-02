import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { prisma } from "@/lib/prisma";
import { getOmdbDetails } from "@/lib/omdb";
import WatchedToggle from "../../components/WatchedToggle";

export const dynamic = "force-dynamic";

type MovieDetailPageProps = {
  params: Promise<{ movieId: string }>;
};

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">{label}</h2>
      <div className="mt-1 text-slate-100">{children}</div>
    </section>
  );
}

export default async function MovieDetailPage({ params }: MovieDetailPageProps) {
  const { movieId } = await params;
  const movie = await prisma.movie.findUnique({
    where: { id: movieId },
    select: {
      id: true,
      title: true,
      mediaType: true,
      imdbId: true,
      watched: true,
    },
  });

  if (!movie) notFound();

  const omdbResult = movie.imdbId ? await getOmdbDetails(movie.imdbId) : null;
  const details = omdbResult?.kind === "details" ? omdbResult.details : null;
  const unavailableMessage = omdbResult?.kind === "unavailable"
    ? omdbResult.message
    : "Dettagli non disponibili senza IMDb ID.";
  const ratings = [
    ...(details?.rating
      ? [{
          source: "IMDb",
          value: `${details.rating}/10`,
          votes: details.votes,
        }]
      : []),
    ...(details?.metascore
      ? [{
          source: "Metascore",
          value: `${details.metascore}/100`,
          votes: null,
        }]
      : []),
    ...(details?.ratings
      .filter(({ source }) =>
        source !== "Internet Movie Database" && source !== "Metacritic"
      )
      .map((rating) => ({
        ...rating,
        votes: null,
      })) ?? []),
  ];

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-8 text-slate-100">
      <article className="relative rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-xl sm:p-8">
        <Link
          href="/"
          aria-label="Torna al catalogo"
          title="Torna al catalogo"
          className="absolute right-6 top-6 z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 text-slate-200 transition hover:bg-slate-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="h-5 w-5"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </Link>

        <header className="flex flex-col gap-6 border-b border-slate-700 pb-6 sm:flex-row sm:pr-12">
          <div className="relative aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-lg bg-slate-800 shadow-lg">
            {details?.poster ? (
              <Image
                src={details.poster}
                alt={`Poster di ${movie.title}`}
                fill
                sizes="160px"
                className="object-cover"
                priority
              />
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-center text-sm text-slate-400">
                Poster non disponibile
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-col justify-center">
            <p className="text-sm text-slate-400">
              {details?.type ?? (movie.mediaType === "TV_SERIES" ? "Serie TV" : "Film")}
              {details?.year ? ` · ${details.year}` : ""}
            </p>
            <h1 className="mt-2 text-3xl font-bold text-white">{movie.title}</h1>
            {movie.imdbId ? (
              <a
                href={`https://www.imdb.com/title/${encodeURIComponent(movie.imdbId)}/`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex text-sm text-sky-300 hover:underline"
              >
                Apri su IMDb ↗
              </a>
            ) : (
              <p className="mt-3 text-sm text-amber-300">
                IMDb ID non disponibile per questo titolo.
              </p>
            )}
            <WatchedToggle
              movieId={movie.id}
              title={movie.title}
              watched={movie.watched}
              showLabel
              className="mt-4 self-start"
            />
          </div>
        </header>

        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <DetailField label="Anno">
            {details?.year ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Tipo di titolo">
            {details?.type ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Classificazione età">
            {details?.rated ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Data di uscita">
            {details?.released ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Durata">
            {details?.runtime ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Paese">
            {details?.country ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Genere">
            {details?.genres ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Regia">
            {details?.director ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <DetailField label="Sceneggiatura">
            {details?.writers ?? <span className="text-slate-400">Non disponibile</span>}
          </DetailField>
          <div className="sm:col-span-2">
            <section>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                Valutazioni
              </h2>
              {ratings.length > 0 ? (
                <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {ratings.map(({ source, value, votes }) => (
                    <li
                      key={source}
                      className="rounded-lg border border-slate-700 bg-slate-800 p-4"
                    >
                      <p className="text-sm font-medium text-slate-300">{source}</p>
                      <p className="mt-1 text-2xl font-bold text-white">{value}</p>
                      {votes && (
                        <p className="mt-1 text-xs text-slate-400">{votes} voti</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-slate-400">Nessuna valutazione disponibile</p>
              )}
            </section>
          </div>
          <div className="sm:col-span-2">
            <DetailField label="Trama">
              {details?.plot ? (
                details.plot
              ) : (
                <span className="text-slate-400">{unavailableMessage}</span>
              )}
            </DetailField>
            {details && (
              <p className="mt-2 text-xs text-slate-500">Dati forniti da OMDb.</p>
            )}
          </div>
          <div className="sm:col-span-2">
            <DetailField label="Cast">
              {details?.cast ?? <span className="text-slate-400">Non disponibile</span>}
            </DetailField>
          </div>
        </div>

        <footer className="mt-8 border-t border-slate-700 pt-4 text-xs text-slate-500">
          Informazioni fornite da{" "}
          <a href="https://www.omdbapi.com/" target="_blank" rel="noreferrer" className="underline">
            OMDb API
          </a>
          {movie.imdbId && (
            <>
              {" "}tramite IMDb ID{" "}
              <a
                href={`https://www.imdb.com/title/${encodeURIComponent(movie.imdbId)}/`}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {movie.imdbId}
              </a>
              .
            </>
          )}
        </footer>
      </article>
    </main>
  );
}
