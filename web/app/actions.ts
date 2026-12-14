"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getOmdbDetails } from "@/lib/omdb";
import {
  CoverImageError,
  removeSavedCover,
  saveCoverInput,
} from "@/lib/cover-images";

const mediaTypes = ["MOVIE", "TV_SERIES"] as const;
const formats = ["DVD", "BLURAY", "UHD4K", "HDDVD", "VHS", "OTHER"] as const;
const wishlistStatuses = ["TO_EVALUATE", "TO_BUY", "ON_THE_WAY"] as const;

export async function saveWishlistItem(formData: FormData) {
  const id = String(formData.get("id") ?? "").trim();
  const submittedTitle = String(formData.get("title") ?? "").trim();
  const submittedYear = String(formData.get("year") ?? "").trim();
  const submittedDirector = String(formData.get("director") ?? "").trim();
  const imdbIdValue = String(formData.get("imdbId") ?? "").trim();
  const imdbId = imdbIdValue ? imdbIdValue.toLowerCase() : null;
  const status = String(formData.get("status") ?? "TO_BUY");
  const formatValue = String(formData.get("format") ?? "");
  const edition = String(formData.get("edition") ?? "").trim();
  const platforms = [...new Set(formData.getAll("platform").map((value) => String(value).trim()).filter(Boolean))];
  if (imdbId && !/^tt\d+$/i.test(imdbId)) return { kind: "error" as const, message: "Inserisci un IMDb ID valido, ad esempio tt0133093." };
  if (!wishlistStatuses.includes(status as (typeof wishlistStatuses)[number])) {
    return { kind: "error" as const, message: "Seleziona uno stato valido." };
  }
  if (formatValue && !formats.includes(formatValue as (typeof formats)[number])) {
    return { kind: "error" as const, message: "Seleziona un formato valido." };
  }

  let omdb: Awaited<ReturnType<typeof getOmdbDetails>> | null = null;
  if (imdbId) {
    try {
      omdb = await getOmdbDetails(imdbId);
    } catch (error) {
      console.error(`Could not load OMDb data for wishlist item ${imdbId}.`, error);
    }
  }
  const details = omdb?.kind === "details" ? omdb.details : null;
  const title = submittedTitle || details?.title || "";
  const omdbYear = details?.year?.match(/\d{4}/)?.[0] ?? "";
  const yearValue = submittedYear || omdbYear;
  const year = yearValue ? Number(yearValue) : null;
  const director = submittedDirector || details?.director || "";
  if (!title) return { kind: "error" as const, message: imdbId ? "OMDb non ha trovato il titolo. Inserisci il titolo manualmente." : "Inserisci il titolo o un IMDb ID valido." };
  if (yearValue && (!Number.isInteger(year) || year! < 1 || year! > 9999)) return { kind: "error" as const, message: "Inserisci un anno valido." };

  try {
    const existing = id ? await prisma.wishlistItem.findUnique({ where: { id }, select: { imdbId: true, coverUrl: true } }) : null;
    if (id && !existing) return { kind: "error" as const, message: "Il film non esiste più." };
    const data = {
      title,
      year,
      director: director || null,
      imdbId,
      ...(details?.poster
        ? { coverUrl: details.poster }
        : existing && imdbId !== existing.imdbId
          ? { coverUrl: null }
          : {}),
      status: status as (typeof wishlistStatuses)[number],
      platforms,
      format: (formatValue || null) as (typeof formats)[number] | null,
      edition: edition || null,
    };
    if (id) await prisma.wishlistItem.update({ where: { id }, data });
    else await prisma.wishlistItem.create({ data });
    revalidatePath("/wishlist");
    return { kind: "success" as const };
  } catch {
    return { kind: "error" as const, message: "Salvataggio non riuscito. Riprova." };
  }
}

export async function deleteWishlistItem(id: string) {
  try {
    await prisma.wishlistItem.delete({ where: { id } });
    revalidatePath("/wishlist");
    return { kind: "success" as const };
  } catch {
    return { kind: "error" as const, message: "Rimozione non riuscita. Riprova." };
  }
}

export async function createCollection(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const barcode = String(formData.get("barcode") ?? "").trim();

  if (!name) {
    return { kind: "error" as const, message: "Inserisci il nome della collection." };
  }

  let savedCover: Awaited<ReturnType<typeof saveCoverInput>> | null = null;
  try {
    const existing = await prisma.collection.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
      select: { id: true, name: true, barcode: true, coverUrl: true },
    });

    if (existing) {
      const updateData: { barcode?: string; coverUrl?: string } = {};
      if (!existing.barcode && barcode) updateData.barcode = barcode;
      if (!existing.coverUrl) {
        savedCover = await saveCoverInput(formData, "coverUrl", "coverFile");
        if (savedCover.coverUrl) updateData.coverUrl = savedCover.coverUrl;
      }

      const collection = Object.keys(updateData).length
        ? await prisma.collection.update({
            where: { id: existing.id },
            data: updateData,
            select: { id: true, name: true, barcode: true, coverUrl: true },
          })
        : existing;

      savedCover = null;
      if (collection !== existing) revalidatePath("/");
      return { kind: "existing" as const, collection };
    }

    savedCover = await saveCoverInput(formData, "coverUrl", "coverFile");

    const collection = await prisma.collection.create({
      data: {
        name,
        barcode: barcode || null,
        coverUrl: savedCover.coverUrl,
      },
      select: { id: true, name: true, barcode: true, coverUrl: true },
    });

    savedCover = null;
    revalidatePath("/");
    return { kind: "created" as const, collection };
  } catch (error) {
    await removeSavedCover(savedCover?.filePath ?? null);
    return {
      kind: "error" as const,
      message: error instanceof CoverImageError
        ? error.message
        : "Creazione della collection non riuscita. Controlla i dati e riprova.",
    };
  }
}

export async function saveMovie(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const mediaType = String(formData.get("mediaType") ?? "");
  const format = String(formData.get("format") ?? "");
  const yearValue = String(formData.get("year") ?? "").trim();
  const director = String(formData.get("director") ?? "").trim();
  const imdbIdValue = String(formData.get("imdbId") ?? "").trim();
  const imdbId = imdbIdValue ? imdbIdValue.toLowerCase() : null;
  const barcode = String(formData.get("barcode") ?? "").trim();
  const seasonNumber = String(formData.get("seasonNumber") ?? "").trim();
  const collectionId = String(formData.get("collectionId") ?? "").trim();
  const existingMovieId = String(formData.get("existingMovieId") ?? "").trim();

  if (!title) return { kind: "error" as const, message: "Inserisci il titolo." };
  if (!mediaTypes.includes(mediaType as (typeof mediaTypes)[number])) {
    return { kind: "error" as const, message: "Seleziona un tipo di media valido." };
  }
  if (!formats.includes(format as (typeof formats)[number])) {
    return { kind: "error" as const, message: "Seleziona un formato valido." };
  }
  if (imdbId && !/^tt\d+$/i.test(imdbIdValue)) {
    return { kind: "error" as const, message: "Inserisci un IMDb ID valido, ad esempio tt0133093." };
  }

  const year = yearValue ? Number(yearValue) : null;
  if (yearValue && (!Number.isInteger(year) || year! < 1 || year! > 9999)) {
    return { kind: "error" as const, message: "Inserisci un anno valido." };
  }

  let savedCover: Awaited<ReturnType<typeof saveCoverInput>> | null = null;
  try {
    savedCover = await saveCoverInput(formData, "editionCoverUrl", "editionCoverFile");
    const result = await prisma.$transaction(async (transaction) => {
      if (barcode) {
        const existingEdition = await transaction.physicalEdition.findFirst({
          where: { barcode },
          select: {
            format: true,
            movie: { select: { title: true } },
            collection: { select: { name: true } },
          },
        });

        if (existingEdition) {
          return {
            kind: "duplicateBarcode" as const,
            existingTitle: existingEdition.movie.title,
            existingFormat: existingEdition.format,
            existingCollection: existingEdition.collection?.name ?? null,
          };
        }
      }

      const collection = collectionId
        ? await transaction.collection.findUnique({
            where: { id: collectionId },
            select: { id: true, name: true },
          })
        : null;

      if (collectionId && !collection) {
        return { kind: "error" as const, message: "La collection selezionata non esiste più." };
      }

      const matchingMovies = await transaction.movie.findMany({
        where: {
          title: { equals: title, mode: "insensitive" },
          mediaType: mediaType as (typeof mediaTypes)[number],
        },
        select: { id: true, title: true, year: true, director: true },
        orderBy: { title: "asc" },
      });

      let movieId = existingMovieId;
      let reusedMovie = false;

      if (existingMovieId) {
        const selectedMovie = matchingMovies.find((movie) => movie.id === existingMovieId);
        if (!selectedMovie) {
          return {
            kind: "error" as const,
            message: "Il film selezionato non corrisponde al titolo e al tipo indicati.",
          };
        }
        reusedMovie = true;
        if (imdbId) {
          await transaction.movie.update({
            where: { id: selectedMovie.id },
            data: { imdbId },
          });
        }
      } else if (matchingMovies.length > 0) {
        return { kind: "duplicates" as const, matches: matchingMovies };
      } else {
        const movie = await transaction.movie.create({
          data: {
            title,
            mediaType: mediaType as (typeof mediaTypes)[number],
            year,
            director: director || null,
            imdbId,
          },
          select: { id: true },
        });
        movieId = movie.id;
      }

      const physicalEdition = await transaction.physicalEdition.create({
        data: {
          movieId,
          format: format as (typeof formats)[number],
          barcode: barcode || null,
          coverUrl: savedCover?.coverUrl ?? null,
          seasonNumber:
            mediaType === "TV_SERIES" && seasonNumber ? seasonNumber : null,
          ...(collection ? { collectionId: collection.id } : {}),
        },
        select: { id: true },
      });

      return {
        kind: "success" as const,
        title,
        reusedMovie,
        editionId: physicalEdition.id,
        collectionName: collection?.name ?? null,
      };
    });

    if (result.kind === "success") {
      savedCover = null;
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    return {
      kind: "error" as const,
      message: error instanceof CoverImageError
        ? error.message
        : "Salvataggio non riuscito. Controlla i dati e riprova.",
    };
  } finally {
    await removeSavedCover(savedCover?.filePath ?? null);
  }
}

export async function updateMovie(formData: FormData) {
  const movieId = String(formData.get("movieId") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const mediaType = String(formData.get("mediaType") ?? "");
  const yearValue = String(formData.get("year") ?? "").trim();
  const director = String(formData.get("director") ?? "").trim();
  const imdbIdValue = String(formData.get("imdbId") ?? "").trim();
  const imdbId = imdbIdValue ? imdbIdValue.toLowerCase() : null;
  const editionIds = formData.getAll("editionId").map((value) => String(value));

  if (!movieId) return { kind: "error" as const, message: "Film non valido." };
  if (!title) return { kind: "error" as const, message: "Inserisci il titolo." };
  if (!mediaTypes.includes(mediaType as (typeof mediaTypes)[number])) {
    return { kind: "error" as const, message: "Seleziona un tipo di media valido." };
  }
  if (imdbId && !/^tt\d+$/i.test(imdbIdValue)) {
    return { kind: "error" as const, message: "Inserisci un IMDb ID valido, ad esempio tt0133093." };
  }

  const year = yearValue ? Number(yearValue) : null;
  if (yearValue && (!Number.isInteger(year) || year! < 1 || year! > 9999)) {
    return { kind: "error" as const, message: "Inserisci un anno valido." };
  }

  const savedCovers: Awaited<ReturnType<typeof saveCoverInput>>[] = [];
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const movie = await transaction.movie.findUnique({
        where: { id: movieId },
        select: { id: true },
      });
      if (!movie) return { kind: "error" as const, message: "Il film non esiste più." };

      const titleConflict = await transaction.movie.findFirst({
        where: {
          id: { not: movieId },
          title: { equals: title, mode: "insensitive" },
          mediaType: mediaType as (typeof mediaTypes)[number],
        },
        select: { id: true },
      });
      if (titleConflict) {
        return {
          kind: "error" as const,
          message: "Esiste già un altro film con lo stesso titolo e tipo.",
        };
      }

      for (const editionId of editionIds) {
        const format = String(formData.get(`edition.${editionId}.format`) ?? "");
        const barcode = String(formData.get(`edition.${editionId}.barcode`) ?? "").trim();
        const seasonNumber = String(formData.get(`edition.${editionId}.seasonNumber`) ?? "").trim();
        const editionType = String(formData.get(`edition.${editionId}.editionType`) ?? "");
        const editionTitle = String(formData.get(`edition.${editionId}.editionTitle`) ?? "").trim();
        const collectionIdValue = formData.get(`edition.${editionId}.collectionId`);
        const collectionId = collectionIdValue === null
          ? undefined
          : String(collectionIdValue).trim();
        const quantityValue = formData.get(`edition.${editionId}.quantity`);
        const quantity = quantityValue === null
          ? undefined
          : Number(String(quantityValue).trim());
        const isBoxSet = formData.get(`edition.${editionId}.isBoxSet`) === "on";

        if (!formats.includes(format as (typeof formats)[number])) {
          return { kind: "error" as const, message: "Formato edizione non valido." };
        }
        if (quantity !== undefined && (!Number.isInteger(quantity) || quantity < 1)) {
          return { kind: "error" as const, message: "La quantità deve essere almeno 1." };
        }
        if (![
          "STANDARD",
          "STEELBOOK",
          "COLLECTOR",
          "DIGIBOOK",
          "LIMITED",
          "OTHER",
        ].includes(editionType)) {
          return { kind: "error" as const, message: "Tipo edizione non valido." };
        }

        const edition = await transaction.physicalEdition.findFirst({
          where: { id: editionId, movieId },
          select: { id: true },
        });
        if (!edition) {
          return { kind: "error" as const, message: "Una delle edizioni non appartiene a questo film." };
        }

        if (collectionId) {
          const collection = await transaction.collection.findUnique({
            where: { id: collectionId },
            select: { id: true },
          });
          if (!collection) {
            return { kind: "error" as const, message: "Il cofanetto selezionato non esiste più." };
          }
        }

        if (barcode) {
          const barcodeConflict = await transaction.physicalEdition.findFirst({
            where: { barcode, id: { not: editionId } },
            select: { id: true },
          });
          if (barcodeConflict) {
            return {
              kind: "error" as const,
              message: `Il barcode ${barcode} è già assegnato a un’altra edizione.`,
            };
          }
        }

        const savedCover = await saveCoverInput(
          formData,
          `edition.${editionId}.coverUrl`,
          `edition.${editionId}.coverFile`
        );
        savedCovers.push(savedCover);

        await transaction.physicalEdition.update({
          where: { id: editionId },
          data: {
            format: format as (typeof formats)[number],
            barcode: barcode || null,
            seasonNumber: mediaType === "TV_SERIES" && seasonNumber ? seasonNumber : null,
            editionType: editionType as "STANDARD" | "STEELBOOK" | "COLLECTOR" | "DIGIBOOK" | "LIMITED" | "OTHER",
            editionTitle: editionTitle || null,
            ...(quantity !== undefined ? { quantity } : {}),
            ...(collectionId !== undefined ? { collectionId: collectionId || null } : {}),
            isBoxSet,
            coverUrl: savedCover.coverUrl,
          },
        });
      }

      await transaction.movie.update({
        where: { id: movieId },
        data: {
          title,
          mediaType: mediaType as (typeof mediaTypes)[number],
          year,
          director: director || null,
          imdbId,
        },
      });

      return { kind: "success" as const, title };
    });

    if (result.kind === "success") {
      savedCovers.length = 0;
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    return {
      kind: "error" as const,
      message: error instanceof CoverImageError
        ? error.message
        : "Modifica non riuscita. Controlla i dati e riprova.",
    };
  } finally {
    await Promise.all(savedCovers.map((cover) => removeSavedCover(cover.filePath)));
  }
}

export async function loadMovieOmdbDetails(movieId: string) {
  const validMovieId = movieId.trim();
  if (!validMovieId) {
    return { kind: "error" as const, message: "Film non valido." };
  }

  const movie = await prisma.movie.findUnique({
    where: { id: validMovieId },
    select: { imdbId: true },
  });
  if (!movie) {
    return { kind: "error" as const, message: "Il film non esiste più." };
  }
  if (!movie.imdbId) {
    return { kind: "error" as const, message: "IMDb ID non disponibile per questo film." };
  }

  const result = await getOmdbDetails(movie.imdbId);
  if (result.kind === "unavailable") {
    return { kind: "error" as const, message: result.message };
  }

  return { kind: "success" as const, details: result.details };
}

export async function setMovieWatched(movieId: string, watched: boolean) {
  const validMovieId = movieId.trim();
  if (!validMovieId) {
    return { kind: "error" as const, message: "Film non valido." };
  }
  if (typeof watched !== "boolean") {
    return { kind: "error" as const, message: "Stato di visione non valido." };
  }

  try {
    await prisma.movie.update({
      where: { id: validMovieId },
      data: { watched },
      select: { id: true },
    });

    revalidatePath("/");
    revalidatePath(`/movies/${validMovieId}`);
    return { kind: "success" as const };
  } catch (error) {
    console.error(`Could not update watched status for movie ${validMovieId}.`, error);
    return {
      kind: "error" as const,
      message: "Impossibile aggiornare lo stato di visione. Riprova.",
    };
  }
}
