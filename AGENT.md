# MovieShelf – Project Context & Development Handoff

> Ultimo aggiornamento: 2026-12-03
>
> Questo file descrive lo stato verificato direttamente nel repository.
> Prima di modificare il progetto, rileggi sempre il codice reale:
> le sezioni contrassegnate come già implementate possono evolvere.

## 1. Project overview

**MovieShelf** is a personal web application for cataloguing a physical movie collection, including DVDs, Blu-rays, 4K UHDs and TV series.

The application is intended to manage:
- Movies and TV series.
- Physical editions and their metadata.
- Barcodes (EAN).
- Movie and edition cover images.
- Box sets and collections containing multiple movies or editions.
- Search, filtering and different catalogue views.
- Import/export of catalogue data through CSV.

The goal is to have a personal, locally hosted catalogue that can be progressively extended without relying on tools such as Prisma Studio for everyday operations.

## 2. Technology stack

The project currently uses:

- **Frontend:** Next.js 16.2.12, React and TypeScript.
- **Backend/data access:** Prisma ORM.
- **Database:** PostgreSQL.
- **Database environment:** Docker Compose.
- **Local development:** Node.js and npm.
- **Images:** cover files are stored in `web/public/covers`; Next.js serves files present at startup as static assets and a Route Handler serves files added at runtime.
- **App icons:** `web/app/icon.svg` supplies the browser-tab icon; `web/app/manifest.ts` declares the Android home-screen icons in `web/public/icon-192.png` and `web/public/icon-512.png`.
- **Prisma adapter:** `@prisma/adapter-pg`, using `pg` and the `DATABASE_URL` environment variable.
- **Scripts:** TypeScript scripts executed with `tsx`.
- **Prisma configuration:** `prisma.config.ts`.
- **Deployment:** Docker multi-stage build for Next.js and ARM64 export to Raspberry Pi.

The project is developed locally on macOS.

## 3. Project directory structure

Verified source structure (generated files, dependencies and local data files are omitted):

```text
movieshelf/
├── AGENT.md
├── README.md
├── .gitignore
├── .dockerignore
├── Dockerfile
├── docker-compose.yml
├── .env.deploy.example
├── package.json
├── package-lock.json
├── prisma.config.ts
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── scripts/
│   └── deploy.ts
├── importer/
│   ├── input/
│   ├── output/
│   ├── backup/
│   ├── queries/
│   └── src/
│       ├── import-imdb-matches.ts
│       ├── export-missing-imdb.ts
│       ├── export-query.ts
│       └── export-queries.ts
└── web/
    ├── package.json
    ├── app/
    │   ├── actions.ts
    │   ├── layout.tsx
    │   ├── page.tsx
    │   ├── globals.css
    │   ├── favicon.ico
    │   ├── components/
    │   │   ├── AddCatalogItem.tsx
    │   │   ├── EditMovieForm.tsx
    │   │   └── MovieCatalog.tsx
    │   └── movies/[movieId]/page.tsx
    ├── lib/
    │   ├── prisma.ts
    │   ├── cover-images.ts
    │   └── omdb.ts
    └── public/
        └── covers/
```

Tool-specific skills and local configuration files are intentionally omitted. Recheck the repository before editing because files may change after this snapshot.

### Main file responsibilities

**`README.md`**
- Provides the brief project description.

**Root `.gitignore` and `.dockerignore`**
- Exclude local secrets, generated files, backups and non-application files from Git and Docker build contexts.

**Root `package.json`**
- Defines the importer, export, Prisma and deployment scripts.

**Root `.env.deploy.example`**
- Template for the local `.env.deploy` values required by the Raspberry Pi deployment script. Do not copy secrets into the example file.

**Root `docker-compose.yml` and `Dockerfile`**
- Define PostgreSQL and the Next.js web service, plus the production container build used for Raspberry Pi deployment.

**Root `.env`**
- Contains local environment variables, including `DATABASE_URL`.
- Must not be committed or exposed.

**`prisma.config.ts`**
- Supplies the Prisma schema path, migrations path and datasource URL.

**`prisma/schema.prisma`**
- Defines the database models, fields, enums and relationships.
- Changes to the data model should start here.
- After schema changes, regenerate the Prisma Client and apply the appropriate migration.

**`prisma/migrations/`**
- Stores the database migration history.

**`scripts/deploy.ts`**
- Builds and transfers the ARM64 web image to the Raspberry Pi and restarts the web service.

**`web/lib/prisma.ts`**
- Central Prisma Client initialization.
- Application code should reuse this client rather than creating a new Prisma Client instance in every component or request.

**`web/app/actions.ts`**
- Contains Next.js Server Actions for creating collections, adding and updating movies/editions, and loading OMDb poster data.

**`web/app/page.tsx`**
- Server-rendered catalogue entry point. Fetches movies, editions, collections and cached OMDb posters, then passes the data to `MovieCatalog`.

**`web/app/layout.tsx` and `web/app/globals.css`**
- Define the root document metadata and shared global styles.

**`web/app/components/MovieCatalog.tsx`**
- Main client-side catalogue component.
- Renders and filters catalogue entries, manages collection/detail modals and persists catalogue view state during navigation.
- Owns the search, filter, sort, catalogue-mode, layout and box-set-card controls.

**`web/app/components/AddCatalogItem.tsx` and `EditMovieForm.tsx`**
- Implement the add-item flow and movie/physical-edition edit modal.

**`web/package.json`**
- Defines the Next.js development, production start, build and lint commands.

**`web/app/movies/[movieId]/page.tsx`**
- Displays the movie detail page, its watched toggle and OMDb details through the server-side cache helper.

**`web/lib/omdb.ts`**
- Fetches and caches OMDb details server-side by IMDb ID.

**`web/lib/cover-images.ts`**
- Validates, stores and removes uploaded or remote cover images.

**`importer/src/import-imdb-matches.ts` and `export-missing-imdb.ts`**
- Export movies without an IMDb ID and import manually reviewed IMDb IDs.

**`web/public/covers/`**
- Contains downloaded cover images.
- Files are served directly by Next.js.
- Database `coverUrl` values should use paths such as `/covers/example.jpg`, not absolute filesystem paths.

**`importer/src/export-queries.ts`**
- Exports barcodes from `PhysicalEdition` into a CSV file.
- The current requirement is to export only the `barcode` column.
- Output location: `importer/output/barcodes.csv`.

**`importer/src/export-query.ts`**
- Runs a read-only SQL query from a file and serializes the result as CSV.

## 4. Data model and domain concepts

The central design decision is to distinguish between a logical movie, its physical copies and the collections to which those copies belong.

### Enums

- `MediaType`: `MOVIE`, `TV_SERIES`.
- `Format`: `DVD`, `BLURAY`, `UHD4K`, `HDDVD`, `VHS`, `OTHER`.
- `EditionType`: `STANDARD`, `STEELBOOK`, `COLLECTOR`, `DIGIBOOK`, `LIMITED`, `OTHER`.
- `Condition`: `NEW`, `LIKE_NEW`, `GOOD`, `FAIR`, `POOR`.

### Movie

Represents a logical title in the catalogue.

Examples:
- Matrix
- Matrix Reloaded
- Matrix Revolutions
- The Sopranos

It contains information such as:
- `id`, `title`, `originalTitle`, `mediaType` (defaults to `MOVIE`).
- `year`, `director`, `runtime`, `actors`.
- `imdbId` (optional and not unique; multiple Movie records may share it).
- `editions`, `createdAt`, `updatedAt`.

`mediaType` distinguishes between films and TV series. The project adopted an enum-based approach rather than using free text.

The intended user-facing categories are:
- Film
- Serie TV

### PhysicalEdition

Represents an actual physical edition/copy of a movie or TV series.

A single Movie can have multiple PhysicalEdition records.

- Identity and relationships: `id`, required `movieId` / `movie`, optional `collectionId` / `collection`.
- Edition data: `format`, optional `barcode`, `asin`, `seasonNumber`, `editionType`, `editionTitle`, `isBoxSet`, `collectionName`, `quantity` (defaults to 1).
- Cover and release data: `coverUrl`, `coverLocal`, `country`, `releaseDate`.
- Purchase and personal data: `purchaseDate`, `purchasePrice`, `location`, `condition`, `notes`, `myMoviesId`.
- Timestamps: `createdAt`, `updatedAt`.

The database does not enforce barcode uniqueness. Application actions check for duplicate barcodes when adding editions.

`seasonNumber` is a **string**, not an integer. This is intentional because season identifiers may contain values such as `6 - Parte 1` and `6 - Parte 2`.

Each PhysicalEdition belongs to one Movie and may optionally belong to a Collection.

### Collection

Represents a physical box set or collection containing multiple physical editions.
It has `id`, `name`, optional `barcode` and `coverUrl`, `editions`, `createdAt` and `updatedAt`.

Known Prisma model structure:

```prisma
model Collection {
  id        String   @id @default(uuid())
  name      String
  barcode   String?
  coverUrl  String?
  editions  PhysicalEdition[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
```

The relationship is between Collection and PhysicalEdition, not directly between Collection and Movie. Each collection contains editions, and each edition is linked to one logical movie.

This distinction matters because a collection contains physical editions, and those editions are linked to logical movies.

### OmdbTitle

Stores cached OMDb data independently of Movie, keyed by `imdbId`. Fields are `title`, `type`, `year`, `rated`, `released`, `runtime`, `country`, `genre`, `director`, `writer`, `actors`, `plot`, `poster`, `imdbRating`, `imdbVotes`, `metascore`, JSON `ratings` and `fetchedAt`. It has no direct Prisma relation to Movie; `Movie.imdbId` is the lookup key.

### Example: Matrix Ultimate Collection

The Matrix Ultimate Collection contains three films:
- Matrix
- Matrix Reloaded
- Matrix Revolutions

The correct conceptual structure is:

```text
Collection
└── Matrix Ultimate Collection
    ├── PhysicalEdition → Movie: Matrix
    ├── PhysicalEdition → Movie: Matrix Reloaded
    └── PhysicalEdition → Movie: Matrix Revolutions
```

Do not create an additional Movie record to represent the box set itself.

The individual films must remain independent Movie records, even when their physical editions belong to a collection.

### Example: The Sopranos

The Sopranos is represented as one logical TV series:
- Movie: I Soprano
- Multiple PhysicalEdition records, one per season/edition.

The season identifier is stored as a string to support special cases and split seasons.

## 5. Features already implemented or discussed

### 5.1 Main catalogue

The application has a main catalogue that retrieves Movie records and their PhysicalEdition records.

Previously implemented frontend capabilities:
- Copertine, Lista and Scaffale display modes (Scaffale is the fresh-visit default).
- Text search.
- Filtering by physical format.
- Filtering by media type.
- Sorting.
- Display of movie cover images.
- Switching between Tutti and Solo cofanetti catalogue modes.
- Collection cards and a collection detail modal.
- Collection modal context is restored when returning from a movie detail page opened inside that modal.
- A collapsed filter panel and a fixed add-item button.
- The home title is centered, with compact statistics chips using distinct icons.

Main implementation:
- `web/app/page.tsx`
- `web/app/components/MovieCatalog.tsx`
- `web/app/components/EditMovieForm.tsx`

### 5.2 Film and TV series distinction

The project uses the `mediaType` enum to distinguish films from TV series.

The catalogue filters include media type (`Tutti | Film | Serie TV`), physical-edition format, genre, director and country. Genre and country options come from cached OMDb metadata, with comma-separated values treated as individual options. The director filter is free text with autocomplete suggestions from cached OMDb and Movie record data; it matches partial names without case sensitivity.

The home-page statistics are:
- Number of films.
- Number of TV series.
- Number of physical editions.

`page.tsx` selects `mediaType` for every movie and passes it to `MovieCatalog`.
The list and card views use it to identify TV series and display season numbers.
The statistics count Movie records by media type and PhysicalEdition rows. “Visualizzati” counts the items rendered in the current catalogue mode and filters; a collection card can represent multiple editions.

### 5.3 Cover images

The application supports:
- Local cover paths such as `/covers/example.webp`.
- Remote HTTP/HTTPS URLs.
- Upload of JPEG, PNG or WebP files.

The cover subsystem is implemented in `web/lib/cover-images.ts`.
It includes:
- A maximum size of 8 MB.
- Signature-based JPEG, PNG and WebP validation.
- Public IPv4 SSRF checks for remote URLs.
- Redirect limits and download timeout.
- UUID filenames.
- Cleanup of newly downloaded files if a database action fails.

The local covers directory is:

`web/public/covers/`

Example database value:

`/covers/8cfa90a1-cf7b-409a-9fb9-b73a767f5b93.jpg`

Do not save paths such as `/Users/...` in the database.

Cover selection depends on the catalogue context:
- Collection cards use the Collection's `coverUrl`.
- Movie entries use their PhysicalEdition cover. For editions linked to a Collection, a cached OMDb poster is the fallback; a collection cover is not used as the movie cover.
- The collection modal uses an available edition cover for each movie, then its cached OMDb poster.

The collection relationship is nested under each edition, not directly under `Movie`. `page.tsx` selects collection `id`, `name` and `coverUrl`.

### 5.4 Barcode export

A utility script exports barcodes from `PhysicalEdition`.

The current requirement is a CSV with only one column:

```csv
barcode
7321958836156
7321961178472
...
```

Equivalent SQL:

```sql
SELECT barcode
FROM "PhysicalEdition"
WHERE barcode IS NOT NULL;
```

The script writes:

`importer/output/barcodes.csv`

The CSV should preserve barcode values as text, including possible leading zeros.

### 5.5 CSV import/export – planned functionality

The legacy one-off MyMovies database importer, automatic IMDb candidate matcher and cover scrape/import/download utilities have been removed. The old MyMovies CSV and its parser are no longer part of the repository. IMDb IDs can still be reviewed and imported manually using the remaining export/import utilities described below.

There is no complete generic GUI CSV import/export feature yet.

### 5.6 IMDb ID recovery

IMDb ID maintenance is manual:
- `importer/src/export-missing-imdb.ts` exports records that still have no IMDb ID.
- `importer/src/import-imdb-matches.ts` imports manually reviewed report rows.

Available commands:

```bash
npm run export:missing-imdb
npm run import:imdb-matches
```

IMDb IDs are not unique in the Movie model: alternate Movie records may share the same ID.

The database schema no longer has a unique constraint on `Movie.imdbId`.
Migration `20261201112134_imdb_id_not_unique` drops the old unique index.
It was applied to the local database; apply pending migrations to any other database with `npx prisma migrate deploy`.

To import manually completed rows from the existing report without regenerating it:

```bash
npm run import:imdb-matches
```

Set a row's `status` to `matched` and enter its value in `imdbId`; `candidates` can be empty.
To export the current movies without an IMDb ID to `importer/output/no-match.csv`, run:

```bash
npm run export:missing-imdb
```

The exported CSV uses the same columns. After filling in IDs, import it with:

```bash
npm run import:imdb-matches -- --file importer/output/no-match.csv
```

The importer validates IMDb ID format and database movie ID/title/year/media type.
It updates everything in one transaction, leaves existing identical IDs unchanged, and rejects conflicts without partially applying the report.

As a historical snapshot from 2026-12-01, the local database contained 400 movies: 395 with an IMDb ID and 5 without one. The latest `npm run export:missing-imdb` wrote those five records to `importer/output/no-match.csv`; re-query before relying on these counts.

### 5.7 Movie detail page and OMDb cache

The detail route is implemented at `web/app/movies/[movieId]/page.tsx`. Catalogue cards and collection movie entries link to it. It displays the OMDb poster, title type, year, age rating, release date, runtime, country, genre, director, writers, plot, cast, IMDb rating and votes, Metascore, and other OMDb ratings. Titles without an IMDb ID and unavailable OMDb data have explicit fallbacks. An accessible X in the detail card's top-right corner links back to the catalogue.

`web/lib/omdb.ts` retrieves details on demand using `OMDB_API_KEY`. For local development, set it in `web/.env`; in production, set it in the root `.env` in the Raspberry Pi deployment directory. Docker Compose passes it to the web container. The deployment script does not copy environment files or secrets. Successful responses are stored in the `OmdbTitle` Prisma model, keyed by IMDb ID; repeated Movie records sharing that IMDb ID reuse the same row. The database is the canonical cache: the external fetch uses `cache: "no-store"`, successful responses are read from the database on later visits, and failed/unavailable responses are not cached. There is no automatic expiration or refresh; a cached title remains as first fetched unless a deliberate refresh mechanism is added.

The catalogue page reads cached OMDb posters from `OmdbTitle` for all movie IMDb IDs without making OMDb requests. When an edit modal opens without a cached poster, a server action resolves the movie's OMDb details through `getOmdbDetails`: it calls OMDb only if the IMDb ID has no cached row, then stores the response in `OmdbTitle`. The edit modal uses the poster in its header and keeps each edition's own cover preview in that edition's section.
Watched status is stored on `Movie` (default `false`), not on physical editions or collections. The eye toggle is available below the IMDb link on the OMDb detail page.
The `20261202121453_add_movie_watched` migration adds the field and has been applied to the local database. Apply it in other environments with `npx prisma migrate deploy`.

Run `npm run omdb:backfill` from the project root to fetch OMDb details for unique IMDb IDs that are not yet cached. It loads configuration from `web/.env`, processes requests sequentially with a one-second delay, reports failures and exits with a non-zero status if any title could not be fetched. Failed titles are not cached and can be retried by running the command again. Pass `--dry-run` after `--` to preview how many titles need fetching without calling OMDb.

The `OmdbTitle` model stores normalized OMDb fields and all ratings in a JSON column. It is intentionally independent of `Movie`, because an IMDb ID can be present before its OMDb details have been fetched and can be shared by multiple Movie records.

Set `OMDB_API_KEY` in `web/.env` for local development and in the Raspberry Pi deployment directory's root `.env` for production; never print or commit the key. The cache migration is `20261201135942_add_omdb_title_cache`; it has been applied to the local database. Apply it to other environments with `npx prisma migrate deploy`, then regenerate Prisma Client when needed.

## 6. Configurable collection display

Collection display and modal behavior are implemented; preserve these rules when extending the catalogue.

### Required display modes

The catalogue has two main modes:

1. **Tutti**
2. **Solo cofanetti**

#### Mode A: Tutti

The implementation combines collection cards and standalone entries:
- A toggle controls whether collection cards are displayed.
- With collection cards enabled, standalone editions are shown with collection cards, ordered together by the selected sort.
- With collection cards disabled, all movie entries are shown individually, including editions linked to collections.
- Cards/list rows show the collection name as a prominent button that opens the collection modal.
- For a movie entry linked to a collection, its edition cover takes precedence, followed by its cached OMDb poster; the collection cover is not used as a fallback in this mode.

#### Mode B: Solo cofanetti

A collection-only mode and collection cards are implemented.
Selecting a card opens a modal showing:
- Collection cover and name.
- Distinct movies associated with the collection.
- Movie cover fallback, year and director.
- Season numbers for TV series editions.
- A button to add another film to that collection.

The modal does not currently expose all edition fields such as format, barcode, edition type and quantity.
In the collection modal, a movie's own edition cover is used first; if it is missing, its cached OMDb poster is the fallback.

The catalogue view, filters, sorting, active collection modal and scroll position are saved in `sessionStorage` and restored when returning from a movie detail page. Movie detail links use Next.js's default scroll-to-top behavior; the catalogue restores its prior state when revisited.
The dark, collapsible filter panel contains search, media type, physical-edition format, genre, director, country, watched status and catalogue mode controls. Watched status uses a segmented control with Da vedere, Visti and Tutti. The filter toggle, clear-filters icon, sorting control and view selector sit above the panel. Filter and catalogue state is restored after catalogue navigation.
The icon-only “Pulisci filtri” button sits beside the filter toggle and resets search, media type, format, genre, director, country, watched status and the “Mostra i cofanetti come schede” checkbox to their defaults, without changing the sort order or catalogue view.
The “Mostra i cofanetti come schede” checkbox sits beside the Catalog mode buttons, uses the same dark field styling and defaults to off for a fresh catalogue state. Its selected value is restored with the rest of the saved catalogue state.
When collection cards are enabled, active movie filters only show collections containing at least one matching movie; with no active filters, all collections remain visible.
The layout selector offers Copertine, Lista and Scaffale; Scaffale is the default for a fresh visit. The selected view is saved with the rest of the catalogue navigation state. Scaffale uses a responsive compact grid showing only the poster and title; the poster/title opens movie details, edit remains available as a small overlay action, and a box-set icon opens its collection modal. Collection tiles in this view show only their cover and name.

### Important edge cases

- Collection mode shows only `filteredCollections`; standalone/unassociated editions are not appended.
- In “Tutti”, enabling collection cards represents collected editions through collection cards; disabling them shows all editions individually.
- A movie with a collected edition and a standalone edition must keep both representations.
- A movie associated with more than one collection must preserve every relationship.
- Collection counting is based on distinct movie IDs, not edition count.

The collection-building implementation is `buildCollections()` in `MovieCatalog.tsx`.

### Data fetching

`page.tsx` selects collection details nested under each PhysicalEdition:

```ts
collection: {
  select: {
    id: true,
    name: true,
    coverUrl: true,
  },
},
```

Known collections are fetched separately. Prefer expanding the existing payload or reuse server-side queries rather than introducing N+1 requests.

## 7. New feature: add a movie through the graphical interface

This feature is implemented through `web/app/components/AddCatalogItem.tsx`.
The main catalogue provides a fixed circular “+” button at the lower right to open the add-item flow.

The form supports standalone additions, collection creation, existing collection selection, and multiple titles in sequence.

### Section 1: Movie information

Fields:
- Title (required).
- Media type: Film / Serie TV.
- Year.
- Director.

### Section 2: Physical edition

Fields:
- Format (DVD / Blu-ray / 4K UHD / other values supported by the existing schema).
- Barcode / EAN.
- `seasonNumber` for TV series, if applicable.
- Edition cover upload or URL.

### Section 3: Optional Collection

Fields:
- Collection name.
- Collection barcode.
- Collection cover.

The collection flow is separate from the standalone flow.

### Save behavior

The actual implementation is in `web/app/actions.ts` as Next.js Server Actions:
1. Validate the form.
2. Save/download the cover when provided.
3. Reject duplicate barcodes.
4. Search for movies by title and media type.
5. Ask the user to select an existing match instead of silently creating a duplicate.
6. Reuse the selected movie or create a new movie.
7. Optionally associate the edition with a collection.
8. Create the edition transactionally.
9. Revalidate `/` and refresh the catalogue.

Catalogue mutations use Server Actions. Cover image requests also use a Route Handler fallback at `/covers/[filename]` for files added after the server starts.

Current limitations:
- `saveMovie()` creates only format, barcode, cover, season and collection association.
- It does not yet set `editionType`, `editionTitle`, `quantity`, `isBoxSet` or `collectionName`.
- `updateMovie()` updates richer edition fields but does not modify collection associations.
- Collection reuse is based on an exact case-insensitive name match.

## 8. Other pending development tasks

The collection display scenarios described in section 6 are implemented; do not treat the old collection-mode/toggle fixes as open tasks.

Remaining implementation and quality tasks:

1. Expand the collection modal to expose edition-level details such as format, barcode, edition type and quantity.
2. Complete rich edition fields in `saveMovie()`.
3. Add editing to reassign or remove a physical edition's Collection.
4. Complete generic CSV import/export functionality, including exporting the catalogue to CSV.
5. Add catalogue export to PDF.
6. Improve duplicate detection and validation during import.
7. Add deletion functionality for movies, editions and collections.
8. Add regression tests for collection, sorting and filtering edge cases.
9. Improve movie creation with IMDb identification: allow entering an IMDb ID, fetch and cache OMDb details when one is provided, and suggest candidate IMDb IDs based on the entered movie data.
10. Rework the edition-cover section in the edit form: show the current cover URL as read-only, provide separate inputs for a replacement URL and a local image upload, preserve the current cover when neither replacement is supplied, and expose removal as a separate action. Keep the replacement inputs mutually exclusive and stacked vertically.
11. Add an independent backup and restore procedure for Raspberry Pi cover files; PostgreSQL dumps do not include images.

### Possible future features (not implemented)

- **Loan tracking:** add a nullable string such as `borrowedTo` to physical editions and collections, then add a catalogue filter to find items currently on loan.
- **Tags:** allow one or more user-defined text tags on physical editions and collections. Filter by selecting one or more existing tags; the filter itself should not be free-text.
- **On-demand plot translation:** let the user request an Italian translation while keeping the original plot available. The translation provider is undecided.
- **Additional OMDb fields:** consider displaying languages, awards, box office, DVD release date, production company and official website where available.
- **Shared physical editions:** consider a many-to-many relation between physical editions and movies so one physical item can contain multiple titles without duplicating edition records.
- **Collection statistics:** provide configurable summaries such as movie and edition counts, format totals (DVD, Blu-ray, etc.), and breakdowns by genre, director, year and other fields, presented as charts or tables to be decided.
- **Home library locations:** track where each physical edition is stored at home, such as room, bookcase and shelf, so it is easier to locate.
- **Format-specific physical-edition cover bands:** add asynchronous top and bottom bands with logos and colors based on the physical format. See the preliminary specification below; this feature is still under consideration and is not implemented.

#### Preliminary specification: format-specific cover bands

- The bands are derived from the physical edition's format, not from the movie's media type.
- Plan a distinct template for DVD, Blu-ray, 4K UHD, HD DVD and VHS. `OTHER` remains unmodified. Confirm the logo/reference artwork and the individual visual treatment for every format before implementation.
- Choose band colors, logos and proportions together and review previews before settling the designs. Existing Blu-ray covers for `Amabili resti`, `American History X` and `1997: fuga da New York` are visual references. DVD and other formats need their own references/logos.
- User-provided logo assets are preferred in SVG or transparent PNG. The Blu-ray mark can also be extracted from the existing reference covers if needed.
- The catalogue's current cover size of approximately 400 × 600 pixels is sufficient; support for larger source images is not required.
- Do not detect existing format bands in the first version. The user will select unbanded images for new editions. Automatically detecting covers that already have bands is a later improvement.
- Run image composition asynchronously in a periodic job on the Raspberry Pi; do not make image processing part of the movie-save request. Process one image at a time to limit CPU and memory use. The polling interval and deployment mechanism remain undecided.
- Store an internal processing status on `PhysicalEdition`; do not expose it as an editable frontend field. Planned statuses: `COMPLETED`, `WAITING`, `PROCESSING` and `FAILED`.
- Existing editions receive `COMPLETED` as the database migration default so existing covers are not changed on release. Set selected existing editions to `WAITING` manually with a targeted SQL query, after inspecting the matching rows with `SELECT`.
- New physical editions whose format has a configured template and whose cover is present start in `WAITING`; unsupported formats and `OTHER` remain `COMPLETED`. If a cover is added later to a supported format, enqueue it then.
- The job moves work from `WAITING` to `PROCESSING`, then to `COMPLETED` or `FAILED`. Failed work can be retried by returning it to `WAITING`. Processing work must be recoverable if the job stops, so no row remains stuck in `PROCESSING` indefinitely.
- Keep `coverUrl` as the unmodified original and add a separate `processedCoverUrl` for the decorated image. Display the processed image when available and otherwise display the original. Always regenerate from the original, never from an already processed image.
- Use a unique filename for each generated image because cover responses use immutable caching. If the source cover changes, clear the processed-image reference, return a supported format to `WAITING`, and safely clean up old derivatives after updating the database.
- Apply the status and processing to `PhysicalEdition`, including an edition marked as a box set. `Collection.coverUrl` is a separate group-level image with no physical format and remains out of scope until its behavior is defined.
- In production, write original and processed files to `/app/web/public/covers`, bind-mounted to `/home/kuco/movieshelf/covers` on the Raspberry Pi. The existing `/covers/[filename]` Route Handler serves files added after Next.js starts. A separate worker container must share the same mount.
- No one-time migration is needed for generated files if the job writes into the mounted directory. Continue to preserve and back up the host cover directory independently of PostgreSQL.
- Use an image-processing library compatible with the Linux ARM64 Docker deployment; Sharp is a candidate. Verify the ARM64 production build and keep processing concurrency at one.

## 9. Development environment and commands

### Start PostgreSQL

From the project root:

```bash
cd /Users/alessiomariofanelli/work/movieshelf
docker compose up -d postgres
```

### Start the frontend

```bash
cd /Users/alessiomariofanelli/work/movieshelf/web
npm run dev
```

Open:

`http://localhost:3000`

### Build and lint the frontend

```bash
cd /Users/alessiomariofanelli/work/movieshelf/web
npm run build
npm run lint
```

There is no automated test suite configured yet; the root `npm test` script is still a placeholder.

### Prisma Studio

From the project root:

```bash
npx prisma studio
```

Usually available at:

`http://localhost:5555`

### Regenerate Prisma Client

From the project root:

```bash
npx prisma generate
```

### Check migration status

```bash
npx prisma migrate status
```

### Run barcode export

From the project root:

```bash
npx tsx importer/src/export-queries.ts
```

### Populate the OMDb cache

From the project root, with `OMDB_API_KEY` and `DATABASE_URL` configured in `web/.env`:

```bash
npm run omdb:backfill
```

Use `npm run omdb:backfill -- --dry-run` to preview the number of uncached IMDb IDs without making external requests.

### Raspberry Pi deployment

Deployment is handled by `npm run deploy`.
The script:
- Builds a Docker image for `linux/arm64`.
- Exports it to `movieshelf-web.tar`.
- Transfers it to the Raspberry Pi with `scp`.
- Transfers the Compose file, but not environment files or secrets.
- Loads the image with `docker load`.
- Restarts the `web` service with `docker compose up -d --no-deps web`.
- Removes the local `movieshelf-web.tar` in `finally`, on success or failure, in both deployment modes.

The standard `npm run deploy` does not modify the Raspberry Pi database. To explicitly replace it with a custom-format dump of the local Compose database, run `npm run deploy -- --with-db`. This exports and verifies the local dump, waits for PostgreSQL to become healthy, stops `web`, and creates a timestamped Raspberry Pi backup. The backup must be non-empty and readable as a custom-format archive before the database is changed. If stopping `web` or creating/verifying the backup fails, the script attempts to start `web` with the unchanged database. It then recreates the database, restores the local dump, compares the row counts of `Movie`, `PhysicalEdition`, `Collection` and `OmdbTitle`, and starts `web`. If recreation, restore or verification fails, it attempts to restore the Raspberry Pi backup; after a successful rollback it restarts `web`. If rollback fails, the verified backup is retained and `web` stays stopped for recovery. Local database dump files and remote transfer files are temporary; the final Raspberry Pi backup is retained.

To preview the selected migrations without building or deploying the application, run `npm run deploy -- --check-migrations --migration <directory-name>`. To deploy the application and explicitly selected Prisma migrations without replacing Raspberry Pi data, pass `--with-migrations` and one or more `--migration <directory-name>` options, for example `npm run deploy -- --with-migrations --migration 20261214120000_add_wishlist`. Both commands check PostgreSQL and the Raspberry Pi `_prisma_migrations` history through a temporary SSH tunnel. The deploy aborts before applying anything if any pending local migration is not explicitly selected; then `prisma migrate deploy` applies the selected pending set and the script restarts `web` with the new image. The preview does not build, mutate the database, or restart the app. Neither command creates migrations or restores a local dump. Do not combine `--with-migrations` with `--with-db`.

Configure `.env.deploy` from `.env.deploy.example` with:
- `DEPLOY_HOST`
- `DEPLOY_REMOTE_DIR`

Set `OMDB_API_KEY` in a root `.env` file inside `DEPLOY_REMOTE_DIR` on the Raspberry Pi. This is separate from local `web/.env` and `.env.deploy`; neither is transferred by the deploy script. The Compose file passes the value into the web container.

The Docker setup uses:
- PostgreSQL 17.
- A separate persistent volume for database data.
- The Next.js standalone server on port 3000.
- A production image built with Node.js 22.

#### Cover image persistence

- On the Raspberry Pi, `/home/kuco/movieshelf/covers` is bind-mounted to `/app/web/public/covers`.
- Before the first deployment with this mount, inventory and copy every existing file from the running container's `/app/web/public/covers` into the host directory, then verify file counts, total size and checksums. Do not deploy with an empty mount or remove the source files before verification.
- Use `scripts/migrate_covers.py` for that one-time copy. It must run on the Raspberry Pi and requires Python 3, Docker CLI access to the running `movieshelf-web` container, and an existing `/home/kuco/movieshelf` parent directory. Transfer it from the project root using `scp scripts/migrate_covers.py <DEPLOY_HOST>:/tmp/migrate_covers.py`, replacing `<DEPLOY_HOST>` with the value configured in `.env.deploy`.
- During a maintenance window with uploads paused, run `ssh <DEPLOY_HOST> python3 /tmp/migrate_covers.py --dry-run` first. Review both ordered manifests and the complete copy/skip/conflict/extra plan. Only after approving that output, run `ssh <DEPLOY_HOST> python3 /tmp/migrate_covers.py --apply`. The script never overwrites or deletes cover files, aborts on collisions or destination extras, verifies the required December 3 cover and compares the complete final manifests. It creates the destination only when needed.
- `--apply` performs only the copy and verification; it does not deploy. Keep uploads paused and deploy immediately afterward. If uploads resume before the container is recreated, repeat the migration and verification. Never run the deploy with an unverified or empty mount.
- The application continues writing covers to `web/public/covers`; files present at server startup are served statically, while the Route Handler serves files uploaded after startup.
- The cover directory persists across normal deploys and `--with-db` deploys. PostgreSQL dumps do not include cover files; image backups are a separate future task.

Do not commit `.env.deploy` or expose credentials.

### Useful database checks

Count physical editions with a cover:

```sql
SELECT COUNT(*)
FROM "PhysicalEdition"
WHERE "coverUrl" IS NOT NULL;
```

Find movies with editions but no individual edition covers:

```sql
SELECT
    m.id,
    m.title,
    m.year,
    COUNT(pe.id) AS editions
FROM "Movie" m
LEFT JOIN "PhysicalEdition" pe
  ON pe."movieId" = m.id
GROUP BY m.id, m.title, m.year
HAVING COUNT(pe.id) > 0
   AND COUNT(pe."coverUrl") = 0
ORDER BY m.title;
```

### Current repository state

Branch, commit and worktree status are volatile. Check `git status -sb` and recent commits before starting work; do not treat a recorded repository snapshot as current state.

## 10. Development guidelines for the AI coding assistant

When working on MovieShelf, follow these rules:

1. **Inspect before modifying.** Read the current source files and Prisma schema before proposing or applying changes. This handoff may not reflect the latest repository state.
2. **Preserve the existing architecture.** Extend the current Next.js and Prisma implementation rather than rewriting working parts.
3. **Respect the data model.** Movie, PhysicalEdition and Collection are distinct entities with different responsibilities.
4. **Do not model a box set as a Movie.** Collections are separate entities linked to PhysicalEdition.
5. **Avoid duplicate Movie records.** Reuse an existing Movie when adding another physical edition of the same title and media type.
6. **Use database transactions** for operations that create or associate multiple related records.
7. **Preserve existing catalogue features.** Search, filters, sorting, Copertine/Lista/Scaffale views and context-specific cover fallbacks must continue to work after changes.
8. **Keep cover paths compatible with Next.js static serving.** Use `/covers/...` paths for locally stored images.
9. **Avoid unnecessary complexity.** This is a personal project; favor straightforward, maintainable implementations.
10. **Make changes incrementally.** Explain which files need modification, implement one feature at a time, and provide commands to test it.
11. **Do not assume a feature is implemented just because it is described here as planned.** Verify the code.
12. **Do not change the database schema without explaining the migration implications.**
13. **Do not expose `.env` values, credentials or database connection strings.**

## 11. Immediate next steps

No specific next feature has been selected. The remaining implementation tasks and proposed future features are listed in section 8. Items under “Possible future features” are ideas only and are not implemented.

The goal is to evolve MovieShelf as a practical personal catalogue, keeping the existing data and relationships intact.

# MovieShelf – Estensione dello script di deploy con aggiornamento database opzionale

## Contesto

Il progetto MovieShelf utilizza:
- Next.js 16.2.12
- Prisma 7.9.1
- PostgreSQL 17 tramite Docker Compose
- Raspberry Pi 3 Model B+ come ambiente di produzione
- Deploy da Mac verso Raspberry Pi tramite Docker Buildx, SCP e SSH.

Il deploy è attualmente gestito da `scripts/deploy.ts` e configurato nel `package.json` principale:

```json
"deploy": "node --env-file=.env.deploy --import tsx scripts/deploy.ts"
```

La configurazione SSH è contenuta in `.env.deploy` (escluso da Git):
```env
DEPLOY_HOST=kuco@movieshelf
DEPLOY_REMOTE_DIR=/home/kuco/movieshelf
```

## Obiettivo

Estendere `scripts/deploy.ts` introducendo un'opzione facoltativa `--with-db`, per automatizzare anche l'esportazione del database locale e il suo ripristino sul Raspberry.

Devono essere disponibili due modalità:

### 1. Deploy normale

Comando:

```bash
npm run deploy
```

Comportamento invariato:
1. Build dell'immagine Docker per `linux/arm64`.
2. Export dell'immagine in `movieshelf-web.tar`.
3. Trasferimento dell'immagine sul Raspberry tramite SCP.
4. Trasferimento di `docker-compose.yml`.
5. Caricamento dell'immagine sul Raspberry.
6. Aggiornamento del container web tramite `docker compose up -d --no-deps web`.
7. Rimozione del file temporaneo locale `movieshelf-web.tar` nel blocco `finally`, anche in caso di errore.

Il database del Raspberry non deve essere modificato.

### 2. Deploy con aggiornamento database

Comando:

```bash
npm run deploy -- --with-db
```

Oltre alle operazioni del deploy normale, eseguire:

1. Acquisire i conteggi locali delle tabelle principali ed esportare il database PostgreSQL del Mac in formato custom:
   ```bash
   docker compose exec -T postgres pg_dump \
     -U movieshelf -d movieshelf -Fc
   ```
   Salvare il dump in un file temporaneo locale.

2. Verificare che il dump sia stato creato correttamente e non sia vuoto.

3. Trasferire il dump sul Raspberry tramite SCP.

4. Attendere che PostgreSQL sul Raspberry sia healthy, quindi fermare il container web:
   ```bash
   docker compose stop web
   ```
   Se l'arresto fallisce, interrompere il deploy e tentare di avviare/verificare `web`. Il database non è ancora stato modificato.

5. Creare un backup temporaneo del database Raspberry con `pg_dump -Fc`. Verificare che il comando riesca, che il file non sia vuoto e che `pg_restore --list` riesca a leggerlo. Solo dopo questi controlli conservarlo con un nome timestamp univoco:
   `movieshelf-before-restore-2026-12-02T12-30-00-000Z.dump`

   Se la creazione o la verifica del backup fallisce, non modificare il database e tentare di riavviare `web` con il database originale.

6. Ricreare il database remoto:
   ```sql
   DROP DATABASE IF EXISTS movieshelf WITH (FORCE);
   CREATE DATABASE movieshelf OWNER movieshelf;
   ```
   Se la ricreazione fallisce, tentare il rollback dal backup.

7. Ripristinare il dump del Mac:
   ```bash
   docker exec -i movieshelf-postgres pg_restore \
     -U movieshelf \
     -d movieshelf \
     --no-owner \
     --no-acl
   ```
   Se il ripristino fallisce, ricreare il database e ripristinare il backup Raspberry.

8. Verificare che i conteggi delle tabelle `Movie`, `PhysicalEdition`, `Collection` e `OmdbTitle` corrispondano a quelli acquisiti dal database locale. Se la verifica fallisce, tentare il rollback dal backup Raspberry.

9. Riavviare il container web:
   ```bash
   docker compose up -d --no-deps web
   ```

10. Pulire i file temporanei locali e remoti. Rimuovere sempre il file locale `movieshelf-web.tar`; rimuovere dump locale, directory temporanea e file remoti di trasferimento nella modalità `--with-db`. Conservare il backup timestamp del database Raspberry.

## Requisiti di sicurezza e affidabilità

- Il deploy normale non deve mai modificare il database.
- Se l'export locale fallisce, interrompere il deploy prima di qualsiasi modifica remota.
- Non eliminare il database Raspberry prima di aver completato e verificato il backup.
- Il backup Raspberry verificato deve essere conservato e non sovrascritto dai deploy successivi, anche in caso di errore o rollback fallito.
- Se la ricreazione, il ripristino o la verifica falliscono, tentare il rollback dal backup; se riesce, riavviare web con il database precedente.
- Se il rollback fallisce, conservare il backup verificato, segnalare chiaramente l'errore e lasciare web fermo per evitare di avviarlo su un database incompleto.
- Usare `set -e` e `ON_ERROR_STOP=1` per intercettare gli errori dei comandi remoti.
- Eliminare sempre il file locale `movieshelf-web.tar` nel `finally`; eliminare dump locale e directory temporanea solo nella modalità `--with-db`.
- Gestire correttamente la pulizia dei file temporanei locali e remoti anche in caso di errore, senza rimuovere il backup Raspberry verificato.
- Non inserire credenziali o indirizzi direttamente nello script: utilizzare `.env.deploy`.
- Non modificare la configurazione Docker, Prisma o lo schema del database se non strettamente necessario.
- Non introdurre dipendenze aggiuntive senza necessità.

## Controlli eseguiti dallo script

Prima del ripristino lo script verifica che PostgreSQL sia healthy e che il backup remoto sia presente, non vuoto e leggibile da `pg_restore --list`. Dopo il ripristino confronta i conteggi delle quattro tabelle principali. In caso di errore nella ricreazione, nel ripristino o nella verifica tenta il rollback; avvia `web` dopo il deploy riuscito o dopo un rollback riuscito.

## Verifiche finali

Dopo un deploy con `--with-db`, verificare:
- container PostgreSQL healthy;
- container web running;
- tabelle `Movie`, `PhysicalEdition`, `Collection` e `OmdbTitle` presenti;
- dati coerenti con il database locale.

Il deploy deve mantenere la compatibilità con il comando attuale `npm run deploy`.

## File da modificare

Principalmente:
- `scripts/deploy.ts`

Il `package.json` dovrebbe rimanere invariato, se lo script `deploy` è già configurato come sopra.

Non modificare altri file senza una motivazione tecnica.
