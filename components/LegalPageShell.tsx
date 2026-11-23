import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Info, ShieldCheck } from "lucide-react";
import { LEGAL_ENTITY } from "@/lib/legal-config";
import { cn } from "@/lib/utils";

type LegalPath = "/cgv" | "/confidentialite" | "/mentions-legales";

interface LegalPageShellProps {
  eyebrow: string;
  title: string;
  summary: string;
  currentPath: LegalPath;
  children: ReactNode;
}

const LEGAL_TABS: { href: LegalPath; label: string }[] = [
  { href: "/cgv", label: "CGU / CGV (Pass & Affiliation)" },
  { href: "/confidentialite", label: "Confidentialité (RGPD)" },
  { href: "/mentions-legales", label: "Mentions légales" },
];

export function LegalPageShell({
  eyebrow,
  title,
  summary,
  currentPath,
  children,
}: LegalPageShellProps) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-8 sm:py-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-sm border border-outline-variant bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-colors hover:border-forest hover:bg-cream sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Retour à l&apos;accueil</span>
        </Link>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-semibold text-forest-ink">
          <ShieldCheck className="h-3.5 w-3.5 text-forest" />
          Mise à jour : {LEGAL_ENTITY.lastUpdated}
        </span>
      </div>

      {/* Navigation entre documents légaux */}
      <nav
        aria-label="Documents légaux"
        className="flex flex-wrap gap-2 rounded-xl border border-cream-dark bg-white p-1.5"
      >
        {LEGAL_TABS.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors",
              currentPath === tab.href
                ? "bg-forest text-white"
                : "text-muted hover:bg-cream hover:text-ink"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {LEGAL_ENTITY.hasPlaceholders && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <p>
            <strong>Mentions éditeur à finaliser avant ouverture commerciale :</strong>{" "}
            renseignez vos variables d&apos;identité juridique (
            <code>NEXT_PUBLIC_LEGAL_ENTITY_NAME</code>,{" "}
            <code>NEXT_PUBLIC_LEGAL_SIRET</code>,{" "}
            <code>NEXT_PUBLIC_LEGAL_ADDRESS</code>) dans la configuration de
            production.
          </p>
        </div>
      )}

      <article className="rounded-2xl border border-cream-dark bg-white p-6 shadow-2xs sm:p-10">
        <header className="border-b border-cream-dark pb-6">
          <p className="text-xs font-bold uppercase tracking-widest text-terracotta">
            {eyebrow}
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-bold text-ink sm:text-4xl">
            {title}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">{summary}</p>
        </header>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-ink/90">
          {children}
        </div>
      </article>
    </div>
  );
}
