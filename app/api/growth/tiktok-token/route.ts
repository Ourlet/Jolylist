const TIKTOK_TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const TOKEN_RELAY_TIMEOUT_MS = 10_000;

/**
 * Relais OAuth2 sans état pour TikTok (`/v2/oauth/token/`).
 * Convertit `client_id` (standard OAuth2 / n8n) en `client_key` attendu par TikTok
 * sans jamais logger ni stocker de secrets.
 */
export async function POST(request: Request): Promise<Response> {
  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return Response.json(
      { error: "invalid_request", error_description: "Corps de requête illisible." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const params = new URLSearchParams(rawBody);
  const existingKey = params.get("client_key")?.trim();
  const clientId = params.get("client_id")?.trim();

  if (!existingKey && clientId) {
    params.set("client_key", clientId);
    params.delete("client_id");
  } else if (existingKey && params.has("client_id")) {
    params.delete("client_id");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TOKEN_RELAY_TIMEOUT_MS);

  try {
    const upstream = await fetch(TIKTOK_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: params.toString(),
      signal: controller.signal,
    });

    const responseText = await upstream.text();
    const contentType =
      upstream.headers.get("content-type") ?? "application/json; charset=utf-8";

    return new Response(responseText, {
      status: upstream.status,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json(
      { error: "upstream_unavailable", error_description: "Erreur réseau vers TikTok OAuth." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
