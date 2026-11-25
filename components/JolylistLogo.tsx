import React from "react";
import { cn } from "@/lib/utils";

type JolylistLogoProps = {
  variant?: "light" | "dark" | "icon";
  size?: "sm" | "md" | "lg";
  className?: string;
};

const ICON_SIZES = {
  sm: "h-7 w-7",
  md: "h-8 w-8",
  lg: "h-10 w-10",
};

const TEXT_SIZES = {
  sm: "text-xl",
  md: "text-2xl",
  lg: "text-3xl",
};

export function JolylistMark({
  variant = "light",
  className,
}: {
  variant?: "light" | "dark";
  className?: string;
}) {
  const isDark = variant === "dark";

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      {isDark ? (
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="12"
          stroke="#FAF6F0"
          strokeOpacity="0.35"
          strokeWidth="2"
        />
      ) : (
        <rect width="64" height="64" rx="13" fill="#1F4E3D" />
      )}
      <path
        d="M35.5 21.2C29.5 21.2 23.5 19.6 24.4 15.2C25.2 11.6 30.5 12.8 35.2 20M35.8 21.2C42 20.4 47.8 16.5 46.2 11.8C44.8 8.2 38.8 10.6 35.6 20"
        stroke={isDark ? "#FFFFFF" : "#FAF6F0"}
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M33.5 25.8C37.5 25.4 41.5 24.6 44.5 23.4C43.2 25.2 42.5 26.8 42.5 30.2V43.5C42.5 50.4 37.8 54.8 30.8 54.8C25.2 54.8 21.8 51.7 21.8 47.9C21.8 45.2 23.8 43.2 26.3 43.2C28.4 43.2 30 44.7 30 46.8C30 48.2 29.2 49.3 28.2 50C28.9 51 30 51.6 31.4 51.6C34.6 51.6 36.2 49.1 36.2 43.8V29.8C36.2 27.3 35.3 26.3 33.5 25.8Z"
        fill={isDark ? "#FFFFFF" : "#FAF6F0"}
      />
      <polygon
        points="22.5,28 23.5,31.7 26.7,29.8 24.8,33 28.5,34 24.8,35 26.7,38.2 23.5,36.3 22.5,40 21.5,36.3 18.3,38.2 20.2,35 16.5,34 20.2,33 18.3,29.8 21.5,31.7"
        fill={isDark ? "#FBECE7" : "#A34326"}
      />
    </svg>
  );
}

export function JolylistLogo({
  variant = "light",
  size = "md",
  className,
}: JolylistLogoProps) {
  if (variant === "icon") {
    return (
      <JolylistMark variant="light" className={cn(ICON_SIZES[size], className)} />
    );
  }

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <JolylistMark variant={variant} className={ICON_SIZES[size]} />
      <span
        className={cn(
          "font-serif font-bold tracking-tight leading-none",
          TEXT_SIZES[size],
          variant === "dark" ? "text-white" : "text-[#1F4E3D]"
        )}
      >
        Jolylist
      </span>
    </span>
  );
}
