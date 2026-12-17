import type { NextRequest } from "next/server";
import sharp from "sharp";
import { getSupabaseAdminClient } from "@/lib/stripe";

const BUCKET_NAME = "growth-assets";
const FETCH_TIMEOUT_MS = 10_000;
const SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp)$/i;
const CACHE_HEADER = "public, max-age=86400, s-maxage=86400";

function notFoundResponse(): Response {
  return new Response("Média introuvable.", {
    status: 404,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Valide et normalise le chemin du bucket afin d'empêcher tout path traversal.
 */
function resolveSafeStoragePath(rawSegments: string[] | undefined): string | null {
  if (!Array.isArray(rawSegments) || rawSegments.length === 0 || rawSegments.length > 4) {
    return null;
  }

  const cleanSegments: string[] = [];
  for (const raw of rawSegments) {
    const seg = raw.trim();
    if (
      !seg ||
      seg === "." ||
      seg === ".." ||
      seg.includes("..") ||
      seg.includes("/") ||
      seg.includes("\\") ||
      seg.includes("\0") ||
      seg.includes("%") ||
      !SEGMENT_RE.test(seg)
    ) {
      return null;
    }
    cleanSegments.push(seg);
  }

  const storagePath = cleanSegments.join("/");
  if (storagePath.length > 200 || !ALLOWED_EXT_RE.test(storagePath)) {
    return null;
  }

  return storagePath;
}

function getSourceMimeType(storagePath: string): string {
  const lower = storagePath.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lower.endsWith(".webp")) {
    return "image/webp";
  }
  return "image/png";
}

async function downloadFromGrowthAssets(storagePath: string): Promise<Buffer | null> {
  const supabaseAdmin = getSupabaseAdminClient();
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .download(storagePath);

    if (error || !data) {
      return null;
    }

    const arrayBuffer = await data.arrayBuffer();
    return arrayBuffer.byteLength > 0 ? Buffer.from(arrayBuffer) : null;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  if (!supabaseUrl || supabaseUrl.includes("votre-projet")) {
    return null;
  }

  const publicUrl = `${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/${storagePath}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(publicUrl, {
      method: "GET",
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const arrayBuffer = await response.arrayBuffer();
    return arrayBuffer.byteLength > 0 ? Buffer.from(arrayBuffer) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Proxy média public sur jolylist.com pour les visuels du bucket `growth-assets`.
 * Supporte `format=jpg` (conversion mozjpeg q=90) et `ratio=4x5` (recadrage Instagram 1080x1350).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path: rawSegments } = await params;
  const storagePath = resolveSafeStoragePath(rawSegments);
  if (!storagePath) {
    return notFoundResponse();
  }

  const sourceBuffer = await downloadFromGrowthAssets(storagePath);
  if (!sourceBuffer) {
    return notFoundResponse();
  }

  const searchParams = request.nextUrl.searchParams;
  const format = searchParams.get("format")?.trim().toLowerCase() ?? "";
  const ratio = searchParams.get("ratio")?.trim().toLowerCase() ?? "";

  const wantsJpg = format === "jpg" || format === "jpeg";
  const wants4x5 = ratio === "4x5";

  let outputBuffer: Buffer = sourceBuffer;
  let contentType = getSourceMimeType(storagePath);

  if (wantsJpg || wants4x5) {
    try {
      let pipeline = sharp(sourceBuffer);

      if (wants4x5) {
        const meta = await sharp(sourceBuffer).metadata();
        const width = meta.width ?? 0;
        const height = meta.height ?? 0;

        if (width > 0 && height > 0) {
          const expectedHeightForWidth = Math.round((width * 5) / 4);
          if (height > expectedHeightForWidth && expectedHeightForWidth > 0) {
            const top = Math.min(60, Math.max(0, height - expectedHeightForWidth));
            pipeline = pipeline.extract({
              left: 0,
              top,
              width,
              height: expectedHeightForWidth,
            });
          } else {
            const expectedWidthForHeight = Math.round((height * 4) / 5);
            if (width > expectedWidthForHeight && expectedWidthForHeight > 0) {
              const left = Math.max(0, Math.floor((width - expectedWidthForHeight) / 2));
              pipeline = pipeline.extract({
                left,
                top: 0,
                width: expectedWidthForHeight,
                height,
              });
            }
          }
        }
      }

      if (wantsJpg) {
        pipeline = pipeline
          .flatten({ background: "#0F291E" })
          .jpeg({ quality: 90, mozjpeg: true });
        contentType = "image/jpeg";
      }

      outputBuffer = await pipeline.toBuffer();
    } catch {
      return notFoundResponse();
    }
  }

  return new Response(new Uint8Array(outputBuffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(outputBuffer.byteLength),
      "Cache-Control": CACHE_HEADER,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
