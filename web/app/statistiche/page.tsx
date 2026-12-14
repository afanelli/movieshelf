import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type DistributionItem = { label: string; count: number };
type MetricTone = "blue" | "violet" | "emerald" | "amber" | "rose";
type MetricIconName = "film" | "series" | "edition" | "collection" | "runtime";

const metricTones: Record<MetricTone, { card: string; label: string; value: string }> = {
  blue: { card: "border-sky-900/70 bg-gradient-to-br from-sky-950/80 to-slate-900", label: "text-sky-300", value: "text-sky-100" },
  violet: { card: "border-violet-900/70 bg-gradient-to-br from-violet-950/80 to-slate-900", label: "text-violet-300", value: "text-violet-100" },
  emerald: { card: "border-emerald-900/70 bg-gradient-to-br from-emerald-950/75 to-slate-900", label: "text-emerald-300", value: "text-emerald-100" },
  amber: { card: "border-amber-900/70 bg-gradient-to-br from-amber-950/75 to-slate-900", label: "text-amber-300", value: "text-amber-100" },
  rose: { card: "border-rose-900/70 bg-gradient-to-br from-rose-950/75 to-slate-900", label: "text-rose-300", value: "text-rose-100" },
};

function MetricIcon({ name, tone }: { name: MetricIconName; tone: MetricTone }) {
  return (
    <span className={`flex h-12 w-12 shrink-0 items-center justify-center ${metricTones[tone].label}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-9 w-9">
        {name === "film" && <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M7 3v18M17 3v18M3 8h4m-4 8h4m10-8h4m-4 8h4" /></>}
        {name === "series" && <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="m8 3 4 4 4-4M8 20v1m8-1v1" /></>}
        {name === "edition" && <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v7m9 2h-7" /></>}
        {name === "collection" && <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>}
        {name === "runtime" && <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>}
      </svg>
    </span>
  );
}

function MetricCard({
  label,
  value,
  detail,
  suffix,
  tone,
  icon,
}: {
  label: string;
  value: number;
  detail?: string;
  suffix?: string;
  tone: MetricTone;
  icon?: MetricIconName;
}) {
  const colors = metricTones[tone];
  return (
    <article className={`min-w-0 rounded-2xl border ${colors.card} p-4 shadow-sm sm:p-5`}>
      <div className={icon ? "flex min-h-[4.5rem] items-center gap-3 sm:min-h-0 sm:flex-col sm:items-center sm:gap-2" : undefined}>
        {icon && <MetricIcon name={icon} tone={tone} />}
        <div className="min-w-0 sm:w-full sm:text-center">
          <p className={`break-words text-sm font-semibold leading-5 ${colors.label}`}>{label}</p>
          <p className={`mt-1 break-words text-2xl font-bold tabular-nums leading-tight ${colors.value} xl:text-3xl`}>
            {value.toLocaleString("it-IT")}
            {suffix && <span className="ml-1 text-base font-medium opacity-70">{suffix}</span>}
          </p>
          {detail && <p className="mt-1 break-words text-xs leading-5 text-slate-500">{detail}</p>}
        </div>
      </div>
    </article>
  );
}

function HighlightsPanel({ title, items }: { title: string; items: { label: string; value: string; detail?: string }[] }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {items.map(({ label, value, detail }) => (
          <article key={label} className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-2 text-xl font-bold text-white">{value}</p>
            {detail && <p className="mt-1 text-sm text-slate-400">{detail}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

function DecadeSpotlight({ decade, count }: { decade: string | null; count: number }) {
  return (
    <section className="flex min-h-full flex-col justify-center rounded-2xl border border-emerald-900/70 bg-gradient-to-br from-emerald-950/70 to-slate-900 p-5 shadow-sm sm:p-6">
      <h3 className="text-sm font-semibold text-emerald-300">Decennio più visto</h3>
      <p className="mt-3 text-3xl font-bold tracking-tight text-white">{decade ?? "—"}</p>
      <p className="mt-1 text-sm text-slate-400">
        {decade ? `${count} ${count === 1 ? "film visto" : "film visti"}` : "Non ci sono anni di uscita registrati per i film visti."}
      </p>
    </section>
  );
}

function parseOmdbRuntime(value: string | null | undefined) {
  if (!value) return null;
  const hoursAndMinutes = value.match(/(\d+)\s*(?:h|hr|hrs|hours?)(?:\s*(\d+)\s*min)?/i);
  if (hoursAndMinutes) return Number(hoursAndMinutes[1]) * 60 + Number(hoursAndMinutes[2] ?? 0);
  const minutes = value.match(/(\d+)\s*min/i);
  return minutes ? Number(minutes[1]) : null;
}

function decodeHtmlEntities(value: string) {
  const namedEntities: Record<string, string> = {
    "&amp;": "&",
    "&apos;": "'",
    "&quot;": '"',
    "&lt;": "<",
    "&gt;": ">",
  };

  return value.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|apos|quot|lt|gt));/gi, (entity, hex, decimal) => {
    if (hex || decimal) {
      const codePoint = Number.parseInt(hex ?? decimal, hex ? 16 : 10);
      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
    }
    return namedEntities[entity.toLowerCase()] ?? entity;
  });
}

function DistributionPanel({
  title,
  items,
  color = "bg-sky-400",
  note,
}: {
  title: string;
  items: DistributionItem[];
  color?: string;
  note?: string;
}) {
  const maxCount = Math.max(1, ...items.map(({ count }) => count));

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      {note && <p className="mt-1 text-xs leading-5 text-slate-400">{note}</p>}
      {items.length === 0 ? (
        <p className="mt-5 text-sm text-slate-400">Non ci sono ancora dati da mostrare.</p>
      ) : (
        <ul className="mt-5 space-y-4">
          {items.map(({ label, count }) => (
            <li key={label}>
              <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-slate-200" title={label}>{label}</span>
                <span className="shrink-0 font-medium tabular-nums text-slate-400">{count.toLocaleString("it-IT")}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${color}`}
                  style={{ width: `${(count / maxCount) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const pieColors = ["#a78bfa", "#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#94a3b8"];

function PieDistributionPanel({
  title,
  items,
  note,
}: {
  title: string;
  items: DistributionItem[];
  note?: string;
}) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  let accumulated = 0;
  const segments = items.map((item, index) => {
    const start = total === 0 ? 0 : accumulated / total * 360;
    accumulated += item.count;
    const end = total === 0 ? 0 : accumulated / total * 360;
    return `${pieColors[index % pieColors.length]} ${start}deg ${end}deg`;
  });
  const chartBackground = total > 0
    ? `conic-gradient(${segments.join(", ")})`
    : "#1e293b";

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      {note && <p className="mt-1 text-xs leading-5 text-slate-400">{note}</p>}
      <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <div
          role="img"
          aria-label={items.map(({ label, count }) => `${label}: ${count}`).join(", ")}
          className="h-36 w-36 shrink-0 rounded-full border-4 border-slate-900 shadow-lg"
          style={{ background: chartBackground }}
        />
        <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-1">
          {items.map(({ label, count }, index) => (
            <li key={label} className="flex min-w-0 items-center gap-2 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: pieColors[index % pieColors.length] }} />
              <span className="min-w-0 flex-1 truncate text-slate-300" title={label}>{label}</span>
              <span className="shrink-0 font-medium tabular-nums text-slate-100">
                {count.toLocaleString("it-IT")}
                <span className="ml-1 text-xs text-slate-500">
                  {total > 0 ? `${Math.round(count / total * 100)}%` : "0%"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function RatingPanel({
  imdbAverage,
  imdbCount,
  metascoreAverage,
  metascoreCount,
  bothRatingsCount,
  topRatedMovies,
  topRatedSeries,
}: {
  imdbAverage: number | null;
  imdbCount: number;
  metascoreAverage: number | null;
  metascoreCount: number;
  bothRatingsCount: number;
  topRatedMovies: { id: string; title: string; year: number | null; score: number }[];
  topRatedSeries: { id: string; title: string; year: number | null; score: number }[];
}) {
  const ratings = [
    { label: "IMDb · pubblico", score: imdbAverage, originalScore: null, count: imdbCount, color: "bg-amber-400" },
    {
      label: "Metascore · critica",
      score: metascoreAverage === null ? null : metascoreAverage / 10,
      originalScore: metascoreAverage,
      count: metascoreCount,
      color: "bg-violet-400",
    },
  ];

  return (
    <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/60 p-5 shadow-sm sm:p-6 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Critica e pubblico</h2>
          <p className="mt-1 text-xs leading-5 text-slate-400">Medie dei voti disponibili nei dati di OMDb.</p>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-950/60 px-3 py-1 text-xs text-slate-400">
          {bothRatingsCount} {bothRatingsCount === 1 ? "titolo con entrambi i voti" : "titoli con entrambi i voti"}
        </span>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {ratings.map(({ label, score, originalScore, count, color }) => {
          const normalizedScore = score ?? 0;
          return (
            <div key={label} className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
              <div className="flex items-end justify-between gap-3">
                <p className="text-sm font-medium text-slate-300">{label}</p>
                <p className="font-semibold tabular-nums text-white">
                  {score === null ? "—" : `${score.toLocaleString("it-IT", { maximumFractionDigits: 1 })}/10`}
                </p>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-800">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${normalizedScore * 10}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500"><span>0</span><span>10</span></div>
              <p className="mt-2 text-xs text-slate-500">
                Media su {count} {count === 1 ? "titolo valutato" : "titoli valutati"}
                {originalScore !== null && ` · Metascore originale ${originalScore.toLocaleString("it-IT", { maximumFractionDigits: 1 })}/100`}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-5 border-t border-slate-800 pt-4">
        <h3 className="text-sm font-semibold text-slate-200">Più apprezzati su IMDb</h3>
        <div className="mt-3 grid gap-5 md:grid-cols-2">
          {[
            { label: "Film", items: topRatedMovies },
            { label: "Serie TV", items: topRatedSeries },
          ].map(({ label, items }) => (
            <section key={label}>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</h4>
              {items.length === 0 ? (
                <p className="rounded-lg bg-slate-950/50 px-3 py-3 text-sm text-slate-500">Nessun voto disponibile.</p>
              ) : (
                <ol className="space-y-2">
                  {items.map(({ id, title, year, score }, index) => (
                    <li key={id} className="flex min-w-0 items-center gap-3 rounded-lg bg-slate-950/50 px-3 py-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-xs font-bold text-amber-300">{index + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-200" title={title}>{title}</span>
                        {year && <span className="text-xs text-slate-500">{year}</span>}
                      </span>
                      <span className="shrink-0 rounded-md bg-amber-400/15 px-2 py-1 text-sm font-bold tabular-nums text-amber-300">{score.toFixed(1)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}

function countDistribution(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].map(([label, count]) => ({ label, count }));
}

function topItems(values: string[], limit = 8) {
  return countDistribution(values)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "it"))
    .slice(0, limit);
}

export default async function StatisticsPage() {
  const [movies, collectionsCount] = await Promise.all([
    prisma.movie.findMany({
      select: {
        id: true,
        title: true,
        imdbId: true,
        mediaType: true,
        watched: true,
        runtime: true,
        year: true,
        director: true,
        editions: { select: { format: true } },
      },
    }),
    prisma.collection.count(),
  ]);

  const imdbIds = [...new Set(movies.flatMap((movie) => movie.imdbId ? [movie.imdbId] : []))];
  const omdbTitles = imdbIds.length > 0
    ? await prisma.omdbTitle.findMany({
        where: { imdbId: { in: imdbIds } },
        select: {
          imdbId: true,
          genre: true,
          director: true,
          actors: true,
          country: true,
          runtime: true,
          imdbRating: true,
          metascore: true,
        },
      })
    : [];
  const omdbById = new Map(omdbTitles.map((title) => [title.imdbId, title]));

  const films = movies.filter((movie) => movie.mediaType === "MOVIE");
  const series = movies.filter((movie) => movie.mediaType === "TV_SERIES");
  const filmDurations = films.flatMap((movie) => {
    const omdbRuntime = movie.imdbId ? parseOmdbRuntime(omdbById.get(movie.imdbId)?.runtime) : null;
    const minutes = omdbRuntime ?? movie.runtime;
    return minutes && minutes > 0 ? [{ id: movie.id, title: movie.title, year: movie.year, minutes }] : [];
  });
  const totalFilmMinutes = filmDurations.reduce((total, movie) => total + movie.minutes, 0);
  const editions = movies.flatMap((movie) => movie.editions);
  const watchedCount = movies.filter((movie) => movie.watched).length;
  const unwatchedCount = movies.length - watchedCount;

  const formatLabels: Record<string, string> = {
    DVD: "DVD",
    BLURAY: "Blu-ray",
    UHD4K: "4K UHD",
    HDDVD: "HD DVD",
    VHS: "VHS",
    OTHER: "Altro",
  };
  const formatOrder = ["DVD", "BLURAY", "UHD4K", "HDDVD", "VHS", "OTHER"];
  const formatCounts = new Map<string, number>();
  for (const edition of editions) {
    formatCounts.set(edition.format, (formatCounts.get(edition.format) ?? 0) + 1);
  }
  const formats = formatOrder.map((format) => ({
    label: formatLabels[format],
    count: formatCounts.get(format) ?? 0,
  }));

  const genres = topItems(
    movies.flatMap((movie) => {
      const genre = movie.imdbId ? omdbById.get(movie.imdbId)?.genre : null;
      return genre ? [...new Set(genre.split(",").map((item) => item.trim()).filter(Boolean))] : [];
    })
  );

  const decades = countDistribution(
    movies.flatMap((movie) => movie.year
      ? [`${Math.floor(movie.year / 10) * 10}–${Math.floor(movie.year / 10) * 10 + 9}`]
      : [])
  ).sort((a, b) => a.label.localeCompare(b.label, "it", { numeric: true }));

  const directors = topItems(
    movies.flatMap((movie) => {
      const director = movie.director?.trim() || (movie.imdbId ? omdbById.get(movie.imdbId)?.director : null);
      return director ? [...new Set(director.split(",").map((item) => item.trim()).filter(Boolean))] : [];
    })
  );
  const castMembers = topItems(
    movies.flatMap((movie) => {
      const cast = movie.imdbId ? omdbById.get(movie.imdbId)?.actors : null;
      return cast
        ? [...new Set(decodeHtmlEntities(cast).split(",").map((item) => item.trim()).filter(Boolean))]
        : [];
    }),
    5
  );
  const countries = topItems(
    movies.flatMap((movie) => {
      const country = movie.imdbId ? omdbById.get(movie.imdbId)?.country : null;
      return country ? [...new Set(country.split(",").map((item) => item.trim()).filter(Boolean))] : [];
    })
  );
  const watchedFilms = films.filter((movie) => movie.watched);
  const watchedGenres = topItems(
    watchedFilms.flatMap((movie) => {
      const genre = movie.imdbId ? omdbById.get(movie.imdbId)?.genre : null;
      return genre ? [...new Set(genre.split(",").map((item) => item.trim()).filter(Boolean))] : [];
    })
  );
  const watchedDirectors = topItems(
    watchedFilms.flatMap((movie) => {
      const director = movie.director?.trim() || (movie.imdbId ? omdbById.get(movie.imdbId)?.director : null);
      return director ? [...new Set(director.split(",").map((item) => item.trim()).filter(Boolean))] : [];
    }),
    5
  );
  const watchedDecades = countDistribution(
    watchedFilms.flatMap((movie) => movie.year
      ? [`${Math.floor(movie.year / 10) * 10}–${Math.floor(movie.year / 10) * 10 + 9}`]
      : [])
  ).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "it", { numeric: true }));
  const mostWatchedDecade = watchedDecades[0] ?? null;

  const datedMovies = movies
    .filter((movie): movie is (typeof movies)[number] & { year: number } => movie.year !== null)
    .sort((a, b) => a.year - b.year || a.title.localeCompare(b.title, "it"));
  const oldestMovie = datedMovies[0] ?? null;
  const newestMovie = datedMovies[datedMovies.length - 1] ?? null;
  const longestMovie = [...filmDurations].sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title, "it"))[0] ?? null;
  const shortestMovie = [...filmDurations].sort((a, b) => a.minutes - b.minutes || a.title.localeCompare(b.title, "it"))[0] ?? null;

  const imdbScores = movies.flatMap((movie) => {
    const rawScore = movie.imdbId ? omdbById.get(movie.imdbId)?.imdbRating : null;
    const score = rawScore ? Number(rawScore) : Number.NaN;
    return Number.isFinite(score) && score >= 0 && score <= 10
      ? [{ id: movie.id, title: movie.title, year: movie.year, mediaType: movie.mediaType, score }]
      : [];
  });
  const metascoreRatings = movies.flatMap((movie) => {
    const rawScore = movie.imdbId ? omdbById.get(movie.imdbId)?.metascore : null;
    const score = rawScore ? Number(rawScore) : Number.NaN;
    return Number.isFinite(score) && score >= 0 && score <= 100 ? [{ id: movie.id, score }] : [];
  });
  const metascoreValues = metascoreRatings.map(({ score }) => score);
  const metascoreMovieIds = new Set(metascoreRatings.map(({ id }) => id));
  const bothRatingsCount = imdbScores.filter(({ id }) => metascoreMovieIds.has(id)).length;
  const average = (values: number[]) => values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : null;
  const sortByRating = (a: typeof imdbScores[number], b: typeof imdbScores[number]) =>
    b.score - a.score || a.title.localeCompare(b.title, "it");
  const topRatedMovies = imdbScores
    .filter((movie) => movie.mediaType === "MOVIE")
    .sort(sortByRating)
    .slice(0, 5);
  const topRatedSeries = imdbScores
    .filter((movie) => movie.mediaType === "TV_SERIES")
    .sort(sortByRating)
    .slice(0, 5);

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 pb-8 pt-8 text-slate-100 sm:px-8">
      <header className="mb-8 text-center">
        <p className="mb-2 text-[0.7rem] font-bold tracking-[0.28em] text-sky-400">
          MOVIESHELF
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Statistiche</h1>
        <span aria-hidden="true" className="mx-auto mt-4 block h-[3px] w-[54px] rounded-full bg-blue-500" />
        <p className="mt-2 text-sm text-slate-400">Una panoramica della tua collezione fisica e dei titoli che contiene.</p>
      </header>

      <section aria-label="Riepilogo collezione" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard label="Film" value={films.length} tone="blue" icon="film" />
        <MetricCard label="Serie TV" value={series.length} tone="violet" icon="series" />
        <MetricCard label="Edizioni fisiche" value={editions.length} detail="Elementi registrati nel catalogo" tone="emerald" icon="edition" />
        <MetricCard label="Cofanetti" value={collectionsCount} tone="amber" icon="collection" />
        <MetricCard
          label="Durata dei film"
          value={totalFilmMinutes}
          suffix="min"
          detail={`${Math.floor(totalFilmMinutes / 60)} h ${totalFilmMinutes % 60} min · serie TV escluse`}
          tone="rose"
          icon="runtime"
        />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <HighlightsPanel
          title="Anni di uscita estremi"
          items={[
            {
              label: "Titolo più vecchio",
              value: oldestMovie ? String(oldestMovie.year) : "—",
              detail: oldestMovie?.title ?? "Anno non disponibile",
            },
            {
              label: "Titolo più recente",
              value: newestMovie ? String(newestMovie.year) : "—",
              detail: newestMovie?.title ?? "Anno non disponibile",
            },
          ]}
        />
        <HighlightsPanel
          title="Durate dei film"
          items={[
            {
              label: "Più lungo",
              value: longestMovie ? `${longestMovie.minutes} min` : "—",
              detail: longestMovie?.title ?? "Durata non disponibile",
            },
            {
              label: "Più breve",
              value: shortestMovie ? `${shortestMovie.minutes} min` : "—",
              detail: shortestMovie?.title ?? "Durata non disponibile",
            },
          ]}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <PieDistributionPanel title="Formati fisici" items={formats} note="Conteggio delle edizioni registrate per formato." />
        <PieDistributionPanel
          title="Stato di visione"
          items={[
            { label: "Visti", count: watchedCount },
            { label: "Da vedere", count: unwatchedCount },
          ]}
          note={`Basato sui ${movies.length.toLocaleString("it-IT")} titoli del catalogo.`}
        />
        <DistributionPanel title="Generi più presenti" items={genres} color="bg-amber-400" note="Un titolo può comparire in più generi; i conteggi quindi si sovrappongono." />
        <DistributionPanel title="Titoli per decennio" items={decades} color="bg-sky-400" note="Raggruppati in base all’anno di uscita registrato." />
        <DistributionPanel title="Registi più presenti" items={directors} color="bg-pink-400" />
        <DistributionPanel title="Attori e attrici più presenti" items={castMembers} color="bg-fuchsia-400" note="Conteggio dei titoli in cui compare ciascun interprete." />
        <DistributionPanel title="Paesi più presenti" items={countries} color="bg-cyan-400" note="Un titolo può essere associato a più paesi; i conteggi possono sovrapporsi." />
        <section aria-labelledby="watched-films-statistics" className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-950/40 p-4 sm:p-5 lg:col-span-2">
          <div>
            <h2 id="watched-films-statistics" className="text-xl font-semibold text-white">I film che hai visto</h2>
            <p className="mt-1 text-sm text-slate-400">Statistiche limitate ai film segnati come visti; le serie TV sono escluse.</p>
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <DistributionPanel title="Film visti per genere" items={watchedGenres} color="bg-amber-400" note="Un film può comparire in più generi." />
            <DistributionPanel title="Registi più visti" items={watchedDirectors} color="bg-pink-400" />
            <DecadeSpotlight decade={mostWatchedDecade?.label ?? null} count={mostWatchedDecade?.count ?? 0} />
          </div>
        </section>
        <RatingPanel
          imdbAverage={average(imdbScores.map(({ score }) => score))}
          imdbCount={imdbScores.length}
          metascoreAverage={average(metascoreValues)}
          metascoreCount={metascoreValues.length}
          bothRatingsCount={bothRatingsCount}
          topRatedMovies={topRatedMovies}
          topRatedSeries={topRatedSeries}
        />
      </div>
    </main>
  );
}
