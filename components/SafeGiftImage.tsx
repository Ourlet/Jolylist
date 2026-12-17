"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";
import { cn, toSafeImageSrc } from "@/lib/utils";

interface SafeGiftImageProps extends Omit<ImageProps, "src" | "onError"> {
  src?: ImageProps["src"] | null;
  fallbackSrc?: string;
  category?: string | null;
  titleHint?: string | null;
}

const DEFAULT_FALLBACK = "/images/hero-gift-box.svg";

const GENERIC_LOCAL_PLACEHOLDERS = new Set([
  "/images/hero-gift-box.svg",
  "/images/space-kit.svg",
  "/images/dino-kit.svg",
  "/images/telescope.svg",
]);

function normalizeHint(value?: string | null): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Sélectionne une illustration éditoriale de secours cohérente en priorisant la
 * catégorie du cadeau, puis un éventuel indice dans son titre.
 */
export function resolveCategoryFallbackImage(
  category?: string | null,
  titleHint?: string | null
): string | null {
  const cat = normalizeHint(category);
  const title = normalizeHint(titleHint);

  if (cat) {
    if (/(telescop|lunette)/.test(title)) {
      return "/images/telescope.svg";
    }
    if (/(astronom|espace|cosmos|etoile|planet|fusee)/.test(cat)) {
      return "/images/space-kit.svg";
    }
    if (/(paleontolog|dino|fossile|prehist)/.test(cat)) {
      return "/images/dino-kit.svg";
    }
    if (/(lecture|livre|decouverte|bd|histoire|roman|conte)/.test(cat)) {
      return "/images/book-kit.svg";
    }
    if (
      /(tech|science|robot|logique|stem|cod|electron|construc|mecan|chimie)/.test(
        cat
      )
    ) {
      return "/images/robot-kit.svg";
    }
    if (/(creati|art|dessin|musiqu|loisir|nature|sport|jeu|plein air)/.test(cat)) {
      return "/images/creative-kit.svg";
    }
  }

  if (title) {
    if (/(telescop|lunette)/.test(title)) {
      return "/images/telescope.svg";
    }
    if (/(fusee|espace|planet|astro|cosmos|lune)/.test(title)) {
      return "/images/space-kit.svg";
    }
    if (/(dino|fossile|paleo|t-rex)/.test(title)) {
      return "/images/dino-kit.svg";
    }
    if (/(livre|atlas|encyclop|bd|lecture|histoire|conte)/.test(title)) {
      return "/images/book-kit.svg";
    }
    if (
      /(robot|science|chimie|microscope|circuit|engrenage|lego|codage)/.test(
        title
      )
    ) {
      return "/images/robot-kit.svg";
    }
    if (
      /(peinture|dessin|musique|guitare|velo|puzzle|creati|origami|serre|botan)/.test(
        title
      )
    ) {
      return "/images/creative-kit.svg";
    }
  }

  return null;
}

/**
 * Affiche une image cadeau via next/image avec bascule automatique vers un
 * visuel local de remplacement cohérent avec la catégorie du cadeau.
 */
export function SafeGiftImage({
  src,
  alt,
  fallbackSrc = DEFAULT_FALLBACK,
  category,
  titleHint,
  unoptimized = true,
  className,
  ...rest
}: SafeGiftImageProps) {
  const [erroredSrc, setErroredSrc] = useState<string | null>(null);

  const normalizedSrc =
    typeof src === "string" ? toSafeImageSrc(src) ?? "" : src;
  const srcKey =
    typeof normalizedSrc === "string"
      ? normalizedSrc
      : normalizedSrc
        ? "__static__"
        : "";

  const categoryOnlyFallback = resolveCategoryFallbackImage(
    category,
    typeof alt === "string" ? alt : titleHint
  );
  const fullFallback = resolveCategoryFallbackImage(
    category,
    titleHint ?? (typeof alt === "string" ? alt : null)
  );
  const effectiveFallback =
    fallbackSrc !== DEFAULT_FALLBACK
      ? fallbackSrc
      : fullFallback ?? DEFAULT_FALLBACK;

  // Remplace les anciens placeholders génériques locaux uniquement lorsqu'une catégorie explicite oriente vers une illustration dédiée
  const shouldUpgradePlaceholder =
    Boolean(category) &&
    typeof normalizedSrc === "string" &&
    GENERIC_LOCAL_PLACEHOLDERS.has(normalizedSrc) &&
    categoryOnlyFallback !== null;

  const isFallbackActive =
    !normalizedSrc ||
    shouldUpgradePlaceholder ||
    (srcKey !== "" && erroredSrc === srcKey);
  const resolvedSrc = isFallbackActive
    ? shouldUpgradePlaceholder && categoryOnlyFallback
      ? categoryOnlyFallback
      : effectiveFallback
    : normalizedSrc;
  const isExternalPhoto =
    typeof resolvedSrc === "string" && /^https?:\/\//i.test(resolvedSrc);
  const resolvedClassName = isExternalPhoto
    ? cn(
        className ? className.replace(/\bobject-cover\b/g, "") : "",
        "object-contain bg-white p-2"
      )
    : className;
  const resolvedSizes =
    rest.fill && !rest.sizes
      ? "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
      : rest.sizes;

  return (
    <Image
      {...rest}
      sizes={resolvedSizes}
      src={resolvedSrc}
      alt={alt}
      unoptimized={unoptimized}
      referrerPolicy={rest.referrerPolicy ?? "no-referrer"}
      loading={rest.priority ? undefined : (rest.loading ?? "lazy")}
      className={resolvedClassName}
      onError={() => {
        if (!isFallbackActive && srcKey) {
          setErroredSrc(srcKey);
        }
      }}
    />
  );
}
