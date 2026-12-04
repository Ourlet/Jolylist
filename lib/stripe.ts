import Stripe from "stripe";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseSafePublicUrl } from "@/lib/security";

let cachedStripe: Stripe | null = null;
let cachedAdmin: SupabaseClient | null = null;

/**
 * Indique si la clé secrète Stripe serveur est configurée (hors valeur d'exemple).
 */
export function isStripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  return Boolean(key && !key.includes("votre_cle") && !key.includes("votre-cle"));
}

/**
 * Retourne le client Stripe côté serveur (ou null si non configuré).
 */
export function getStripeClient(): Stripe | null {
  if (!isStripeConfigured()) return null;
  if (!cachedStripe) {
    cachedStripe = new Stripe(process.env.STRIPE_SECRET_KEY!.trim());
  }
  return cachedStripe;
}

/**
 * Retourne le client Supabase Admin (service_role) réservé aux webhooks serveur sécurisés.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (
    !url ||
    !serviceKey ||
    url.includes("votre-projet") ||
    serviceKey.includes("votre-cle")
  ) {
    return null;
  }

  if (!cachedAdmin) {
    cachedAdmin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAdmin;
}

/**
 * Résout l'origine publique de l'application pour construire les URLs de retour Stripe Checkout.
 */
export function resolvePublicOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    const parsed = parseSafePublicUrl(configured);
    if (parsed) {
      return parsed.origin;
    }
    try {
      const url = new URL(configured);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return url.origin;
      }
    } catch {
      // Fallback sur l'environnement Vercel / requête entrante
    }
  }

  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    const cleanHost = vercelHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (cleanHost) {
      return `https://${cleanHost}`;
    }
  }

  return new URL(request.url).origin;
}
