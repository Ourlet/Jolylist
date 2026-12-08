"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, Menu, X } from "lucide-react";
import { JolylistLogo } from "@/components/JolylistLogo";
import { trackEvent } from "@/lib/analytics";
import { isRealGuestListPathname } from "@/lib/auth-helpers";
import { getSupabaseClient } from "@/lib/supabase";
import { cn } from "@/lib/utils";

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;
    async function syncSession() {
      const { data } = await client!.auth.getSession();
      if (!active) return;
      setSignedInEmail(data.session?.user?.email ?? null);
    }
    void syncSession();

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

  // Invité non connecté sur une vraie liste : vue strictement dédiée à la liste partagée
  const isGuestOnlyView = isRealGuestListPathname(pathname) && !signedInEmail;

  if (isGuestOnlyView) {
    return (
      <header className="sticky top-0 z-30 border-b border-cream-dark bg-cream/95 backdrop-blur-sm">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-3 items-center gap-2 px-4 sm:h-20 sm:px-8">
          <div />
          <JolylistLogo size="md" className="justify-self-center" />
          <span className="inline-flex items-center gap-1.5 justify-self-end text-xs font-semibold text-forest">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">
              Liste gratuite • Zéro doublon • Sans compte
            </span>
          </span>
        </div>
      </header>
    );
  }

  const navLinks = signedInEmail
    ? [
        { href: "/", label: "Accueil" },
        { href: "/dashboard", label: "Mes listes" },
        { href: "/idees-cadeaux", label: "Idées cadeaux" },
      ]
    : [
        { href: "/", label: "Accueil" },
        { href: "/liste/demo", label: "Voir un exemple" },
        { href: "/idees-cadeaux", label: "Idées cadeaux" },
      ];

  const showPromoBanner =
    !signedInEmail &&
    !isRealGuestListPathname(pathname) &&
    !pathname.startsWith("/dashboard");

  return (
    <>
      {showPromoBanner && (
        <div className="bg-forest px-4 py-2 text-center text-xs font-medium tracking-wide text-white">
          Crée ta liste gratuitement • Zéro doublon • 0 % de frais sur les
          participations
        </div>
      )}

      {/* Global Website Header */}
      <header className="sticky top-0 z-30 border-b border-cream-dark bg-cream/95 backdrop-blur-sm">
        <div className="mx-auto grid h-16 max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-2 px-3 sm:h-20 sm:grid-cols-[1fr_auto_1fr] sm:gap-3 sm:px-8">
          {/* Colonne Gauche : Nav Desktop ou Hamburger Mobile */}
          <div className="flex items-center justify-self-start">
            <nav
              aria-label="Navigation principale"
              className="hidden items-center gap-1.5 xl:gap-2 lg:flex"
            >
              {navLinks.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : item.href === "/dashboard"
                      ? pathname === "/dashboard" ||
                        pathname.startsWith("/dashboard/liste/")
                      : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "whitespace-nowrap rounded-sm border px-2.5 py-1.5 text-xs font-semibold shadow-2xs transition-colors duration-state-change xl:px-3",
                      isActive
                        ? "border-forest bg-forest-soft text-forest-ink"
                        : "border-outline-variant/80 bg-white/85 text-ink hover:border-forest hover:bg-white hover:text-forest"
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-outline-variant bg-white text-ink shadow-2xs transition-colors hover:border-forest lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>

          {/* Colonne Centre : Logo verrouillé au centre */}
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="justify-self-center focus:outline-none"
          >
            <JolylistLogo size="md" />
          </Link>

          {/* Colonne Droite : Mon compte / Connexion + CTA */}
          <div className="flex items-center gap-2 justify-self-end sm:gap-3">
            {signedInEmail ? (
              <Link
                href="/dashboard/compte"
                title={signedInEmail}
                className={cn(
                  "hidden items-center gap-2 whitespace-nowrap rounded-sm border px-3.5 py-2 text-xs font-semibold shadow-2xs transition-colors duration-state-change sm:inline-flex sm:text-sm",
                  pathname.startsWith("/dashboard/compte")
                    ? "border-forest bg-forest-soft text-forest-ink"
                    : "border-outline-variant bg-white text-ink hover:border-forest hover:bg-forest-soft/50 hover:text-forest"
                )}
              >
                <span className="h-2 w-2 rounded-full bg-forest" />
                Mon compte
              </Link>
            ) : (
              <Link
                href="/login"
                className={cn(
                  "hidden whitespace-nowrap rounded-sm border px-3.5 py-2 text-xs font-semibold shadow-2xs transition-colors duration-state-change sm:inline-block sm:text-sm",
                  pathname === "/login"
                    ? "border-forest bg-forest-soft text-forest-ink"
                    : "border-outline-variant bg-white text-ink hover:border-forest hover:bg-forest-soft/50 hover:text-forest"
                )}
              >
                Connexion
              </Link>
            )}

            <Link
              href="/dashboard/nouvelle-liste"
              onClick={() => {
                trackEvent("cta_create_list", { location: "navbar" });
                setMobileOpen(false);
                window.dispatchEvent(new Event("cadeaubot:new-list-reset"));
              }}
              className="whitespace-nowrap rounded-sm bg-terracotta px-2.5 py-1.5 text-xs font-semibold text-white transition-opacity duration-state-change hover:opacity-90 sm:px-5 sm:py-2.5 sm:text-sm"
            >
              Créer ma liste
            </Link>
          </div>
        </div>

        {/* Menu Mobile */}
        {mobileOpen && (
          <div className="border-t border-cream-dark bg-white px-4 pb-5 pt-3 shadow-md lg:hidden">
            <nav className="flex flex-col gap-2" aria-label="Navigation mobile">
              {navLinks.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : item.href === "/dashboard"
                      ? pathname === "/dashboard" ||
                        pathname.startsWith("/dashboard/liste/")
                      : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "rounded-sm border px-3.5 py-2.5 text-sm font-semibold transition-colors",
                      isActive
                        ? "border-forest bg-forest-soft text-forest-ink"
                        : "border-outline-variant/70 bg-cream/50 text-ink hover:border-forest hover:bg-cream"
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {signedInEmail ? (
                <Link
                  href="/dashboard/compte"
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "rounded-sm border px-3.5 py-2.5 text-sm font-semibold transition-colors",
                    pathname.startsWith("/dashboard/compte")
                      ? "border-forest bg-forest-soft text-forest-ink"
                      : "border-outline-variant/70 bg-white text-ink hover:border-forest hover:bg-cream"
                  )}
                >
                  Mon compte ({signedInEmail})
                </Link>
              ) : (
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "rounded-sm border px-3.5 py-2.5 text-sm font-semibold transition-colors",
                    pathname === "/login"
                      ? "border-forest bg-forest-soft text-forest-ink"
                      : "border-outline-variant/70 bg-white text-ink hover:border-forest hover:bg-cream"
                  )}
                >
                  Connexion
                </Link>
              )}
            </nav>
          </div>
        )}
      </header>
    </>
  );
}
