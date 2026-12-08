import { revalidatePath } from "next/cache";
import { requireGrowthSecret } from "@/lib/growth-auth";
import { jsonNoStore, readJsonUtf8 } from "@/lib/utils";

interface RevalidateRequestBody {
  slug?: unknown;
}

const SAFE_SLUG_RE = /^[a-z0-9-]{2,140}$/i;

/**
 * POST /api/growth/revalidate
 * Revalide le hub SEO `/idees-cadeaux`, `/sitemap.xml` et optionnellement `/idees-cadeaux/[slug]`
 * après insertion/mise à jour d'un guide par l'agent SEO n8n.
 */
export async function POST(request: Request) {
  const auth = requireGrowthSecret(request);
  if (!auth.ok) return auth.response;

  let body: RevalidateRequestBody = {};
  try {
    const rawText = await request.text();
    if (rawText.trim()) {
      const fakeReq = new Request(request.url, {
        method: "POST",
        body: rawText,
        headers: request.headers,
      });
      body = await readJsonUtf8<RevalidateRequestBody>(fakeReq);
    }
  } catch {
    return jsonNoStore({ ok: false, error: "Corps JSON invalide." }, 400);
  }

  const revalidated: string[] = ["/idees-cadeaux", "/sitemap.xml"];
  revalidatePath("/idees-cadeaux");
  revalidatePath("/sitemap.xml");

  const rawSlug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (rawSlug) {
    if (!SAFE_SLUG_RE.test(rawSlug)) {
      return jsonNoStore({ ok: false, error: "Paramètre slug invalide." }, 400);
    }
    const slugPath = `/idees-cadeaux/${rawSlug}`;
    revalidatePath(slugPath);
    revalidated.push(slugPath);
  }

  const response = jsonNoStore({
    ok: true,
    revalidated,
    revalidatedAt: new Date().toISOString(),
  });
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
