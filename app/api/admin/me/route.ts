import { createClient } from "@supabase/supabase-js";
import { isAdminEmail, isAdminPasscodeConfigured } from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/security";

function jsonAdminMe(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Retourne si la session courante appartient à un administrateur Jolylist
 * (utilisé de façon discrète pour afficher le lien `/admin` dans la navigation).
 */
export async function GET(request: Request) {
  const rate = checkRateLimit(`admin-me:${getClientIp(request)}`, 30, 5 * 60_000);
  if (!rate.allowed) {
    return jsonAdminMe({ isAdmin: false }, 429);
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!token || !supabaseUrl || !supabaseAnonKey) {
    return jsonAdminMe({ isAdmin: false });
  }

  try {
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await userClient.auth.getUser();
    if (
      error ||
      !data.user ||
      !data.user.email_confirmed_at ||
      !isAdminEmail(data.user.email)
    ) {
      return jsonAdminMe({ isAdmin: false });
    }
    return jsonAdminMe({
      isAdmin: true,
      email: data.user.email,
      passcodeRequired: isAdminPasscodeConfigured(),
    });
  } catch {
    return jsonAdminMe({ isAdmin: false });
  }
}
