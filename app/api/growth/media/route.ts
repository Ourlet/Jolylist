/**
 * Route racine de santé pour `/api/growth/media` (évite une 404 lors des contrôles manuels).
 */
export async function GET(): Promise<Response> {
  return Response.json(
    {
      ok: true,
      service: "jolylist-growth-media",
      usage: "/api/growth/media/<path>?format=jpg&ratio=4x5",
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );
}
