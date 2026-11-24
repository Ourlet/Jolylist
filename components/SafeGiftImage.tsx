"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";

interface SafeGiftImageProps extends Omit<ImageProps, "src" | "onError"> {
  src?: ImageProps["src"] | null;
  fallbackSrc?: string;
}

const DEFAULT_FALLBACK = "/images/hero-gift-box.svg";

/**
 * Affiche une image cadeau via next/image avec bascule automatique vers un
 * visuel local de remplacement si l'URL externe est invalide ou inaccessible.
 */
export function SafeGiftImage({
  src,
  alt,
  fallbackSrc = DEFAULT_FALLBACK,
  unoptimized = true,
  ...rest
}: SafeGiftImageProps) {
  const [erroredSrc, setErroredSrc] = useState<string | null>(null);

  const normalizedSrc = typeof src === "string" ? src.trim() : src;
  const srcKey =
    typeof normalizedSrc === "string"
      ? normalizedSrc
      : normalizedSrc
        ? "__static__"
        : "";

  const isFallbackActive =
    !normalizedSrc || (srcKey !== "" && erroredSrc === srcKey);
  const resolvedSrc = isFallbackActive ? fallbackSrc : normalizedSrc;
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
      onError={() => {
        if (!isFallbackActive && srcKey) {
          setErroredSrc(srcKey);
        }
      }}
    />
  );
}
