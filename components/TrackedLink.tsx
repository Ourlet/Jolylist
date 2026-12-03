"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import {
  trackEvent,
  type AnalyticsEventData,
  type AnalyticsEventName,
} from "@/lib/analytics";

interface TrackedLinkProps extends ComponentProps<typeof Link> {
  eventName: AnalyticsEventName;
  eventData?: AnalyticsEventData;
}

export function TrackedLink({
  eventName,
  eventData,
  onClick,
  ...props
}: TrackedLinkProps) {
  return (
    <Link
      {...props}
      onClick={(e) => {
        trackEvent(eventName, eventData);
        onClick?.(e);
      }}
    />
  );
}
