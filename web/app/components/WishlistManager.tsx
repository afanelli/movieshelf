"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { deleteWishlistItem, saveWishlistItem } from "../actions";

type Item = {
  id: string; title: string; year: number | null; director: string | null;
  imdbId: string | null; coverUrl: string | null;
  status: "TO_EVALUATE" | "TO_BUY" | "ON_THE_WAY"; platforms: string[];
  format: "DVD" | "BLURAY" | "UHD4K" | "HDDVD" | "VHS" | "OTHER" | null;
  edition: string | null; createdAt: string;
};

const statusLabels = { TO_EVALUATE: "Da valutare", TO_BUY: "Da comprare", ON_THE_WAY: "In arrivo" };
const statusStyles = {
  TO_EVALUATE: "border-violet-500/30 bg-violet-500/10 text-violet-200",
  TO_BUY: "border-amber-500/30 bg-amber-500/10 text-amber-200",
  ON_THE_WAY: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
};
const cardStatusStyles = {
  TO_EVALUATE: "border-violet-500/30 bg-violet-950/20",
  TO_BUY: "border-amber-500/30 bg-amber-950/20",
  ON_THE_WAY: "border-emerald-500/30 bg-emerald-950/20",
};
const formatLabels: Record<NonNullable<Item["format"]>, string> = {
  DVD: "DVD", BLURAY: "Blu-ray", UHD4K: "4K UHD", HDDVD: "HD DVD", VHS: "VHS", OTHER: "Altro",
};
const knownPlatforms = ["Amazon", "Vinted", "eBay", "Subito", "DVD-Store", "IBS"];

function WishlistCard({
  item,
  isSaving,
  onEdit,
  onRemove,
}: {
  item: Item;
  isSaving: boolean;
  onEdit: (item: Item) => void;
  onRemove: (item: Item) => void;
}) {
  return (
    <article className={`flex min-w-0 items-stretch gap-3 rounded-2xl border p-3 transition-colors sm:gap-5 sm:p-4 ${cardStatusStyles[item.status]}`}>
      {item.coverUrl ? (
        <img src={item.coverUrl} alt={`Copertina di ${item.title}`} className="h-[104px] w-[72px] shrink-0 self-start rounded-lg object-cover shadow-md sm:h-[120px] sm:w-[82px]" />
      ) : (
        <div aria-hidden="true" className="flex h-[104px] w-[72px] shrink-0 items-center justify-center self-start rounded-lg border border-slate-700 bg-slate-950 text-slate-600 sm:h-[120px] sm:w-[82px]">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className="h-8 w-8"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M7 3v18M17 3v18M3 8h4m-4 8h4m10-8h4m-4 8h4" /></svg>
        </div>
      )}
      <div className="flex min-w-0 flex-1 items-stretch gap-2 sm:gap-4">
        <div className="min-w-0 flex-1 py-0.5">
          <h3 className="break-words text-base font-semibold leading-snug text-white sm:text-lg">
            {item.title}{item.year && <span className="ml-1.5 whitespace-nowrap text-sm font-normal text-slate-400">({item.year})</span>}
          </h3>
          {item.director && <p className="mt-1 break-words text-sm text-slate-400">Regia: {item.director}</p>}
          {(item.format || item.edition) && <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {item.format && <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs text-slate-200">{formatLabels[item.format]}</span>}
            {item.edition && <span className="break-words rounded-md bg-slate-800 px-2.5 py-1 text-xs text-slate-200">{item.edition}</span>}
          </div>}
          {item.platforms.length > 0 && <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-xs text-slate-400">{item.status === "ON_THE_WAY" ? "Acquistato su:" : "Visto su:"}</span>
            {item.platforms.map((platform) => <span key={platform} className="break-words rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-400">{platform}</span>)}
          </div>}
        </div>
        <aside className="flex shrink-0 flex-col items-end justify-between gap-3 py-0.5">
          <span className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${statusStyles[item.status]}`}>
            {statusLabels[item.status]}
          </span>
          <div className="flex gap-1.5">
            <button type="button" disabled={isSaving} onClick={() => onEdit(item)} aria-label={`Modifica ${item.title}`} title="Modifica" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-sky-300 transition hover:bg-slate-800 hover:text-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></svg>
            </button>
            <button type="button" disabled={isSaving} onClick={() => onRemove(item)} aria-label={`Rimuovi ${item.title}`} title="Rimuovi" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-rose-300 transition hover:bg-slate-800 hover:text-rose-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 disabled:cursor-not-allowed disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-4 w-4"><path d="m18 6-12 12M6 6l12 12" /></svg>
            </button>
          </div>
        </aside>
      </div>
    </article>
  );
}

export default function WishlistManager({ items }: { items: Item[] }) {
  const router = useRouter();
  const saveInFlight = useRef(false);
  const [formOpen, setFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);
  const [platformInput, setPlatformInput] = useState("");
  const [platformInputOpen, setPlatformInputOpen] = useState(false);
  const [error, setError] = useState("");
  const platforms = useMemo(() => [...new Set([...knownPlatforms, ...items.flatMap((item) => item.platforms), ...selectedPlatforms])].sort(), [items, selectedPlatforms]);
  const itemsOnTheWay = items.filter((item) => item.status === "ON_THE_WAY");
  const otherItems = items.filter((item) => item.status !== "ON_THE_WAY");

  function startEdit(item?: Item) {
    if (saveInFlight.current) return;
    setFormOpen(true);
    setEditing(item ?? null);
    setSelectedPlatforms(item?.platforms ?? []);
    setPlatformInput("");
    setPlatformInputOpen(false);
    setError("");
    document.getElementById("wishlist-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function addPlatform() {
    if (saveInFlight.current) return;
    const value = platformInput.trim();
    if (!value) return;
    const existingPlatform = platforms.find((platform) => platform.toLowerCase() === value.toLowerCase());
    const platformToSelect = existingPlatform ?? value;
    setSelectedPlatforms((current) => current.some((platform) => platform.toLowerCase() === platformToSelect.toLowerCase())
      ? current
      : [...current, platformToSelect]);
    setPlatformInput("");
    setPlatformInputOpen(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveInFlight.current) return;
    setError("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    saveInFlight.current = true;
    setIsSaving(true);
    try {
      const result = await saveWishlistItem(formData);
      if (result.kind === "error") { setError(result.message); return; }
      setEditing(null);
      setFormOpen(false);
      setSelectedPlatforms([]);
      setPlatformInputOpen(false);
      form.reset();
      router.refresh();
    } catch {
      setError("Salvataggio non riuscito. Riprova.");
    } finally {
      saveInFlight.current = false;
      setIsSaving(false);
    }
  }

  async function remove(item: Item) {
    if (saveInFlight.current) return;
    if (!window.confirm(`Rimuovere “${item.title}” dalla wishlist?`)) return;
    const result = await deleteWishlistItem(item.id);
    if (result.kind === "error") setError(result.message);
    else { if (editing?.id === item.id) { setEditing(null); setFormOpen(false); } router.refresh(); }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 pb-8 pt-8 text-slate-100 sm:px-8">
      <header className="mb-8 text-center">
        <p className="mb-2 text-[0.7rem] font-bold tracking-[0.28em] text-sky-400">MOVIESHELF</p>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Wishlist</h1>
        <span aria-hidden="true" className="mx-auto mt-4 block h-[3px] w-[54px] rounded-full bg-blue-500" />
        <p className="mt-2 text-sm text-slate-400">Film che vorresti aggiungere alla tua collezione.</p>
      </header>

      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm text-slate-400">{items.length} {items.length === 1 ? "titolo" : "titoli"}</span>
        {!formOpen && <button type="button" onClick={() => startEdit()} aria-label="Aggiungi film" title="Aggiungi film" className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500 text-slate-950 transition hover:bg-sky-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5"><path d="M12 5v14M5 12h14" /></svg>
        </button>}
      </div>

      {formOpen && <section id="wishlist-form" className="mb-8 scroll-mt-24 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6">
        <form key={editing?.id ?? "new"} onSubmit={submit} aria-busy={isSaving} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <fieldset disabled={isSaving} className="contents">
          <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-3">
            <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm text-slate-300">IMDb ID<input name="imdbId" defaultValue={editing?.imdbId ?? ""} placeholder="tt0133093" className="w-full max-w-56 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-sky-400" /></label>
            <button type="button" onClick={() => { setFormOpen(false); setEditing(null); setError(""); }} aria-label="Chiudi il modulo" title="Chiudi" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-700 text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-4 w-4"><path d="m18 6-12 12M6 6l12 12" /></svg>
            </button>
          </div>
          <label className="flex flex-col gap-1.5 text-sm text-slate-300">Titolo<input name="title" defaultValue={editing?.title} placeholder="Recuperato da IMDb ID, se disponibile" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-sky-400" /></label>
          <label className="flex flex-col gap-1.5 text-sm text-slate-300">Regia<input name="director" defaultValue={editing?.director ?? ""} placeholder="Recuperata da IMDb ID, se disponibile" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-sky-400" /></label>
          <label className="flex flex-col gap-1.5 text-sm text-slate-300">Anno<input name="year" type="number" min="1" max="9999" defaultValue={editing?.year ?? ""} placeholder="Es. 1999" className="w-full max-w-32 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-sky-400" /></label>
          <p className="text-xs text-slate-400 sm:col-span-2 lg:col-span-3">Con un IMDb ID valido, titolo, anno, regia e copertina vengono recuperati automaticamente da OMDb. Puoi comunque inserire o correggere i dati manualmente.</p>
          <label className="flex flex-col gap-1.5 text-sm text-slate-300">Stato<select name="status" defaultValue={editing?.status ?? "TO_BUY"} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"><option value="TO_EVALUATE">Da valutare</option><option value="TO_BUY">Da comprare</option><option value="ON_THE_WAY">In arrivo</option></select></label>
          <label className="flex flex-col gap-1.5 text-sm text-slate-300">Formato<select name="format" defaultValue={editing?.format ?? ""} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"><option value="">Non specificato</option>{Object.entries(formatLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="flex flex-col gap-1.5 text-sm text-slate-300">Edizione<input name="edition" defaultValue={editing?.edition ?? ""} placeholder="Steelbook, Limited…" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-sky-400" /></label>
          <fieldset className="sm:col-span-2 lg:col-span-3">
            <legend className="mb-2 text-sm text-slate-300">Visto su:</legend>
            <div className="flex flex-wrap items-center gap-2">
              {platforms.map((platform) => <label key={platform} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${selectedPlatforms.includes(platform) ? "border-sky-400 bg-sky-400/15 text-sky-100" : "border-slate-700 text-slate-400 hover:border-slate-500"}`}><input className="sr-only" type="checkbox" name="platform" value={platform} checked={selectedPlatforms.includes(platform)} onChange={(event) => setSelectedPlatforms((current) => event.target.checked ? [...current, platform] : current.filter((value) => value !== platform))} />{platform}</label>)}
              {!platformInputOpen ? (
                <button type="button" onClick={() => setPlatformInputOpen(true)} aria-label="Aggiungi una piattaforma" title="Aggiungi piattaforma" className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-slate-600 text-slate-300 transition hover:border-sky-400 hover:text-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
                </button>
              ) : (
                <div className="flex w-full max-w-sm gap-2 sm:w-auto">
                  <input autoFocus value={platformInput} onChange={(event) => setPlatformInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addPlatform(); } }} placeholder="Nome piattaforma" aria-label="Nome piattaforma" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-400" />
                  <button type="button" onClick={addPlatform} disabled={!platformInput.trim()} className="rounded-lg border border-slate-700 px-3 text-sm text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">Salva</button>
                </div>
              )}
            </div>
          </fieldset>
          </fieldset>
          {error && <p role="alert" className="sm:col-span-2 lg:col-span-3 text-sm text-rose-300">{error}</p>}
          <div className="flex justify-end sm:col-span-2 lg:col-span-3"><button type="submit" disabled={isSaving} className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-wait disabled:opacity-70">{isSaving && <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4 animate-spin"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>}{isSaving ? "Salvataggio…" : editing ? "Salva modifiche" : "Aggiungi film"}</button></div>
        </form>
      </section>}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 px-6 py-14 text-center">
          <p className="text-lg font-medium text-slate-200">La wishlist è vuota</p>
          <p className="mt-1 text-sm text-slate-400">Aggiungi un film che vorresti comprare.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {otherItems.length > 0 && <section aria-labelledby="wishlist-to-buy-heading">
            <div className="mb-3 flex items-baseline justify-between border-b border-slate-800 pb-2">
              <h2 id="wishlist-to-buy-heading" className="text-lg font-semibold text-white">Da valutare e da comprare ({otherItems.length})</h2>
            </div>
            <div className="grid gap-3">{otherItems.map((item) => <WishlistCard key={item.id} item={item} isSaving={isSaving} onEdit={startEdit} onRemove={remove} />)}</div>
          </section>}
          {itemsOnTheWay.length > 0 && <section aria-labelledby="wishlist-on-the-way-heading">
            <div className="mb-3 flex items-baseline justify-between border-b border-slate-800 pb-2">
              <h2 id="wishlist-on-the-way-heading" className="text-lg font-semibold text-white">In arrivo ({itemsOnTheWay.length})</h2>
            </div>
            <div className="grid gap-3">{itemsOnTheWay.map((item) => <WishlistCard key={item.id} item={item} isSaving={isSaving} onEdit={startEdit} onRemove={remove} />)}</div>
          </section>}
        </div>
      )}
    </main>
  );
}
