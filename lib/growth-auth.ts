import { createHash, timingSafeEqual } from "node:crypto";
import { jsonNoStore } from "@/lib/utils";

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function withNoIndex(response: Response): Response {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/**
 * Vérifie l'en-tête `x-growth-secret` en temps constant contre `process.env.GROWTH_API_SECRET`.
 */
export function requireGrowthSecret(
  request: Request
): { ok: true } | { ok: false; response: Response } {
  const configuredSecret = process.env.GROWTH_API_SECRET?.trim() ?? "";
  if (!configuredSecret) {
    return {
      ok: false,
      response: withNoIndex(
        jsonNoStore(
          { ok: false, error: "GROWTH_API_SECRET non configuré sur le serveur." },
          503
        )
      ),
    };
  }

  const providedSecret = request.headers.get("x-growth-secret")?.trim() ?? "";
  if (!providedSecret) {
    return {
      ok: false,
      response: withNoIndex(
        jsonNoStore({ ok: false, error: "En-tête x-growth-secret manquant." }, 401)
      ),
    };
  }

  const expectedDigest = sha256Digest(configuredSecret);
  const providedDigest = sha256Digest(providedSecret);
  if (!timingSafeEqual(expectedDigest, providedDigest)) {
    return {
      ok: false,
      response: withNoIndex(
        jsonNoStore({ ok: false, error: "Secret x-growth-secret invalide." }, 401)
      ),
    };
  }

  return { ok: true };
}
