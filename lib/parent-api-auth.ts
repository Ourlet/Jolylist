import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8 } from "@/lib/utils";

export type ParentAuthResult =
  | {
      ok: true;
      userId: string;
      userEmail: string | null;
      supabaseAdmin: SupabaseClient;
    }
  | { ok: false; response: Response };

/**
 * Authentifie une route API parent via JWT Supabase Bearer et prépare le client service_role.
 */
export async function requireAuthenticatedParent(
  request: Request
): Promise<ParentAuthResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const supabaseAdmin = getSupabaseAdminClient();

  if (
    !supabaseUrl ||
    !supabaseAnonKey ||
    !supabaseAdmin ||
    supabaseUrl.includes("votre-projet") ||
    supabaseAnonKey.includes("votre-cle")
  ) {
    return {
      ok: false,
      response: jsonUtf8(
        { ok: false, error: "Configuration Supabase Admin requise." },
        503
      ),
    };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";
  if (!token) {
    return {
      ok: false,
      response: jsonUtf8(
        { ok: false, error: "Authentification parent requise." },
        401
      ),
    };
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userRes, error: authErr } = await userClient.auth.getUser();
  if (authErr || !userRes.user) {
    return {
      ok: false,
      response: jsonUtf8(
        { ok: false, error: "Session parent invalide ou expirée." },
        401
      ),
    };
  }

  return {
    ok: true,
    userId: userRes.user.id,
    userEmail: userRes.user.email ?? null,
    supabaseAdmin,
  };
}
