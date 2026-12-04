/**
 * Helpers d'authentification, traduction d'erreurs Supabase Auth,
 * et cloisonnement des routes Vue Invité vs Espace Parent.
 */

export const DEMO_LIST_SLUGS = new Set([
  "demo",
  "leo-7ans",
  "leo-7-ans",
  "maya-4-ans",
  "maya-5-ans",
]);

/**
 * Retourne vrai lorsque la route courante correspond à une vraie liste Invité
 * (hors URLs de démonstration `/liste/demo`, `/liste/leo-7ans`, etc.).
 */
export function isRealGuestListPathname(pathname: string | null | undefined): boolean {
  if (!pathname || !pathname.startsWith("/liste/")) return false;
  const rawSlug = pathname.slice("/liste/".length).split("/")[0]?.trim() ?? "";
  if (!rawSlug) return false;
  return !DEMO_LIST_SLUGS.has(rawSlug.toLowerCase());
}

/**
 * Nettoie un paramètre de redirection `next` pour empêcher toute redirection externe
 * ou boucle vers `/api/` ou `/login`.
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  const candidate = raw?.trim() ?? "";
  if (
    !candidate ||
    /[\u0000-\u001F\u007F\\]/.test(candidate) ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.startsWith("/api/") ||
    candidate === "/login" ||
    candidate.startsWith("/login?")
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(candidate, "https://jolylist.invalid");
    if (parsed.origin !== "https://jolylist.invalid") {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return candidate;
}

export interface PasswordStrengthResult {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasDigit: boolean;
  isValid: boolean;
}

/**
 * Évalue les 4 critères de robustesse du mot de passe parent (10 car., A-Z, a-z, 0-9).
 */
export function evaluatePasswordStrength(
  password: string
): PasswordStrengthResult {
  const minLength = password.length >= 10;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  return {
    minLength,
    hasUppercase,
    hasLowercase,
    hasDigit,
    isValid: minLength && hasUppercase && hasLowercase && hasDigit,
  };
}

/**
 * Traduit les messages d'erreur courants renvoyés par Supabase Auth en français clair.
 */
export function translateAuthError(message: string | null | undefined): string {
  const raw = message?.trim() ?? "";
  if (!raw) return "Une erreur d'authentification est survenue.";
  const lower = raw.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "E-mail ou mot de passe incorrect.";
  }
  if (lower.includes("email not confirmed")) {
    return "Adresse e-mail non confirmée : vérifie ta boîte mail (ou tes spams) et clique sur le lien reçu.";
  }
  if (
    lower.includes("user already registered") ||
    lower.includes("already been registered")
  ) {
    return "Un compte existe déjà avec cet e-mail. Connecte-toi ou utilise « Mot de passe oublié ? ».";
  }
  if (
    lower.includes("character of each") ||
    lower.includes("lowercase") ||
    lower.includes("uppercase") ||
    lower.includes("digits") ||
    lower.includes("symbol")
  ) {
    return "Mot de passe trop simple : utilise au moins 10 caractères avec une minuscule, une majuscule et un chiffre (et un caractère spécial si requis).";
  }
  if (
    lower.includes("weak password") ||
    lower.includes("easy to guess") ||
    lower.includes("pwned")
  ) {
    return "Ce mot de passe est trop simple ou déjà compromis. Utilise au moins 10 caractères mélangeant majuscules, minuscules, chiffres et un symbole.";
  }
  if (lower.includes("password should be at least")) {
    return "Le mot de passe doit contenir au moins 10 caractères (avec majuscule, minuscule et chiffre).";
  }
  if (lower.includes("new password should be different from the old password")) {
    return "Le nouveau mot de passe doit être différent de l'ancien.";
  }
  if (
    lower.includes("email link is invalid or has expired") ||
    lower.includes("otp_expired") ||
    lower.includes("token has expired")
  ) {
    return "Ce lien est invalide ou expiré. Demande-en un nouveau.";
  }
  if (
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("for security purposes, you can only request this after")
  ) {
    return "Trop de tentatives d'affilée. Patiente une minute avant de réessayer.";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "Adresse e-mail invalide.";
  }

  return raw;
}
