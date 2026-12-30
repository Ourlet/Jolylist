"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  Crown,
  Download,
  ExternalLink,
  FileQuestion,
  Filter,
  HeartHandshake,
  KeyRound,
  Lock,
  Mail,
  MousePointerClick,
  RefreshCw,
  Search,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface AdminTierBreakdownEntry {
  count: number;
  revenueCents: number;
}

interface AdminRevenueSummary {
  passSalesCount: number;
  passRevenueCents: number;
  tipSalesCount: number;
  tipRevenueCents: number;
  grossRevenueCents: number;
  stripeFeesCents: number;
  netSettledCents: number;
  settledSalesCount: number;
  refundedCount: number;
  disputedCount: number;
  totalListsCount: number;
  premiumListsCount: number;
  conversionRatePct: number;
  tierBreakdown?: {
    radar_pack: AdminTierBreakdownEntry;
    event_pack: AdminTierBreakdownEntry;
    full_pack: AdminTierBreakdownEntry;
    legacy: AdminTierBreakdownEntry;
  };
  listsByTier?: {
    free: number;
    radar_pack: number;
    event_pack: number;
    full_pack: number;
  };
}

type ResolvedPassTier =
  | "radar_pack"
  | "event_pack"
  | "full_pack"
  | "legacy"
  | "guest_tip";

interface AdminDigitalSaleRow {
  id: string;
  sale_type: "list_pass" | "guest_tip";
  resolved_tier?: ResolvedPassTier;
  parent_id: string | null;
  list_id: string | null;
  gift_id: string | null;
  amount_cents: number;
  currency: string;
  stripe_session_id: string;
  stripe_payment_intent_id: string | null;
  stripe_fee_cents: number | null;
  net_cents: number | null;
  status: "paid" | "refunded" | "disputed";
  waived_withdrawal_right: boolean;
  created_at: string;
  refunded_at: string | null;
  parent_email: string | null;
  parent_name: string | null;
  list_slug: string | null;
  list_title: string | null;
  gift_title: string | null;
}

interface AdminAffiliationSummary {
  totalClicks: number;
  clicks7d: number;
  clicks30d: number;
  guestClicks?: number;
  parentClicks?: number;
  totalGiftsCount: number;
  takenGiftsCount: number;
  activeReservationsCount: number;
  fullReservationsCount?: number;
  partialPledgesCount?: number;
  confirmedParticipationsCount?: number;
  directPledgedVolumeCents?: number;
  directConfirmedVolumeCents?: number;
  reservationRatePct: number;
}

interface AdminMerchantBreakdownRow {
  merchant: string;
  total: number;
  clicks7d: number;
  clicks30d: number;
  guestClicks?: number;
  parentClicks?: number;
}

interface AdminNetworkBreakdownRow {
  network: string;
  total: number;
  clicks7d: number;
  clicks30d: number;
}

interface AdminOutboundClickRow {
  id: string;
  list_id: string | null;
  gift_id: string | null;
  actor_role?: "guest" | "parent";
  merchant: string;
  target_url: string;
  affiliate_network: string;
  created_at: string;
  list_slug: string | null;
  list_title: string | null;
  gift_title: string | null;
}

interface AdminClientRow {
  id: string;
  email: string | null;
  full_name: string | null;
}

interface AdminListRow {
  id: string;
  slug: string;
  title: string;
  parent_id: string | null;
  status: string;
  is_premium: boolean;
  premium_tier?: string;
}

interface NotificationEventRow {
  id: string;
  created_at: string;
  event_type: string;
  recipient_role: "admin" | "parent";
  recipient_email: string;
  subject: string;
  list_id: string | null;
  gift_id: string | null;
  provider: string;
  status: "sent" | "failed" | "skipped";
  error_message: string | null;
  acknowledged_at: string | null;
}

interface AdminOverviewResponse {
  ok: true;
  adminEmail: string;
  stripeDashboardBaseUrl: string;
  revenueSummary: AdminRevenueSummary;
  sales: AdminDigitalSaleRow[];
  affiliationSummary: AdminAffiliationSummary;
  merchantBreakdown: AdminMerchantBreakdownRow[];
  networkBreakdown: AdminNetworkBreakdownRow[];
  clicks: AdminOutboundClickRow[];
  clients: AdminClientRow[];
  lists: AdminListRow[];
  notifications: NotificationEventRow[];
}

type AuthState =
  | "loading"
  | "unauthenticated"
  | "forbidden"
  | "passcode_required"
  | "ready"
  | "error";

type TabId = "sales" | "affiliation" | "notifications";
type SaleTypeFilter =
  | "all"
  | "radar_pack"
  | "event_pack"
  | "full_pack"
  | "legacy"
  | "guest_tip";
type SaleStatusFilter = "all" | "paid" | "refunded" | "disputed";
type ClickRoleFilter = "all" | "guest" | "parent";
type NotifEventFilter =
  | "all"
  | "parent_participation_received"
  | "parent_rsvp_received"
  | "guest_participation_recap"
  | "guest_thank_you"
  | "parent_gift_reserved"
  | "parent_pass_activated"
  | "parent_price_drop_alert"
  | "parent_proposal_ready"
  | "admin_order_ready"
  | "parent_order_placed";

const PASS_TIER_LABELS: Record<ResolvedPassTier, string> = {
  radar_pack: "Radar Prix IA (4,90 €)",
  event_pack: "Pack Fête (7,90 €)",
  full_pack: "Pack Complet (9,90 €)",
  legacy: "Pass Liste Magique",
  guest_tip: "Pourboire invité",
};

const ADMIN_PASSCODE_STORAGE_KEY = "cadeaubot_admin_passcode";

function readStoredPasscode(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(ADMIN_PASSCODE_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function writeStoredPasscode(passcode: string): void {
  if (typeof window === "undefined") return;
  try {
    if (passcode.trim()) {
      window.sessionStorage.setItem(ADMIN_PASSCODE_STORAGE_KEY, passcode.trim());
    } else {
      window.sessionStorage.removeItem(ADMIN_PASSCODE_STORAGE_KEY);
    }
  } catch {
    // Stockage de session indisponible
  }
}

function buildAdminHeaders(
  token: string,
  passcode?: string
): Record<string, string> {
  const effectivePasscode = (passcode ?? readStoredPasscode()).trim();
  return {
    Authorization: `Bearer ${token}`,
    ...(effectivePasscode ? { "x-admin-passcode": effectivePasscode } : {}),
  };
}

function formatCurrencyCents(
  cents: number | null | undefined,
  currency?: string | null
): string {
  const safeCents =
    typeof cents === "number" && Number.isFinite(cents) ? cents : 0;
  const code = (currency || "eur").trim().toLowerCase();
  const sign = safeCents < 0 ? "-" : "";
  const formatted = (Math.abs(safeCents) / 100).toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (code === "eur" || code === "") {
    return `${sign}${formatted} €`;
  }
  return `${sign}${formatted} ${code.toUpperCase()}`;
}

function formatDateTimeFr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const SALE_STATUS_BADGES: Record<
  AdminDigitalSaleRow["status"],
  { label: string; className: string }
> = {
  paid: {
    label: "Payé ✓",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  refunded: {
    label: "Remboursé",
    className: "bg-stone-100 text-stone-700 border-stone-200",
  },
  disputed: {
    label: "Litige",
    className: "bg-rose-100 text-rose-800 border-rose-200",
  },
};

export function AdminBackofficeClient() {
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [passcodeSubmitting, setPasscodeSubmitting] = useState(false);
  const [hasPasscodeUnlocked, setHasPasscodeUnlocked] = useState(false);

  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("sales");

  const [selectedClientId, setSelectedClientId] = useState<string>("all");
  const [selectedListId, setSelectedListId] = useState<string>("all");
  const [adminSearch, setAdminSearch] = useState("");

  const [saleTypeFilter, setSaleTypeFilter] = useState<SaleTypeFilter>("all");
  const [saleStatusFilter, setSaleStatusFilter] =
    useState<SaleStatusFilter>("all");
  const [clickRoleFilter, setClickRoleFilter] =
    useState<ClickRoleFilter>("all");

  const [notifRoleFilter, setNotifRoleFilter] = useState<
    "all" | "admin" | "parent"
  >("all");
  const [notifStatusFilter, setNotifStatusFilter] = useState<
    "all" | "unread" | "sent" | "failed"
  >("all");
  const [notifEventFilter, setNotifEventFilter] =
    useState<NotifEventFilter>("all");
  const [notifBusyId, setNotifBusyId] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [exportingType, setExportingType] = useState<
    "sales" | "clicks" | "participations" | null
  >(null);
  const [actionBanner, setActionBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadOverview = useCallback(
    async (showSpinner = false, passcodeOverride?: string) => {
      if (showSpinner) {
        setRefreshing(true);
      }
      const supabase = getSupabaseClient();
      if (!supabase) {
        setErrorMessage("Client Supabase non configuré.");
        setAuthState("error");
        setRefreshing(false);
        return;
      }

      const { data: sessionData, error: sessionErr } =
        await supabase.auth.getSession();
      const token = sessionData?.session?.access_token ?? null;
      if (sessionErr || !token) {
        setAccessToken(null);
        setAuthState("unauthenticated");
        setRefreshing(false);
        return;
      }

      const activePasscode =
        passcodeOverride !== undefined
          ? passcodeOverride.trim()
          : readStoredPasscode();

      setAccessToken(token);
      try {
        const res = await fetch("/api/admin/overview", {
          headers: buildAdminHeaders(token, activePasscode),
          cache: "no-store",
        });
        if (res.status === 401) {
          setAuthState("unauthenticated");
          setRefreshing(false);
          return;
        }
        const json = (await res.json()) as
          | AdminOverviewResponse
          | { error?: string; code?: string };

        if (res.status === 403) {
          if ("code" in json && json.code === "PASSCODE_REQUIRED") {
            writeStoredPasscode("");
            setHasPasscodeUnlocked(false);
            setPasscodeError(
              passcodeOverride !== undefined
                ? "Code d'accès Back-Office incorrect."
                : null
            );
            setAuthState("passcode_required");
          } else {
            setAuthState("forbidden");
          }
          setRefreshing(false);
          return;
        }

        if (!res.ok || !("ok" in json) || !json.ok) {
          setErrorMessage(
            ("error" in json && json.error) ||
              "Erreur lors du chargement du back-office."
          );
          setAuthState("error");
          setRefreshing(false);
          return;
        }

        if (activePasscode) {
          writeStoredPasscode(activePasscode);
          setHasPasscodeUnlocked(true);
        } else {
          setHasPasscodeUnlocked(false);
        }
        setPasscodeError(null);
        setData(json);
        setAuthState("ready");
      } catch {
        setErrorMessage("Impossible de joindre l'API /api/admin/overview.");
        setAuthState("error");
      } finally {
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const supabase = getSupabaseClient();
      if (!supabase) {
        if (!cancelled) {
          setErrorMessage("Client Supabase non configuré.");
          setAuthState("error");
        }
        return;
      }

      const { data: sessionData, error: sessionErr } =
        await supabase.auth.getSession();
      const token = sessionData?.session?.access_token ?? null;
      if (cancelled) return;
      if (sessionErr || !token) {
        setAccessToken(null);
        setAuthState("unauthenticated");
        return;
      }

      const storedPasscode = readStoredPasscode();
      setAccessToken(token);
      try {
        const res = await fetch("/api/admin/overview", {
          headers: buildAdminHeaders(token, storedPasscode),
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.status === 401) {
          setAuthState("unauthenticated");
          return;
        }
        const json = (await res.json()) as
          | AdminOverviewResponse
          | { error?: string; code?: string };
        if (cancelled) return;

        if (res.status === 403) {
          if ("code" in json && json.code === "PASSCODE_REQUIRED") {
            writeStoredPasscode("");
            setHasPasscodeUnlocked(false);
            setAuthState("passcode_required");
          } else {
            setAuthState("forbidden");
          }
          return;
        }

        if (!res.ok || !("ok" in json) || !json.ok) {
          setErrorMessage(
            ("error" in json && json.error) ||
              "Erreur lors du chargement du back-office."
          );
          setAuthState("error");
          return;
        }

        const listParam = new URLSearchParams(window.location.search)
          .get("list")
          ?.trim();
        if (listParam) {
          setSelectedListId(listParam);
        }
        setHasPasscodeUnlocked(Boolean(storedPasscode));
        setData(json);
        setAuthState("ready");
      } catch {
        if (!cancelled) {
          setErrorMessage("Impossible de joindre l'API /api/admin/overview.");
          setAuthState("error");
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const { clientOptions, listOptions } = useMemo(() => {
    const clients = (data?.clients ?? [])
      .map((c) => {
        const label =
          c.full_name && c.email
            ? `${c.full_name} (${c.email})`
            : c.full_name || c.email || c.id.slice(0, 8);
        return { id: c.id, label };
      })
      .sort((a, b) => a.label.localeCompare(b.label, "fr"));

    const lists = (data?.lists ?? [])
      .map((l) => ({
        id: l.id,
        parentId: l.parent_id ?? "",
        title: l.title,
        slug: l.slug,
        isPremium: l.is_premium,
      }))
      .sort((a, b) => a.title.localeCompare(b.title, "fr"));

    return { clientOptions: clients, listOptions: lists };
  }, [data]);

  const visibleListOptions = useMemo(() => {
    if (selectedClientId === "all") return listOptions;
    return listOptions.filter((l) => l.parentId === selectedClientId);
  }, [listOptions, selectedClientId]);

  const effectiveListId = useMemo(() => {
    if (selectedListId === "all") return "all";
    if (visibleListOptions.some((l) => l.id === selectedListId)) {
      return selectedListId;
    }
    return "all";
  }, [visibleListOptions, selectedListId]);

  const listParentById = useMemo(() => {
    const map = new Map<string, string>();
    for (const list of listOptions) {
      if (list.parentId) {
        map.set(list.id, list.parentId);
      }
    }
    return map;
  }, [listOptions]);

  const normalizedSearch = adminSearch.trim().toLowerCase();

  const filteredSales = useMemo(() => {
    return (data?.sales ?? []).filter((sale) => {
      const resolvedParentId =
        sale.parent_id ||
        (sale.list_id ? listParentById.get(sale.list_id) ?? null : null);

      if (selectedClientId !== "all" && resolvedParentId !== selectedClientId) {
        return false;
      }
      if (effectiveListId !== "all" && sale.list_id !== effectiveListId) {
        return false;
      }
      if (saleTypeFilter !== "all") {
        const tier =
          sale.resolved_tier ??
          (sale.sale_type === "guest_tip" ? "guest_tip" : "legacy");
        if (tier !== saleTypeFilter) {
          return false;
        }
      }
      if (saleStatusFilter !== "all" && sale.status !== saleStatusFilter) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        sale.list_title,
        sale.list_slug,
        sale.gift_title,
        sale.parent_name,
        sale.parent_email,
        sale.stripe_session_id,
        sale.stripe_payment_intent_id,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [
    data,
    listParentById,
    selectedClientId,
    effectiveListId,
    saleTypeFilter,
    saleStatusFilter,
    normalizedSearch,
  ]);

  const filteredClicks = useMemo(() => {
    return (data?.clicks ?? []).filter((click) => {
      const resolvedParentId = click.list_id
        ? listParentById.get(click.list_id) ?? null
        : null;

      if (selectedClientId !== "all" && resolvedParentId !== selectedClientId) {
        return false;
      }
      if (effectiveListId !== "all" && click.list_id !== effectiveListId) {
        return false;
      }
      const role = click.actor_role === "parent" ? "parent" : "guest";
      if (clickRoleFilter !== "all" && role !== clickRoleFilter) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        click.merchant,
        click.affiliate_network,
        click.list_title,
        click.list_slug,
        click.gift_title,
        click.target_url,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [
    data,
    listParentById,
    selectedClientId,
    effectiveListId,
    clickRoleFilter,
    normalizedSearch,
  ]);

  const unreadNotificationsCount = useMemo(
    () => (data?.notifications ?? []).filter((n) => !n.acknowledged_at).length,
    [data]
  );

  const failedNotificationsCount = useMemo(
    () =>
      (data?.notifications ?? []).filter((n) => n.status === "failed").length,
    [data]
  );

  const filteredNotifications = useMemo(() => {
    const allowedListIdsForClient =
      selectedClientId === "all"
        ? null
        : new Set(
            listOptions
              .filter((l) => l.parentId === selectedClientId)
              .map((l) => l.id)
          );

    return (data?.notifications ?? []).filter((n) => {
      if (
        allowedListIdsForClient &&
        (!n.list_id || !allowedListIdsForClient.has(n.list_id))
      ) {
        return false;
      }
      if (effectiveListId !== "all" && n.list_id !== effectiveListId) {
        return false;
      }
      if (notifRoleFilter !== "all" && n.recipient_role !== notifRoleFilter) {
        return false;
      }
      if (notifStatusFilter === "unread" && n.acknowledged_at !== null) {
        return false;
      }
      if (
        (notifStatusFilter === "sent" || notifStatusFilter === "failed") &&
        n.status !== notifStatusFilter
      ) {
        return false;
      }
      if (notifEventFilter !== "all" && n.event_type !== notifEventFilter) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        n.recipient_email,
        n.subject,
        n.event_type,
        n.error_message,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [
    data,
    selectedClientId,
    listOptions,
    effectiveListId,
    notifRoleFilter,
    notifStatusFilter,
    notifEventFilter,
    normalizedSearch,
  ]);

  const hasAnyFilter =
    selectedClientId !== "all" ||
    effectiveListId !== "all" ||
    adminSearch.trim().length > 0 ||
    saleTypeFilter !== "all" ||
    saleStatusFilter !== "all" ||
    clickRoleFilter !== "all" ||
    notifRoleFilter !== "all" ||
    notifStatusFilter !== "all" ||
    notifEventFilter !== "all";

  const resetAllFilters = () => {
    setSelectedClientId("all");
    setSelectedListId("all");
    setAdminSearch("");
    setSaleTypeFilter("all");
    setSaleStatusFilter("all");
    setClickRoleFilter("all");
    setNotifRoleFilter("all");
    setNotifStatusFilter("all");
    setNotifEventFilter("all");
  };

  const handleAcknowledgeNotifications = async (opts: {
    notificationId?: string;
    acknowledgeAll?: boolean;
  }) => {
    if (!accessToken) return;
    setNotifBusyId(
      opts.acknowledgeAll ? "__all__" : opts.notificationId ?? null
    );
    setActionBanner(null);
    try {
      const res = await fetch("/api/admin/notifications/acknowledge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAdminHeaders(accessToken),
        },
        body: JSON.stringify(opts),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
      };
      if (res.status === 403 && json.code === "PASSCODE_REQUIRED") {
        writeStoredPasscode("");
        setHasPasscodeUnlocked(false);
        setAuthState("passcode_required");
        return;
      }
      if (!res.ok || !json.ok) {
        setActionBanner({
          type: "error",
          text: json.error || "Impossible d'acquitter la notification.",
        });
        return;
      }
      await loadOverview(false);
    } catch {
      setActionBanner({
        type: "error",
        text: "Erreur réseau lors de l'acquittement.",
      });
    } finally {
      setNotifBusyId(null);
    }
  };

  const handleRetryNotification = async (notificationId: string) => {
    if (!accessToken) return;
    setNotifBusyId(notificationId);
    setActionBanner(null);
    try {
      const res = await fetch("/api/admin/notifications/retry", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAdminHeaders(accessToken),
        },
        body: JSON.stringify({ notificationId }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        status?: string;
        errorMessage?: string | null;
        error?: string;
      };
      setActionBanner({
        type: res.ok && json.ok ? "success" : "error",
        text:
          res.ok && json.ok
            ? "Notification réexpédiée avec succès ✓"
            : json.errorMessage ||
              json.error ||
              "Échec de la relance e-mail (vérifiez n8n / Gmail).",
      });
      await loadOverview(false);
    } catch {
      setActionBanner({
        type: "error",
        text: "Erreur réseau lors de la relance notification.",
      });
    } finally {
      setNotifBusyId(null);
    }
  };

  const handleUnlockWithPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) {
      setPasscodeError("Saisissez le code d'accès Back-Office.");
      return;
    }
    setPasscodeSubmitting(true);
    await loadOverview(false, passcodeInput.trim());
    setPasscodeSubmitting(false);
  };

  const handleLockAdmin = () => {
    writeStoredPasscode("");
    setHasPasscodeUnlocked(false);
    setPasscodeInput("");
    setPasscodeError(null);
    setData(null);
    setAuthState("passcode_required");
  };

  const handleExportCsv = async (
    type: "sales" | "clicks" | "participations"
  ) => {
    if (!accessToken) return;
    setExportingType(type);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/admin/export-csv?type=${type}`, {
        headers: buildAdminHeaders(accessToken),
      });
      if (res.status === 403) {
        const json = (await res.json().catch(() => ({}))) as { code?: string };
        if (json.code === "PASSCODE_REQUIRED") {
          writeStoredPasscode("");
          setHasPasscodeUnlocked(false);
          setAuthState("passcode_required");
          return;
        }
      }
      if (!res.ok) {
        setActionBanner({
          type: "error",
          text: "Impossible d'exporter le fichier CSV.",
        });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        type === "clicks"
          ? "jolylist-affiliation-clicks.csv"
          : type === "participations"
            ? "jolylist-participations.csv"
            : "jolylist-digital-sales.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setActionBanner({
        type: "error",
        text: "Erreur réseau pendant l'export CSV.",
      });
    } finally {
      setExportingType(null);
    }
  };

  if (authState === "loading") {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-8 w-64 animate-pulse rounded-xl bg-stone-200" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-2xl bg-white shadow-sm"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-white shadow-sm" />
      </div>
    );
  }

  // Rendu neutre sans divulguer l'existence du back-office ni ADMIN_EMAILS aux visiteurs / parents
  if (authState === "unauthenticated" || authState === "forbidden") {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-24 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-cream-dark text-ink shadow-xs">
          <FileQuestion className="h-6 w-6" />
        </div>
        <h1 className="font-serif text-2xl font-bold tracking-tight text-ink">
          Page introuvable
        </h1>
        <p className="mt-2 text-sm text-muted">
          Cette page n&apos;existe pas ou n&apos;est pas accessible avec ce
          compte.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm bg-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
          >
            Retour à l&apos;accueil
            <ArrowUpRight className="h-4 w-4" />
          </Link>
          {authState === "unauthenticated" && (
            <Link
              href="/login"
              className="inline-flex items-center rounded-sm border border-outline-variant bg-white px-4 py-2.5 text-xs font-semibold text-muted hover:border-forest hover:text-ink"
            >
              Connexion
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (authState === "passcode_required") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-900 text-white shadow-sm">
          <KeyRound className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">
          Déverrouillage Back-Office
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Votre session est vérifiée. Saisissez le code d&apos;accès opérateur (
          <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">
            ADMIN_PASSCODE
          </code>
          ) pour continuer.
        </p>
        <form
          onSubmit={(e) => void handleUnlockWithPasscode(e)}
          className="mt-6 w-full space-y-3 rounded-2xl border border-stone-200 bg-white p-5 text-left shadow-xs"
        >
          <label
            htmlFor="admin-passcode-input"
            className="block text-xs font-semibold text-stone-700"
          >
            Code d&apos;accès Back-Office
          </label>
          <input
            id="admin-passcode-input"
            type="password"
            autoFocus
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
          />
          {passcodeError && (
            <p className="text-xs font-semibold text-rose-700">
              {passcodeError}
            </p>
          )}
          <button
            type="submit"
            disabled={passcodeSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {passcodeSubmitting ? "Vérification..." : "Déverrouiller"}
          </button>
        </form>
      </div>
    );
  }

  if (authState === "error" || !data) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-20 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-stone-900">
          Impossible de charger le back-office
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          {errorMessage || "Erreur inattendue."}
        </p>
        <button
          type="button"
          onClick={() => void loadOverview(true)}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
        >
          <RefreshCw className="h-4 w-4" />
          Réessayer
        </button>
      </div>
    );
  }

  const { revenueSummary, affiliationSummary } = data;
  const tierBreakdown = revenueSummary.tierBreakdown ?? {
    radar_pack: { count: 0, revenueCents: 0 },
    event_pack: { count: 0, revenueCents: 0 },
    full_pack: { count: 0, revenueCents: 0 },
    legacy: { count: 0, revenueCents: 0 },
  };
  const guestClicksTotal =
    affiliationSummary.guestClicks ?? affiliationSummary.totalClicks;
  const parentClicksTotal = affiliationSummary.parentClicks ?? 0;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 shadow-xs">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            Back-Office V2 • {data.adminEmail}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
            Revenus Pass Premium, Affiliation &amp; Participations
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Suivez les ventes Stripe par tier (Radar IA, Pack Fête, Pack Complet),
            les clics affiliés et le volume de participations directes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPasscodeUnlocked && (
            <button
              type="button"
              onClick={handleLockAdmin}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              <Lock className="h-3.5 w-3.5" />
              Verrouiller
            </button>
          )}
          <Link
            href="/admin/seo"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Cockpit SEO &amp; Agents
          </Link>
          <a
            href={data.stripeDashboardBaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
          >
            Dashboard Stripe
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
            />
            Actualiser
          </button>
        </div>
      </div>

      {/* Action feedback banner */}
      {actionBanner && (
        <div
          className={cn(
            "mt-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm",
            actionBanner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          )}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-xs font-semibold underline opacity-80 hover:opacity-100"
          >
            Fermer
          </button>
        </div>
      )}

      {failedNotificationsCount > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
            <span>
              <strong>{failedNotificationsCount}</strong> notification
              {failedNotificationsCount > 1 ? "s" : ""} e-mail en échec
              d&apos;envoi. Vérifiez l&apos;historique pour relancer.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab("notifications");
              setNotifStatusFilter("failed");
            }}
            className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
          >
            Voir les échecs
          </button>
        </div>
      )}

      {/* 5 KPI Cards V2 */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            CA Pass Premium Stripe
          </p>
          <p className="mt-1.5 text-2xl font-bold text-stone-900">
            {formatCurrencyCents(revenueSummary.passRevenueCents, "eur")}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {revenueSummary.passSalesCount} Pass • Conv.{" "}
            {revenueSummary.conversionRatePct.toFixed(1)} % (
            {revenueSummary.premiumListsCount}/{revenueSummary.totalListsCount})
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Net Stripe encaissé
          </p>
          <p className="mt-1.5 text-2xl font-bold text-indigo-700">
            {formatCurrencyCents(revenueSummary.netSettledCents, "eur")}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Brut {formatCurrencyCents(revenueSummary.grossRevenueCents, "eur")}{" "}
            • Frais{" "}
            {formatCurrencyCents(revenueSummary.stripeFeesCents, "eur")}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Clics affiliés (30j)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-stone-900">
            {affiliationSummary.clicks30d}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {guestClicksTotal} invités • {parentClicksTotal} parents (total{" "}
            {affiliationSummary.totalClicks})
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Participations directes
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700">
            {formatCurrencyCents(
              affiliationSummary.directPledgedVolumeCents ?? 0,
              "eur"
            )}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {affiliationSummary.partialPledgesCount ?? 0} partielles •{" "}
            {affiliationSummary.fullReservationsCount ??
              affiliationSummary.activeReservationsCount}{" "}
            réservations
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Cadeaux engagés
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-700">
            {affiliationSummary.reservationRatePct.toFixed(1)} %
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {affiliationSummary.takenGiftsCount}/
            {affiliationSummary.totalGiftsCount} cadeaux réservés ou financés
          </p>
        </div>
      </div>

      {/* Barre globale de filtres par Client / Liste / Recherche */}
      <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600">
            <Filter className="h-3.5 w-3.5" />
            Filtrer :
          </span>

          <select
            aria-label="Filtrer par client"
            value={selectedClientId}
            onChange={(e) => {
              const nextClient = e.target.value;
              setSelectedClientId(nextClient);
              if (nextClient !== "all") {
                const listMatch = listOptions.find(
                  (l) => l.id === selectedListId
                );
                if (listMatch && listMatch.parentId !== nextClient) {
                  setSelectedListId("all");
                }
              }
            }}
            className="rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-900 focus:outline-none"
          >
            <option value="all">
              Tous les clients ({clientOptions.length})
            </option>
            {clientOptions.map((client) => (
              <option key={client.id} value={client.id}>
                {client.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par liste"
            value={effectiveListId}
            onChange={(e) => setSelectedListId(e.target.value)}
            className="rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-900 focus:outline-none"
          >
            <option value="all">
              Toutes les listes ({visibleListOptions.length})
            </option>
            {visibleListOptions.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title} (/{l.slug}){l.isPremium ? " ★" : ""}
              </option>
            ))}
          </select>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-200"
            >
              <X className="h-3 w-3" />
              Réinitialiser
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={adminSearch}
            onChange={(e) => setAdminSearch(e.target.value)}
            placeholder="Rechercher liste, marchand, client, pi_..."
            className="w-full rounded-full border border-stone-300 bg-white py-1.5 pr-3 pl-8 text-xs text-stone-900 focus:border-stone-900 focus:outline-none lg:w-72"
          />
        </div>
      </div>

      {/* Primary Tabs */}
      <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-stone-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("sales")}
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
            activeTab === "sales"
              ? "bg-stone-900 text-white shadow-xs"
              : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
          )}
        >
          <BarChart3 className="h-4 w-4" />
          Revenus &amp; Pass Premium
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-bold",
              activeTab === "sales"
                ? "bg-white/20 text-white"
                : "bg-stone-100 text-stone-700"
            )}
          >
            {filteredSales.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("affiliation")}
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
            activeTab === "affiliation"
              ? "bg-stone-900 text-white shadow-xs"
              : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
          )}
        >
          <MousePointerClick className="h-4 w-4" />
          Analytics Affiliation &amp; Participations
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-bold",
              activeTab === "affiliation"
                ? "bg-white/20 text-white"
                : "bg-stone-100 text-stone-700"
            )}
          >
            {filteredClicks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("notifications")}
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
            activeTab === "notifications"
              ? "bg-stone-900 text-white shadow-xs"
              : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
          )}
        >
          <Mail className="h-4 w-4" />
          Notifications e-mail
          {failedNotificationsCount > 0 ? (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">
              {failedNotificationsCount} échec
              {failedNotificationsCount > 1 ? "s" : ""}
            </span>
          ) : unreadNotificationsCount > 0 ? (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs font-bold",
                activeTab === "notifications"
                  ? "bg-white/20 text-white"
                  : "bg-amber-100 text-amber-900"
              )}
            >
              {unreadNotificationsCount}
            </span>
          ) : null}
        </button>
      </div>

      {/* TAB 1: REVENUS & PASS PREMIUM PAR TIER */}
      {activeTab === "sales" && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Radar Prix IA (4,90 €)
              </p>
              <p className="mt-1 text-xl font-bold text-stone-900">
                {tierBreakdown.radar_pack.count} Pass
              </p>
              <p className="text-xs font-medium text-emerald-700">
                {formatCurrencyCents(tierBreakdown.radar_pack.revenueCents, "eur")}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Pack Fête (7,90 €)
              </p>
              <p className="mt-1 text-xl font-bold text-stone-900">
                {tierBreakdown.event_pack.count} Pass
              </p>
              <p className="text-xs font-medium text-emerald-700">
                {formatCurrencyCents(tierBreakdown.event_pack.revenueCents, "eur")}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Pack Complet (9,90 €)
              </p>
              <p className="mt-1 text-xl font-bold text-stone-900">
                {tierBreakdown.full_pack.count} Pass
              </p>
              <p className="text-xs font-medium text-emerald-700">
                {formatCurrencyCents(tierBreakdown.full_pack.revenueCents, "eur")}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Historique V1 / Pourboires
              </p>
              <p className="mt-1 text-xl font-bold text-stone-900">
                {tierBreakdown.legacy.count + revenueSummary.tipSalesCount}
              </p>
              <p className="text-xs text-stone-500">
                {formatCurrencyCents(
                  tierBreakdown.legacy.revenueCents +
                    revenueSummary.tipRevenueCents,
                  "eur"
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrer par tier de Pass"
                value={saleTypeFilter}
                onChange={(e) =>
                  setSaleTypeFilter(e.target.value as SaleTypeFilter)
                }
                className="rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-900 focus:outline-none"
              >
                <option value="all">Tous les produits</option>
                <option value="radar_pack">Radar Prix IA (4,90 €)</option>
                <option value="event_pack">Pack Fête (7,90 €)</option>
                <option value="full_pack">Pack Complet (9,90 €)</option>
                <option value="legacy">Ancien Pass (6,90 €)</option>
                <option value="guest_tip">Pourboires invités</option>
              </select>

              <select
                aria-label="Filtrer par statut de paiement"
                value={saleStatusFilter}
                onChange={(e) =>
                  setSaleStatusFilter(e.target.value as SaleStatusFilter)
                }
                className="rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-900 focus:outline-none"
              >
                <option value="all">Tous les statuts</option>
                <option value="paid">Payé</option>
                <option value="refunded">Remboursé</option>
                <option value="disputed">Litige</option>
              </select>

              {(revenueSummary.refundedCount > 0 ||
                revenueSummary.disputedCount > 0) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                  {revenueSummary.refundedCount} remboursement(s) •{" "}
                  {revenueSummary.disputedCount} litige(s)
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={exportingType === "sales"}
              onClick={() => void handleExportCsv("sales")}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-1.5 text-xs font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingType === "sales"
                ? "Export en cours..."
                : "Exporter CSV (ventes)"}
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left text-xs">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Pass / Produit</th>
                    <th className="px-4 py-3 font-semibold">
                      Liste / Client / Cadeau
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Brut
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Frais Stripe
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Net
                    </th>
                    <th className="px-4 py-3 font-semibold">Statut</th>
                    <th className="px-4 py-3 font-semibold">Stripe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-stone-800">
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-8 text-center text-stone-500"
                      >
                        Aucune vente numérique enregistrée pour ces critères.
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((sale) => {
                      const statusMeta = SALE_STATUS_BADGES[sale.status];
                      const tier =
                        sale.resolved_tier ??
                        (sale.sale_type === "guest_tip"
                          ? "guest_tip"
                          : "legacy");
                      const computedNet =
                        sale.net_cents ??
                        (sale.stripe_fee_cents !== null
                          ? sale.amount_cents - sale.stripe_fee_cents
                          : null);
                      return (
                        <tr key={sale.id} className="hover:bg-stone-50/70">
                          <td className="whitespace-nowrap px-4 py-3 text-stone-500">
                            {formatDateTimeFr(sale.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            {tier !== "guest_tip" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                                <Crown className="h-3 w-3" />
                                {PASS_TIER_LABELS[tier]}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                                <HeartHandshake className="h-3 w-3" />
                                Pourboire invité
                              </span>
                            )}
                            {sale.waived_withdrawal_right && (
                              <p className="mt-1 text-[10px] text-stone-400">
                                Renoncement rétractation ✓
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {sale.list_slug ? (
                              <Link
                                href={`/liste/${sale.list_slug}`}
                                className="font-semibold text-stone-900 hover:text-indigo-700 hover:underline"
                              >
                                {sale.list_title || sale.list_slug}
                              </Link>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                            {(sale.parent_name || sale.parent_email) && (
                              <p className="text-[11px] text-stone-500">
                                {[sale.parent_name, sale.parent_email]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </p>
                            )}
                            {sale.gift_title && (
                              <p className="text-[11px] text-stone-500">
                                Cadeau : {sale.gift_title}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-stone-900">
                            {formatCurrencyCents(
                              sale.amount_cents,
                              sale.currency
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right text-stone-500">
                            {sale.stripe_fee_cents !== null
                              ? formatCurrencyCents(
                                  sale.stripe_fee_cents,
                                  sale.currency
                                )
                              : "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-emerald-700">
                            {computedNet !== null
                              ? formatCurrencyCents(computedNet, sale.currency)
                              : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                                statusMeta.className
                              )}
                            >
                              {statusMeta.label}
                            </span>
                            {sale.refunded_at && (
                              <p className="mt-0.5 text-[10px] text-stone-400">
                                {formatDateTimeFr(sale.refunded_at)}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {sale.stripe_payment_intent_id ? (
                              <a
                                href={`${data.stripeDashboardBaseUrl}/payments/${sale.stripe_payment_intent_id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-700 hover:underline"
                              >
                                {sale.stripe_payment_intent_id.slice(0, 16)}…
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="font-mono text-[10px] text-stone-400">
                                {sale.stripe_session_id.slice(0, 16)}…
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ANALYTICS AFFILIATION & PARTICIPATIONS */}
      {activeTab === "affiliation" && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Réservations entières
              </p>
              <p className="mt-1 text-xl font-bold text-stone-900">
                {affiliationSummary.fullReservationsCount ??
                  affiliationSummary.activeReservationsCount}
              </p>
              <p className="text-xs text-stone-500">
                Cadeaux bloqués anti-doublon
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Participations partielles
              </p>
              <p className="mt-1 text-xl font-bold text-stone-900">
                {affiliationSummary.partialPledgesCount ?? 0}
              </p>
              <p className="text-xs text-stone-500">
                {affiliationSummary.confirmedParticipationsCount ?? 0} confirmées
                reçues
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Volume direct promis (0 % frais)
              </p>
              <p className="mt-1 text-xl font-bold text-emerald-700">
                {formatCurrencyCents(
                  affiliationSummary.directPledgedVolumeCents ?? 0,
                  "eur"
                )}
              </p>
              <p className="text-xs text-stone-500">
                Dont{" "}
                {formatCurrencyCents(
                  affiliationSummary.directConfirmedVolumeCents ?? 0,
                  "eur"
                )}{" "}
                confirmés
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-stone-500">
                Clics sortants (/api/out)
              </p>
              <p className="mt-1 text-xl font-bold text-stone-900">
                {affiliationSummary.totalClicks}
              </p>
              <p className="text-xs text-stone-500">
                {guestClicksTotal} invités • {parentClicksTotal} parents
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrer par rôle de clic"
                value={clickRoleFilter}
                onChange={(e) =>
                  setClickRoleFilter(e.target.value as ClickRoleFilter)
                }
                className="rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-900 focus:outline-none"
              >
                <option value="all">Tous les clics ({data.clicks.length})</option>
                <option value="guest">Invités uniquement</option>
                <option value="parent">Parents uniquement</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingType === "participations"}
                onClick={() => void handleExportCsv("participations")}
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-1.5 text-xs font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingType === "participations"
                  ? "Export..."
                  : "Exporter CSV (participations)"}
              </button>
              <button
                type="button"
                disabled={exportingType === "clicks"}
                onClick={() => void handleExportCsv("clicks")}
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-1.5 text-xs font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingType === "clicks"
                  ? "Export..."
                  : "Exporter CSV (clics)"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Merchant breakdown */}
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
              <div className="flex items-center gap-2 border-b border-stone-200 px-5 py-3.5">
                <Store className="h-4 w-4 text-stone-700" />
                <h2 className="text-sm font-bold text-stone-900">
                  Clics par marchand
                </h2>
              </div>
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Marchand</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Invités
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Parents
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">30j</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data.merchantBreakdown.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-6 text-center text-stone-500"
                      >
                        Aucun clic marchand enregistré.
                      </td>
                    </tr>
                  ) : (
                    data.merchantBreakdown.map((row) => (
                      <tr key={row.merchant} className="hover:bg-stone-50/70">
                        <td className="px-4 py-2.5 font-semibold text-stone-900">
                          {row.merchant}
                        </td>
                        <td className="px-4 py-2.5 text-right text-stone-600">
                          {row.guestClicks ?? row.total}
                        </td>
                        <td className="px-4 py-2.5 text-right text-stone-600">
                          {row.parentClicks ?? 0}
                        </td>
                        <td className="px-4 py-2.5 text-right text-stone-600">
                          {row.clicks30d}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-stone-900">
                          {row.total}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Network breakdown */}
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
              <div className="flex items-center gap-2 border-b border-stone-200 px-5 py-3.5">
                <MousePointerClick className="h-4 w-4 text-stone-700" />
                <h2 className="text-sm font-bold text-stone-900">
                  Clics par réseau d&apos;affiliation
                </h2>
              </div>
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Réseau</th>
                    <th className="px-4 py-2.5 text-right font-semibold">7j</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      30j
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data.networkBreakdown.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-6 text-center text-stone-500"
                      >
                        Aucun réseau enregistré.
                      </td>
                    </tr>
                  ) : (
                    data.networkBreakdown.map((row) => (
                      <tr key={row.network} className="hover:bg-stone-50/70">
                        <td className="px-4 py-2.5 font-mono text-xs font-semibold text-stone-900">
                          {row.network}
                        </td>
                        <td className="px-4 py-2.5 text-right text-stone-600">
                          {row.clicks7d}
                        </td>
                        <td className="px-4 py-2.5 text-right text-stone-600">
                          {row.clicks30d}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-stone-900">
                          {row.total}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent outbound clicks table */}
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="border-b border-stone-200 px-5 py-3.5">
              <h2 className="text-sm font-bold text-stone-900">
                Derniers clics sortants ({filteredClicks.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Rôle</th>
                    <th className="px-4 py-3 font-semibold">Marchand</th>
                    <th className="px-4 py-3 font-semibold">Réseau</th>
                    <th className="px-4 py-3 font-semibold">Liste / Cadeau</th>
                    <th className="px-4 py-3 font-semibold">Destination</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-stone-800">
                  {filteredClicks.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-stone-500"
                      >
                        Aucun clic sortant ne correspond aux filtres.
                      </td>
                    </tr>
                  ) : (
                    filteredClicks.map((click) => (
                      <tr key={click.id} className="hover:bg-stone-50/70">
                        <td className="whitespace-nowrap px-4 py-3 text-stone-500">
                          {formatDateTimeFr(click.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                              click.actor_role === "parent"
                                ? "bg-indigo-100 text-indigo-900"
                                : "bg-emerald-100 text-emerald-900"
                            )}
                          >
                            {click.actor_role === "parent" ? "Parent" : "Invité"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-stone-900">
                          {click.merchant}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-stone-700">
                            {click.affiliate_network}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {click.list_slug ? (
                            <Link
                              href={`/liste/${click.list_slug}`}
                              className="font-semibold text-stone-900 hover:text-indigo-700 hover:underline"
                            >
                              {click.list_title || click.list_slug}
                            </Link>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                          {click.gift_title && (
                            <p className="text-[11px] text-stone-500">
                              {click.gift_title}
                            </p>
                          )}
                        </td>
                        <td className="max-w-sm px-4 py-3">
                          <a
                            href={click.target_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full items-center gap-1 truncate text-indigo-700 hover:underline"
                          >
                            <span className="truncate">{click.target_url}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: NOTIFICATION EVENTS HISTORY */}
      {activeTab === "notifications" && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Historique des notifications e-mail (
                {filteredNotifications.length}
                {(notifRoleFilter !== "all" ||
                  notifStatusFilter !== "all" ||
                  notifEventFilter !== "all" ||
                  selectedListId !== "all" ||
                  selectedClientId !== "all") &&
                (data.notifications?.length ?? 0) !==
                  filteredNotifications.length
                  ? ` / ${data.notifications?.length ?? 0}`
                  : ""}
                )
              </h2>
              <p className="text-xs text-stone-500">
                100 derniers e-mails transactionnels envoyés aux parents
                (réservation proche, Pass activé, baisse de prix) et archives
                V1.
              </p>
            </div>

            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                disabled={notifBusyId === "__all__"}
                onClick={() =>
                  void handleAcknowledgeNotifications({ acknowledgeAll: true })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                {notifBusyId === "__all__"
                  ? "Validation..."
                  : `Tout marquer comme lu (${unreadNotificationsCount})`}
              </button>
            )}
          </div>

          {/* Filtres notifications */}
          <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 bg-stone-50/60 px-5 py-3 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-stone-600">
              <Filter className="h-3.5 w-3.5" />
              Filtres :
            </span>
            <select
              aria-label="Filtrer par destinataire"
              value={notifRoleFilter}
              onChange={(e) =>
                setNotifRoleFilter(
                  e.target.value as "all" | "admin" | "parent"
                )
              }
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 outline-none focus:border-stone-400"
            >
              <option value="all">Tous destinataires</option>
              <option value="parent">Parent</option>
              <option value="admin">Admin</option>
            </select>

            <select
              aria-label="Filtrer par statut d'envoi"
              value={notifStatusFilter}
              onChange={(e) =>
                setNotifStatusFilter(
                  e.target.value as "all" | "unread" | "sent" | "failed"
                )
              }
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 outline-none focus:border-stone-400"
            >
              <option value="all">Tous statuts</option>
              <option value="unread">
                Non lues ({unreadNotificationsCount})
              </option>
              <option value="failed">
                En échec ({failedNotificationsCount})
              </option>
              <option value="sent">Envoyées</option>
            </select>

            <select
              aria-label="Filtrer par type d'événement"
              value={notifEventFilter}
              onChange={(e) =>
                setNotifEventFilter(e.target.value as NotifEventFilter)
              }
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 outline-none focus:border-stone-400"
            >
              <option value="all">Tous événements</option>
              <option value="parent_participation_received">
                Participation directe reçue (parent)
              </option>
              <option value="parent_rsvp_received">
                Réponse RSVP reçue (parent)
              </option>
              <option value="guest_participation_recap">
                Récap participation (invité)
              </option>
              <option value="guest_thank_you">
                Remerciement IA envoyé (invité)
              </option>
              <option value="parent_gift_reserved">
                Cadeau réservé (V2 parent)
              </option>
              <option value="parent_pass_activated">
                Pass Premium activé (V2 parent)
              </option>
              <option value="parent_price_drop_alert">
                Alerte baisse de prix (V2 parent)
              </option>
              <option value="parent_proposal_ready">
                Offre prête à valider (archive V1)
              </option>
              <option value="admin_order_ready">
                Alerte à commander (archive V1)
              </option>
              <option value="parent_order_placed">
                Commande confirmée (archive V1)
              </option>
            </select>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 hover:text-stone-900"
              >
                <X className="h-3 w-3" />
                Réinitialiser
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-left text-xs">
              <thead className="bg-stone-50 text-stone-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Destinataire</th>
                  <th className="px-4 py-3 font-semibold">Objet</th>
                  <th className="px-4 py-3 font-semibold">Fournisseur</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-stone-800">
                {filteredNotifications.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-stone-500"
                    >
                      Aucune notification e-mail ne correspond aux filtres
                      sélectionnés.
                    </td>
                  </tr>
                ) : (
                  filteredNotifications.map((notif) => (
                    <tr
                      key={notif.id}
                      className={cn(
                        "hover:bg-stone-50/70",
                        !notif.acknowledged_at && "bg-amber-50/35"
                      )}
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-stone-500">
                        {formatDateTimeFr(notif.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "mr-1.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                            notif.recipient_role === "admin"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-emerald-100 text-emerald-900"
                          )}
                        >
                          {notif.recipient_role === "admin"
                            ? "Admin"
                            : "Parent"}
                        </span>
                        <span className="font-medium text-stone-800">
                          {notif.recipient_email}
                        </span>
                      </td>
                      <td className="max-w-sm px-4 py-3">
                        <p className="truncate font-medium text-stone-900">
                          {notif.subject}
                        </p>
                        <p className="text-[10px] text-stone-400">
                          {notif.event_type}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                        {notif.provider === "n8n_gmail"
                          ? "n8n • Gmail"
                          : notif.provider === "resend"
                            ? "Resend"
                            : "Aucun"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
                              notif.status === "sent"
                                ? "bg-emerald-100 text-emerald-800"
                                : notif.status === "failed"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-stone-100 text-stone-600"
                            )}
                          >
                            {notif.status === "sent"
                              ? "Envoyé ✓"
                              : notif.status === "failed"
                                ? "Échec"
                                : "Ignoré"}
                          </span>
                          {!notif.acknowledged_at && (
                            <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              Non lu
                            </span>
                          )}
                        </div>
                        {notif.error_message && (
                          <p className="mt-0.5 max-w-xs truncate text-[10px] text-rose-700">
                            {notif.error_message}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {(notif.status === "failed" ||
                            notif.status === "skipped") && (
                            <button
                              type="button"
                              disabled={notifBusyId === notif.id}
                              onClick={() =>
                                void handleRetryNotification(notif.id)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                            >
                              <RefreshCw
                                className={cn(
                                  "h-3 w-3",
                                  notifBusyId === notif.id && "animate-spin"
                                )}
                              />
                              Réessayer
                            </button>
                          )}
                          {!notif.acknowledged_at ? (
                            <button
                              type="button"
                              disabled={
                                notifBusyId === notif.id ||
                                notifBusyId === "__all__"
                              }
                              onClick={() =>
                                void handleAcknowledgeNotifications({
                                  notificationId: notif.id,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
                            >
                              <Check className="h-3 w-3 text-emerald-600" />
                              Marquer lu
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Lu
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
