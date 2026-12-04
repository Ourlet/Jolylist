import { createHash, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";

/**
 * Retourne la liste des emails administrateurs autorisés depuis `ADMIN_EMAILS`.
 */
export function getAllowedAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return raw
    .split(/[,;\s]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes("@"));
}

/**
 * Vérifie si un email appartient à la liste `ADMIN_EMAILS`.
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return getAllowedAdminEmails().includes(normalized);
}

/**
 * Indique si un code d'accès secondaire `ADMIN_PASSCODE` est configuré côté serveur.
 */
export function isAdminPasscodeConfigured(): boolean {
  return (process.env.ADMIN_PASSCODE?.trim() ?? "").length > 0;
}

function verifyPasscodeConstantTime(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  return timingSafeEqual(expectedDigest, providedDigest);
}

export type AdminAuthResult =
  | {
      ok: true;
      email: string;
      userId: string;
      supabaseAdmin: SupabaseClient;
      passcodeProtected: boolean;
    }
  | {
      ok: false;
      status: 401 | 403 | 429 | 503;
      code?: "PASSCODE_REQUIRED";
      error: string;
    };

/**
 * Authentifie une requête `/api/admin/*` via JWT Supabase Bearer, contrôle `ADMIN_EMAILS`,
 * puis vérifie optionnellement l'en-tête `x-admin-passcode` si `ADMIN_PASSCODE` est défini.
 */
export async function requireAdminFromRequest(
  request: Request,
  options?: { skipPasscode?: boolean }
): Promise<AdminAuthResult> {
  const clientIp = getClientIp(request);
  const apiRate = checkRateLimit(`admin-api:${clientIp}`, 60, 5 * 60_000);
  if (!apiRate.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Trop de requêtes administrateur. Patiente quelques instants.",
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const supabaseAdmin = getSupabaseAdminClient();

  if (!supabaseUrl || !supabaseAnonKey || !supabaseAdmin) {
    return {
      ok: false,
      status: 503,
      error: "Configuration Supabase Admin incomplète.",
    };
  }

  const allowedEmails = getAllowedAdminEmails();
  if (allowedEmails.length === 0) {
    return {
      ok: false,
      status: 503,
      error: "Variable ADMIN_EMAILS non configurée.",
    };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";

  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Authentification administrateur requise.",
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
      status: 401,
      error: "Session expirée ou invalide.",
    };
  }

  const userEmail = userRes.user.email ?? "";
  if (!userRes.user.email_confirmed_at || !isAdminEmail(userEmail)) {
    return {
      ok: false,
      status: 403,
      error: "Accès réservé aux administrateurs Jolylist.",
    };
  }

  const configuredPasscode = process.env.ADMIN_PASSCODE?.trim() ?? "";
  const passcodeProtected = configuredPasscode.length > 0;
  if (passcodeProtected && !options?.skipPasscode) {
    const providedPasscode =
      request.headers.get("x-admin-passcode")?.trim() ?? "";
    const failKey = `admin-passcode-fail:${userRes.user.id}:${clientIp}`;

    if (providedPasscode) {
      const failLimit = checkRateLimit(failKey, 5, 15 * 60_000);
      if (!failLimit.allowed) {
        return {
          ok: false,
          status: 429,
          error: "Trop de tentatives de code d'accès. Patiente 15 minutes.",
        };
      }
    }

    if (!verifyPasscodeConstantTime(configuredPasscode, providedPasscode)) {
      return {
        ok: false,
        status: 403,
        code: "PASSCODE_REQUIRED",
        error: "Code d'accès Back-Office requis.",
      };
    }
  }

  return {
    ok: true,
    email: userEmail,
    userId: userRes.user.id,
    supabaseAdmin,
    passcodeProtected,
  };
}
