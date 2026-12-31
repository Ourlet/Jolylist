"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, ShieldCheck, Sparkles } from "lucide-react";
import { JolylistLogo } from "@/components/JolylistLogo";
import { trackEvent } from "@/lib/analytics";
import { isRealGuestListPathname } from "@/lib/auth-helpers";
import { getSupabaseClient } from "@/lib/supabase";

export function SiteFooter() {
  const pathname = usePathname();
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) {
        setSignedInEmail(data.session?.user?.email ?? null);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setSignedInEmail(session?.user?.email ?? null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const isGuestOnlyContext =
    isRealGuestListPathname(pathname) && !signedInEmail;

  if (isGuestOnlyContext) {
    return (
      <footer className="border-t border-cream-dark bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-muted sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <JolylistLogo size="sm" />
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-forest" />
              Offert avec Jolylist • Réservation gratuite, sans compte et sans doublon
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/cgv" className="hover:text-ink">
              CGV
            </Link>
            <Link href="/confidentialite" className="hover:text-ink">
              Confidentialité
            </Link>
            <Link href="/mentions-legales" className="hover:text-ink">
              Mentions légales
            </Link>
            <Link
              href="/"
              onClick={() =>
                trackEvent("cta_create_list", { location: "guest_footer" })
              }
              className="font-medium text-forest hover:underline"
            >
              Créer la mienne gratuitement →
            </Link>
          </div>
          <p className="w-full text-[11px] text-muted/80">
            En tant que Partenaire Amazon, je réalise un bénéfice sur les achats
            remplissant les conditions requises.
          </p>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-cream-dark bg-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-md space-y-2">
            <div className="flex items-center gap-2.5">
              <JolylistLogo size="md" />
            </div>
            <p className="text-xs leading-relaxed text-muted">
              L&apos;allié des parents organisés : des idées cadeaux sur mesure,
              zéro doublon et les meilleurs prix trouvés pour tes proches, en
              toute transparence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-forest" />
              Zéro doublon, sans compte
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              Meilleurs prix vérifiés
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-forest" />
              0 % de frais sur les participations
            </span>
          </div>
        </div>

        <nav
          aria-label="Guides et comparatifs"
          className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-cream-dark pt-5 text-xs text-muted"
        >
          <span className="font-semibold text-ink">Guides &amp; Comparatifs :</span>
          <Link
            href="/comparatif-liste-cadeaux-universelle"
            className="transition hover:text-forest hover:underline"
          >
            Jolylist vs MesEnvies vs Kadolog
          </Link>
          <Link
            href="/liste-cadeaux-sans-frais-cagnotte"
            className="transition hover:text-forest hover:underline"
          >
            Participations sans frais de cagnotte
          </Link>
          <Link
            href="/liste-naissance-minimaliste"
            className="transition hover:text-forest hover:underline"
          >
            Modèle liste de naissance minimaliste
          </Link>
          <Link
            href="/modele-liste-cadeaux-noel-ado"
            className="transition hover:text-forest hover:underline"
          >
            Modèle liste de Noël ado 2026
          </Link>
        </nav>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-cream-dark pt-6 text-xs text-muted">
          <div className="space-y-1">
            <p>© 2026 Jolylist — Des listes de cadeaux simples, jolies et sans doublon.</p>
            <p className="text-[11px] text-muted/80">
              En tant que Partenaire Amazon, je réalise un bénéfice sur les
              achats remplissant les conditions requises.
            </p>
          </div>
          <div className="flex flex-wrap gap-5">
            <Link href="/" className="hover:text-ink">
              Accueil
            </Link>
            {signedInEmail ? (
              <>
                <Link href="/dashboard" className="hover:text-ink">
                  Mes listes
                </Link>
                <Link href="/dashboard/compte" className="hover:text-ink">
                  Mon compte
                </Link>
                <Link href="/dashboard/nouvelle-liste" className="hover:text-ink">
                  Créer ma liste
                </Link>
              </>
            ) : (
              <>
                <Link href="/liste/demo" className="hover:text-ink">
                  Voir un exemple
                </Link>
                <Link href="/dashboard/nouvelle-liste" className="hover:text-ink">
                  Créer ma liste
                </Link>
                <Link href="/login" className="hover:text-ink">
                  Connexion
                </Link>
              </>
            )}
            <Link href="/idees-cadeaux" className="hover:text-ink">
              Idées cadeaux
            </Link>
            <Link href="/cgv" className="hover:text-ink">
              CGV
            </Link>
            <Link href="/confidentialite" className="hover:text-ink">
              Confidentialité
            </Link>
            <Link href="/mentions-legales" className="hover:text-ink">
              Mentions légales
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
