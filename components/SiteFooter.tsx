"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, ShieldCheck, Sparkles } from "lucide-react";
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
            <span className="font-serif text-base font-bold text-forest">
              CadeauBot
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-forest" />
              Liste 100 % gratuite • Zéro doublon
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
            <Link href="/" className="font-medium text-forest hover:underline">
              Créer une liste CadeauBot →
            </Link>
          </div>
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
              <span className="font-serif text-xl font-bold tracking-tight text-forest">
                CadeauBot
              </span>
              <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest-ink">
                Thoughtfully Éditorial
              </span>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Le premier Personal Shopper IA pour créer des listes de cadeaux
              sans doublon, comparer les prix multi-marchands et guider vos
              proches en toute transparence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-forest" />
              Zéro doublon sans compte
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              Comparateur de prix IA
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-forest" />
              Transparence EU AI Act
            </span>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-cream-dark pt-6 text-xs text-muted">
          <p>© 2026 CadeauBot — Listes de cadeaux intelligentes &amp; comparateur IA.</p>
          <div className="flex flex-wrap gap-5">
            <Link href="/" className="hover:text-ink">
              Accueil
            </Link>
            {signedInEmail ? (
              <>
                <Link href="/dashboard" className="hover:text-ink">
                  Dashboard Parent
                </Link>
                <Link href="/dashboard/compte" className="hover:text-ink">
                  Mon compte
                </Link>
                <Link href="/dashboard/nouvelle-liste" className="hover:text-ink">
                  Composer une liste
                </Link>
              </>
            ) : (
              <>
                <Link href="/liste/demo" className="hover:text-ink">
                  Voir un exemple
                </Link>
                <Link href="/dashboard/nouvelle-liste" className="hover:text-ink">
                  Composer une liste
                </Link>
                <Link href="/login" className="hover:text-ink">
                  Connexion
                </Link>
              </>
            )}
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
