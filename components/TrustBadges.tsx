import { Lock, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface TrustBadgesProps {
  variant?: "compact" | "full";
  className?: string;
}

export function TrustBadges({ variant = "compact", className }: TrustBadgesProps) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3 sm:gap-5", className)}>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-semibold text-forest-ink">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-forest" />
        100 % gratuit &amp; zéro doublon invités
      </span>

      <span className="inline-flex items-center gap-1.5 rounded-full bg-terracotta-soft px-3 py-1 text-xs font-semibold text-terracotta-ink">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-terracotta" />
        Comparateur de prix multi-marchands IA
      </span>

      {variant === "full" && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cream-dark bg-white px-3 py-1 text-xs font-semibold text-ink">
          <Lock className="h-3.5 w-3.5 shrink-0 text-forest" />
          Transparence EU AI Act
        </span>
      )}
    </div>
  );
}
