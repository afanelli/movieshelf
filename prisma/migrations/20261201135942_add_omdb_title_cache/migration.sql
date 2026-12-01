-- CreateTable
CREATE TABLE "OmdbTitle" (
    "imdbId" TEXT NOT NULL,
    "title" TEXT,
    "type" TEXT,
    "year" TEXT,
    "rated" TEXT,
    "released" TEXT,
    "runtime" TEXT,
    "country" TEXT,
    "genre" TEXT,
    "director" TEXT,
    "writer" TEXT,
    "actors" TEXT,
    "plot" TEXT,
    "poster" TEXT,
    "imdbRating" TEXT,
    "imdbVotes" TEXT,
    "metascore" TEXT,
    "ratings" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OmdbTitle_pkey" PRIMARY KEY ("imdbId")
);
