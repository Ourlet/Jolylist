"use client";

import { useMemo } from "react";
import QRCode from "qrcode";

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
  variant?: "default" | "swiss";
}

/**
 * Rendu vectoriel SVG pur d'un QR code (URL de liste, SEPA EPC ou QR-facture suisse SIX).
 * Utilise l'API synchrone `QRCode.create` sans `dangerouslySetInnerHTML`.
 */
export function QrCodeSvg({
  value,
  size = 148,
  label = "QR Code",
  className,
  variant = "default",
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

  const isSwiss = variant === "swiss";
  const quiet = isSwiss ? 4 : 2;
  const viewBox = `${-quiet} ${-quiet} ${qr.count + quiet * 2} ${qr.count + quiet * 2}`;
  const center = qr.count / 2;
  const boxSize = qr.count * 0.165;
  const blackSize = boxSize * 0.84;
  const crossArmLength = blackSize * 0.68;
  const crossArmThickness = blackSize * 0.22;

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
        x={-quiet}
        y={-quiet}
        width={qr.count + quiet * 2}
        height={qr.count + quiet * 2}
        fill="#FFFFFF"
      />
      <path d={qr.pathData} fill={isSwiss ? "#000000" : "#1C241E"} />
      {isSwiss && (
        <g aria-hidden="true">
          <rect
            x={center - boxSize / 2}
            y={center - boxSize / 2}
            width={boxSize}
            height={boxSize}
            fill="#FFFFFF"
          />
          <rect
            x={center - blackSize / 2}
            y={center - blackSize / 2}
            width={blackSize}
            height={blackSize}
            fill="#000000"
          />
          <rect
            x={center - crossArmLength / 2}
            y={center - crossArmThickness / 2}
            width={crossArmLength}
            height={crossArmThickness}
            fill="#FFFFFF"
          />
          <rect
            x={center - crossArmThickness / 2}
            y={center - crossArmLength / 2}
            width={crossArmThickness}
            height={crossArmLength}
            fill="#FFFFFF"
          />
        </g>
      )}
    </svg>
  );
}
