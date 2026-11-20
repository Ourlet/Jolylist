import { createClient } from "@supabase/supabase-js";
import { isAdminEmail, isAdminPasscodeConfigured } from "@/lib/admin-auth";

/**
 * Retourne si la session courante appartient à un administrateur CadeauBot
 * (utilisé de façon discrète pour afficher le lien `/admin` dans la navigation).
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!token || !supabaseUrl || !supabaseAnonKey) {
    return Response.json({ isAdmin: false });
  }

  try {
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await userClient.auth.getUser();
    if (error || !data.user || !isAdminEmail(data.user.email)) {
      return Response.json({ isAdmin: false });
    }
    return Response.json({
      isAdmin: true,
      email: data.user.email,
      passcodeRequired: isAdminPasscodeConfigured(),
    });
  } catch {
    return Response.json({ isAdmin: false });
  }
}
