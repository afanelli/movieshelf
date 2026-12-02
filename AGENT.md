# MovieShelf – Project Context & Development Handoff

> Ultimo aggiornamento: 2026-12-01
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
- **Images:** locally stored cover files served as static assets by Next.js.
- **Prisma adapter:** `@prisma/adapter-pg`, using `pg` and the `DATABASE_URL` environment variable.
- **Scripts:** TypeScript scripts executed with `tsx`.
- **Prisma configuration:** `prisma.config.ts`.
- **Deployment:** Docker multi-stage build for Next.js and ARM64 export to Raspberry Pi.

The project is developed locally on macOS.

## 3. Project directory structure

Project root:

`/Users/alessiomariofanelli/work/movieshelf`

Main structure:

```text
movieshelf/
│
├── docker-compose.yml
├── package.json
├── .env
│
├── prisma/
│   ├── schema.prisma
│   └── migrations/
│
├── importer/
│   ├── input/
│   │   ├── covers.json
│   │   └── covers-not-imported.json
│   │
│   ├── output/
│   │
│   └── src/
│       ├── import-covers.ts
│       ├── download-covers.ts
│       └── export-queries.ts
│
└── web/
    ├── package.json
    ├── app/
    │   ├── page.tsx
    │   └── components/
    │       └── MovieCatalog.tsx
    │
    ├── lib/
    │   └── prisma.ts
    │
    └── public/
        └── covers/
```

This is the structure reconstructed from previous development discussions. Always inspect the actual repository before editing: additional files, routes, components or scripts may have been added since this description.

### Main file responsibilities

**Root `docker-compose.yml`**
- Defines the Docker services, including PostgreSQL.
- Used to start the database environment.

**Root `.env`**
- Contains environment variables, including `DATABASE_URL`.
- Must not be committed or exposed.

**`prisma/schema.prisma`**
- Defines the database models, fields, enums and relationships.
- Changes to the data model should start here.
- After schema changes, regenerate the Prisma Client and apply the appropriate migration.

**`prisma/migrations/`**
- Stores the database migration history.

**`web/lib/prisma.ts`**
- Central Prisma Client initialization.
- Application code should reuse this client rather than creating a new Prisma Client instance in every component or request.

**`web/app/page.tsx`**
- Main catalogue page.
- Fetches movies and their physical editions from PostgreSQL through Prisma.
- Selects the fields required by the frontend and passes the data to `MovieCatalog`.

**`web/app/components/MovieCatalog.tsx`**
- Main client-side catalogue component.
- Responsible for rendering the catalogue and managing user interactions.
- Previously implemented functionality includes search, format filters, sorting and grid/list display.
- Presents search, filters, catalogue mode and layout in a grouped toolbar, with a fixed add-item action at the lower right.
- This is the main component to extend for the new collection display modes.

**`importer/src/import-covers.ts`**
- Imports cover URLs from `importer/input/covers.json`.
- Attempts to match cover entries with movies in the database.
- Updates the `coverUrl` field of physical editions.
- Writes unmatched entries to `covers-not-imported.json`.
- This was designed as a one-off import utility, not necessarily as a permanent application feature.

**`importer/src/download-covers.ts`**
- Downloads cover images from their original URLs.
- Used to move cover assets from remote hosting to local storage.

**`web/public/covers/`**
- Contains downloaded cover images.
- Files are served directly by Next.js.
- Database `coverUrl` values should use paths such as `/covers/example.jpg`, not absolute filesystem paths.

**`importer/src/export-queries.ts`**
- Exports barcodes from `PhysicalEdition` into a CSV file.
- The current requirement is to export only the `barcode` column.
- Output location: `importer/output/barcodes.csv`.

## 4. Data model and domain concepts

The central design decision is to distinguish between a logical movie, its physical copies and the collections to which those copies belong.

### Movie

Represents a logical title in the catalogue.

Examples:
- Matrix
- Matrix Reloaded
- Matrix Revolutions
- The Sopranos

It contains information such as:
- `id`
- `title`
- `mediaType`
- `year`
- `director`
- `originalTitle`
- `imdbId` (optional; may be shared by multiple Movie records)
- `runtime`
- `actors`

`mediaType` distinguishes between films and TV series. The project adopted an enum-based approach rather than using free text.

The intended user-facing categories are:
- Film
- Serie TV

### PhysicalEdition

Represents an actual physical edition/copy of a movie or TV series.

A single Movie can have multiple PhysicalEdition records.

Relevant fields discussed:
- `id`
- `format`
- `barcode`
- `coverUrl`
- `isBoxSet`
- `collectionName`
- `collectionId`
- `seasonNumber`

The actual schema also includes:
- `editionType`: STANDARD, STEELBOOK, COLLECTOR, DIGIBOOK, LIMITED or OTHER.
- `editionTitle`.
- `quantity`, default 1.
- `country`, `releaseDate`, `purchaseDate`, `purchasePrice`, `location`, `condition` and `notes`.
- `asin`, `coverLocal`, `myMoviesId`.
- Edition condition: NEW, LIKE_NEW, GOOD, FAIR or POOR.

`seasonNumber` is a **string**, not an integer. This is intentional because season identifiers may contain values such as `6 - Parte 1` and `6 - Parte 2`.

Each PhysicalEdition belongs to one Movie and may optionally belong to a Collection.

### Collection

Represents a physical box set or collection containing multiple physical editions.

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
- Grid and list display.
- Text search.
- Filtering by physical format.
- Filtering by media type.
- Sorting.
- Display of movie cover images.
- Switching between a complete catalogue view and the collection view.
- Collection cards and a collection detail modal.
- Collection modal context is restored when returning from a movie detail page opened inside that modal.

Main implementation:
- `web/app/page.tsx`
- `web/app/components/MovieCatalog.tsx`
- `web/app/components/EditMovieForm.tsx`

### 5.2 Film and TV series distinction

The project uses the `mediaType` enum to distinguish films from TV series.

The frontend filter is:

`Tutti | 🎬 Film | 📺 Serie TV`

The home-page statistics are:
- Number of films.
- Number of TV series.
- Number of physical editions.

`page.tsx` selects `mediaType` for every movie and passes it to `MovieCatalog`.
The list and card views use it to identify TV series and display season numbers.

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

A cover fallback is currently used in the frontend:
1. Use the cover of the PhysicalEdition, if available.
2. Otherwise, use the cover of the associated Collection, if available.

The collection relationship is nested under each edition, not directly under `Movie`.
`page.tsx` selects collection `id`, `name` and `coverUrl`.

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

There are importer utilities for `importer/input/mymovies.csv`, but they are not yet a complete generic GUI import/export system.

The `import:mymovies` workflow is implemented around the expected CSV structure.
It maps the CSV into `Movie` and `PhysicalEdition` records, deduplicates movies by IMDb ID and then title/year, and skips editions when a barcode already exists.

Core CSV/import fields currently represented by the importer include:

```csv
title,mediaType,year,director,format,barcode,collectionName,isBoxSet,seasonNumber
```

Inspect `importer/src/csv-parser.ts`, `mapper.ts`, `importer.ts` and `index.ts` before changing or extending this workflow.

There is no confirmed dry-run mode or complete GUI CSV import/export feature yet.

### 5.6 IMDb ID recovery

The project includes utilities to find and maintain IMDb IDs:
- `importer/src/match-imdb.ts` searches for candidates and creates a report.
- `importer/src/import-imdb-matches.ts` imports manually reviewed report rows.
- `importer/src/export-missing-imdb.ts` exports records that still have no IMDb ID.

Available commands:

```bash
npm run match:imdb
npm run match:imdb:apply
npm run export:missing-imdb
npm run import:imdb-matches
```

The default command is a dry run:
- Reads movies with a null `imdbId`.
- Searches the public IMDb suggestion endpoint.
- Matches only by normalized exact title and, when available, exact year.
- Writes the report to `importer/output/imdb-matches.csv`.
- Does not modify the database.

`match:imdb:apply` applies only exact-title/year results marked `matched`.
`ambiguous` and `not_found` results are not applied automatically.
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

As of 2026-12-01, the local database contains 400 movies: 395 with an IMDb ID and 5 without one.
The latest `npm run export:missing-imdb` wrote those five records to `importer/output/no-match.csv`.

### 5.7 Movie detail page and OMDb cache

The detail route is implemented at `web/app/movies/[movieId]/page.tsx`. Catalogue cards and collection movie entries link to it. It displays the OMDb poster, title type, year, age rating, release date, runtime, country, genre, director, writers, plot, cast, IMDb rating and votes, Metascore, and other OMDb ratings. Titles without an IMDb ID and unavailable OMDb data have explicit fallbacks.

`web/lib/omdb.ts` retrieves details on demand using `OMDB_API_KEY`. For local development, set it in `web/.env`; in production, set it in the root `.env` in the Raspberry Pi deployment directory. Docker Compose passes it to the web container. The deployment script does not copy environment files or secrets. Successful responses are stored in the `OmdbTitle` Prisma model, keyed by IMDb ID; repeated Movie records sharing that IMDb ID reuse the same row. The database is the canonical cache: the external fetch uses `cache: "no-store"`, successful responses are read from the database on later visits, and failed/unavailable responses are not cached. There is no automatic expiration or refresh; a cached title remains as first fetched unless a deliberate refresh mechanism is added.

The catalogue page reads cached OMDb posters from `OmdbTitle` for all movie IMDb IDs without making OMDb requests. When an edit modal opens without a cached poster, a server action resolves the movie's OMDb details through `getOmdbDetails`: it calls OMDb only if the IMDb ID has no cached row, then stores the response in `OmdbTitle`. The edit modal uses the poster in its header and keeps each edition's own cover preview in that edition's section.

The `OmdbTitle` model stores normalized OMDb fields and all ratings in a JSON column. It is intentionally independent of `Movie`, because an IMDb ID can be present before its OMDb details have been fetched and can be shared by multiple Movie records.

Set `OMDB_API_KEY` in `web/.env` for local development and in the Raspberry Pi deployment directory's root `.env` for production; never print or commit the key. The cache migration is `20261201135942_add_omdb_title_cache`; it has been applied to the local database. Apply it to other environments with `npx prisma migrate deploy`, then regenerate Prisma Client when needed.

## 6. Configurable collection display

Collection display and modal behavior are implemented; preserve these rules when extending the catalogue.

### Required display modes

The catalogue has two main modes:

1. **Tutti**
2. **Collezioni**

#### Mode A: Tutti

The implementation combines collection cards and standalone entries:
- A toggle controls whether collection cards are displayed.
- With collection cards enabled, standalone editions are shown with collection cards, ordered together by the selected sort.
- With collection cards disabled, all movie entries are shown individually, including editions linked to collections.
- Cards/list rows show the collection name as a prominent button that opens the collection modal.
- For a movie entry linked to a collection, its edition cover takes precedence, followed by its cached OMDb poster; the collection cover is not used as a fallback in this mode.

#### Mode B: Collezioni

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
The filter, sort and display controls are grouped in a dark, collapsible panel, closed on a fresh visit and restored after catalogue navigation.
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

There is no REST API route; these operations use Server Actions.

Current limitations:
- `saveMovie()` creates only format, barcode, cover, season and collection association.
- It does not yet set `editionType`, `editionTitle`, `quantity`, `isBoxSet` or `collectionName`.
- `updateMovie()` updates richer edition fields but does not modify collection associations.
- Collection reuse is based on an exact case-insensitive name match.

## 8. Other pending development tasks

Suggested priority order:

1. Fix standalone editions in collection mode.
2. Fix mixed collected/standalone editions and movies in multiple collections.
3. Fix the collection-card toggle behavior.
4. Expand collection detail fields.
5. Complete rich edition fields in `saveMovie()`.
6. Add collection reassociation/removal editing.
7. Verify sorting and filtering in collection/standalone modes.
8. Complete the generic CSV import/export functionality.
9. Improve duplicate detection and validation during import.
10. Add deletion functionality for movies, editions and collections.

## 9. Development environment and commands

### Start PostgreSQL

From the project root:

```bash
cd /Users/alessiomariofanelli/work/movieshelf
docker compose up -d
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

### Import MyMovies CSV

```bash
cd /Users/alessiomariofanelli/work/movieshelf
npm run import:mymovies
```

Inspect `importer/input/mymovies.csv` and the importer mapper before running against real data.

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

### Raspberry Pi deployment

Deployment is handled by `npm run deploy`.
The script:
- Builds a Docker image for `linux/arm64`.
- Exports it to `movieshelf-web.tar`.
- Transfers it to the Raspberry Pi with `scp`.
- Transfers the Compose file, but not environment files or secrets.
- Loads the image with `docker load`.
- Restarts the `web` service with `docker compose up -d --no-deps web`.

Configure `.env.deploy` from `.env.deploy.example` with:
- `DEPLOY_HOST`
- `DEPLOY_REMOTE_DIR`

Set `OMDB_API_KEY` in a root `.env` file inside `DEPLOY_REMOTE_DIR` on the Raspberry Pi. This is separate from local `web/.env` and `.env.deploy`; neither is transferred by the deploy script. The Compose file passes the value into the web container.

The Docker setup uses:
- PostgreSQL 17.
- A separate persistent volume for database data.
- The Next.js standalone server on port 3000.
- A production image built with Node.js 22.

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

As of 2026-12-01:
- The branch is `main`.
- It is two commits ahead of `origin/main`.
- The two recent commits are:
  - `57eecf5` — Docker compose, deployment configuration and Next.js standalone setup.
  - `1e109f1` — Raspberry Pi deployment script and deployment environment example.
- The worktree should be checked before starting new work because uncommitted changes may have been added after this handoff.

## 10. Development guidelines for the AI coding assistant

When working on MovieShelf, follow these rules:

1. **Inspect before modifying.** Read the current source files and Prisma schema before proposing or applying changes. This handoff may not reflect the latest repository state.
2. **Preserve the existing architecture.** Extend the current Next.js and Prisma implementation rather than rewriting working parts.
3. **Respect the data model.** Movie, PhysicalEdition and Collection are distinct entities with different responsibilities.
4. **Do not model a box set as a Movie.** Collections are separate entities linked to PhysicalEdition.
5. **Avoid duplicate Movie records.** Reuse an existing Movie when adding another physical edition of the same title and media type.
6. **Use database transactions** for operations that create or associate multiple related records.
7. **Preserve existing catalogue features.** Search, filters, sorting, grid/list views and cover fallbacks must continue to work after changes.
8. **Keep cover paths compatible with Next.js static serving.** Use `/covers/...` paths for locally stored images.
9. **Avoid unnecessary complexity.** This is a personal project; favor straightforward, maintainable implementations.
10. **Make changes incrementally.** Explain which files need modification, implement one feature at a time, and provide commands to test it.
11. **Do not assume a feature is implemented just because it is described here as planned.** Verify the code.
12. **Do not change the database schema without explaining the migration implications.**
13. **Do not expose `.env` values, credentials or database connection strings.**

## 11. Immediate next steps

The next implementation pass should start with collection correctness:

**Step 1 – Collection display**
- Fix standalone editions in the “Collezioni” mode.
- Fix the toggle so collection cards do not hide collected editions incorrectly.
- Support movies with both standalone and collected editions.
- Preserve movies appearing in multiple collections.

**Step 2 – Collection details**
- Include every relevant edition field in the collection payload.
- Display format, barcode, season and edition metadata.
- Ensure sorting/search/filter behavior remains coherent.

**Step 3 – Add/edit completeness**
- Extend the add flow to richer PhysicalEdition fields.
- Add collection reassociation in the edit flow.
- Verify duplicate barcode behavior and cover cleanup.

**Step 4 – IMDb detail page**
- Choose the data provider and confirm its access/licensing constraints.
- Add a detail route linked from catalogue cards.
- Display available IMDb-associated metadata, with a clear fallback when the ID or data is missing.

The goal is to evolve MovieShelf as a practical personal catalogue, keeping the existing data and relationships intact.