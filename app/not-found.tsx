import Link from "next/link";
import { Gift, ShieldCheck } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16 sm:px-8">
      <div className="flex w-full max-w-lg flex-col items-center gap-5 rounded-2xl border border-cream-dark bg-white p-8 text-center shadow-sm sm:p-10">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-terracotta-soft text-terracotta">
          <Gift className="h-6 w-6" />
        </span>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-terracotta">
            Erreur 404
          </p>
          <h1 className="font-serif text-3xl font-bold text-ink">
            Page ou liste introuvable
          </h1>
          <p className="text-sm leading-relaxed text-muted">
            Le lien que tu as suivi est peut-être incomplet, expiré, ou cette
            liste a été clôturée. Demande aux parents de te renvoyer le lien
            exact de leur liste.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="rounded-sm bg-forest px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
          >
            Retour à l&apos;accueil
          </Link>
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-forest" />
          Jolylist — Des listes de cadeaux simples, jolies et sans doublon.
        </p>
      </div>
    </div>
  );
}
