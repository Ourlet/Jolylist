import { requireAdminFromRequest } from "@/lib/admin-auth";
import { jsonNoStore } from "@/lib/utils";

export async function GET(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonNoStore(
      {
        ok: false,
        connected: false,
        error: admin.error,
        ...(admin.code ? { code: admin.code } : {}),
      },
      admin.status
    );
  }

  const { count, error } = await admin.supabaseAdmin
    .from("curated_catalog")
    .select("slug", { count: "exact", head: true })
    .eq("is_active", true);

  if (error) {
    return jsonNoStore(
      {
        ok: false,
        connected: false,
        error: "Erreur de connexion à la base de données.",
      },
      500
    );
  }

  return jsonNoStore({
    ok: true,
    connected: true,
    curatedCatalogCount: count ?? 0,
  });
}
