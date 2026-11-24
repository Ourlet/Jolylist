"use client";

import { useMemo } from "react";
import QRCode from "qrcode";

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

/**
 * Rendu vectoriel SVG pur d'un QR code (URL de liste ou payload SEPA EPC).
 * Utilise l'API synchrone `QRCode.create` sans `dangerouslySetInnerHTML`.
 */
export function QrCodeSvg({
  value,
  size = 148,
  label = "QR Code",
  className,
}: QrCodeSvgProps) {
  const qr = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const code = QRCode.create(trimmed, { errorCorrectionLevel: "M" });
      const modules = code.modules;
      const count = modules.size;
      const paths: string[] = [];

      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (modules.get(r, c)) {
            paths.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }

      return { count, pathData: paths.join("") };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) return null;

  const viewBox = `-2 -2 ${qr.count + 4} ${qr.count + 4}`;

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={viewBox}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect
        x={-2}
        y={-2}
        width={qr.count + 4}
        height={qr.count + 4}
        fill="#FFFFFF"
      />
      <path d={qr.pathData} fill="#1C241E" />
    </svg>
  );
}
