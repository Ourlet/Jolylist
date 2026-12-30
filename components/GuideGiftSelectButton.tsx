"use client";

import { Check, Plus } from "lucide-react";
import {
  useGiftSelection,
  type DraftSelectedGift,
} from "@/components/GiftSelectionProvider";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";

interface GuideGiftSelectButtonProps {
  item: DraftSelectedGift;
  variant?: "solid" | "outline";
  className?: string;
}

export function GuideGiftSelectButton({
  item,
  variant = "solid",
  className,
}: GuideGiftSelectButtonProps) {
  const { hasItem, toggleItem, hydrated } = useGiftSelection();
  const selected = hydrated && hasItem(item.id, item.title);

  const handleClick = () => {
    const action = toggleItem(item);
    trackEvent("guide_item_selected", {
      action,
      sourceGuideSlug: item.sourceGuideSlug,
    });
  };

  if (variant === "outline") {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={selected}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
          selected
            ? "border-forest bg-forest text-white shadow-2xs"
            : "border-forest/25 bg-cream/60 text-forest hover:border-forest hover:bg-forest hover:text-white",
          className
        )}
      >
        {selected ? (
          <>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Ajouté
          </>
        ) : (
          <>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Ajouter à ma sélection
          </>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={selected}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-semibold transition",
        selected
          ? "border border-forest/30 bg-forest-soft text-forest-ink hover:bg-forest-soft/80"
          : "bg-forest text-white hover:opacity-95",
        className
      )}
    >
      {selected ? (
        <>
          <Check className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
          Ajouté
        </>
      ) : (
        <>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Ajouter à ma sélection
        </>
      )}
    </button>
  );
}
