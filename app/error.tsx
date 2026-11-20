"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function GlobalSegmentError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("[CadeauBot Segment Error]", error);
  }, [error]);

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16 sm:px-8">
      <div className="flex w-full max-w-lg flex-col items-center gap-5 rounded-2xl border border-cream-dark bg-white p-8 text-center shadow-sm sm:p-10">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-terracotta-soft text-terracotta">
          <AlertTriangle className="h-6 w-6" />
        </span>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-terracotta">
            Incident temporaire
          </p>
          <h1 className="font-serif text-2xl font-bold text-ink sm:text-3xl">
            Une erreur inattendue est survenue
          </h1>
          <p className="text-sm leading-relaxed text-muted">
            Aucun paiement n&apos;a été déclenché par cette interruption. Vous
            pouvez relancer le chargement ou revenir à l&apos;accueil.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center gap-2 rounded-sm bg-forest px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Réessayer</span>
          </button>
          <Link
            href="/"
            className="rounded-sm border border-outline-variant bg-cream px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-forest"
          >
            Accueil CadeauBot
          </Link>
        </div>
      </div>
    </div>
  );
}
