"use client";

import { CheckSquare, ListChecks } from "lucide-react";
import {
  useGiftSelection,
  type DraftSelectedGift,
} from "@/components/GiftSelectionProvider";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";

interface GuideBulkSelectButtonProps {
  items: DraftSelectedGift[];
  sourceGuideSlug: string;
  label?: string;
  className?: string;
}

export function GuideBulkSelectButton({
  items,
  sourceGuideSlug,
  label,
  className,
}: GuideBulkSelectButtonProps) {
  const { hasItem, addMany, removeMany, hydrated } = useGiftSelection();

  const selectedCount = hydrated
    ? items.filter((item) => hasItem(item.id, item.title)).length
    : 0;
  const allSelected = items.length > 0 && selectedCount === items.length;
  const displayLabel = label || `${items.length} idées`;

  const handleClick = () => {
    if (allSelected) {
      removeMany(items.map((item) => item.id));
      trackEvent("guide_bulk_select", {
        action: "clear_all",
        count: items.length,
        sourceGuideSlug,
      });
    } else {
      addMany(items);
      trackEvent("guide_bulk_select", {
        action: "select_all",
        count: items.length,
        sourceGuideSlug,
      });
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={allSelected}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition sm:text-sm",
        allSelected
          ? "border-forest/30 bg-forest-soft text-forest-ink hover:bg-forest-soft/80"
          : "border-forest bg-forest text-white shadow-2xs hover:opacity-95",
        className
      )}
    >
      {allSelected ? (
        <>
          <CheckSquare className="h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
          Tout désélectionner ({items.length})
        </>
      ) : (
        <>
          <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />
          {selectedCount > 0
            ? `Tout sélectionner (${selectedCount}/${items.length})`
            : `Tout sélectionner (${displayLabel})`}
        </>
      )}
    </button>
  );
}
