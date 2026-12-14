CREATE TYPE "WishlistStatus" AS ENUM ('TO_EVALUATE', 'TO_BUY', 'ON_THE_WAY');

CREATE TABLE "WishlistItem" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "year" INTEGER,
    "director" TEXT,
    "imdbId" TEXT,
    "coverUrl" TEXT,
    "status" "WishlistStatus" NOT NULL DEFAULT 'TO_BUY',
    "platforms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "format" "Format",
    "edition" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("id")
);
