import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const coversDirectory = path.resolve(process.cwd(), "public", "covers");
const filenamePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/;
const contentTypes: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

type RouteContext = {
  params: Promise<{ filename: string }>;
};

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR")
  );
}

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}

async function serveCover(context: RouteContext, headOnly: boolean) {
  const { filename } = await context.params;
  const contentType = contentTypes[path.extname(filename).toLowerCase()];

  if (!filenamePattern.test(filename) || !contentType) {
    return notFound();
  }

  const filePath = path.resolve(coversDirectory, filename);
  if (path.dirname(filePath) !== coversDirectory) {
    return notFound();
  }

  try {
    const metadata = await lstat(filePath);
    if (!metadata.isFile()) return notFound();

    const bytes = headOnly ? null : await readFile(filePath);
    return new Response(bytes, {
      headers: {
        "Cache-Control": "private, max-age=31536000, immutable",
        "Content-Length": String(bytes?.byteLength ?? metadata.size),
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (isMissingFile(error)) return notFound();
    throw error;
  }
}

export async function GET(_request: Request, context: RouteContext) {
  return serveCover(context, false);
}

export async function HEAD(_request: Request, context: RouteContext) {
  return serveCover(context, true);
}
