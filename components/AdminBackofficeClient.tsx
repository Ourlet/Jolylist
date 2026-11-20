"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileQuestion,
  Filter,
  KeyRound,
  Lock,
  Mail,
  PackageCheck,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Truck,
  X,
} from "lucide-react";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import {
  isDigitalGiftCardOrder,
  type PurchaseProposal,
} from "@/lib/concierge";
import { getSupabaseClient } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface ShippingAddressJson {
  fullName?: string;
  street?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  phone?: string;
}

interface AdminQueueRow {
  order_id: string;
  gift_id: string;
  list_id: string;
  parent_id: string;
  workflow_status: "proposal_ready" | "parent_approved" | "ordered" | "cancelled";
  gift_title: string;
  gift_image_url: string | null;
  gift_merchant: string;
  gift_external_url: string | null;
  gift_price_cents: number;
  gift_funded_cents: number;
  gift_shipping_included_cents: number;
  gift_status: string;
  list_slug: string;
  list_title: string;
  event_date: string | null;
  shipping_address_json: ShippingAddressJson | null;
  parent_email: string | null;
  parent_name: string | null;
  parent_phone: string | null;
  parent_street: string | null;
  parent_postal_code: string | null;
  parent_city: string | null;
  parent_country: string | null;
  proposal_json: PurchaseProposal | null;
  approved_merchant: string | null;
  approved_price_cents: number | null;
  approved_url: string | null;
  approved_at: string | null;
  order_merchant: string | null;
  order_actual_cost_cents: number | null;
  order_reference: string | null;
  order_tracking_url: string | null;
  ordered_at: string | null;
  ordered_by_email: string | null;
  savings_transferred_cents: number;
  notes: string | null;
  updated_at: string;
}

interface FundedListMeta {
  id: string;
  slug: string;
  title: string;
  parent_id: string;
  shipping_address_json: Record<string, unknown> | null;
}

interface FundedWithoutOrderRow {
  id: string;
  list_id: string;
  title: string;
  merchant: string;
  price_cents: number;
  funded_cents: number;
  shipping_included_cents: number;
  external_url: string | null;
  image_url: string | null;
  status: string;
  updated_at: string;
  lists: FundedListMeta | FundedListMeta[] | null;
}

interface GlobalSummaryRow {
  lists_with_activity_count: number;
  total_paid_contributions: number;
  total_refunded_contributions: number;
  total_active_disputes: number;
  total_gross_paid_cents: number;
  total_gift_funds_in_cents: number;
  total_gift_funds_balance_cents: number;
  total_platform_revenue_net_cents: number;
  total_stripe_fees_net_cents: number;
  total_disputes_net_cents: number;
  total_expected_stripe_net_balance_cents: number;
  total_reconciliation_diff_cents: number;
  settlement_currencies: string;
  total_settlement_gross_cents: number;
  total_stripe_fee_eur_equiv_cents: number;
  total_eur_reconciliation_diff_cents: number;
  total_settlement_reconciliation_diff_cents: number;
}

interface ReconciliationRow {
  parent_id: string;
  parent_email: string | null;
  parent_name: string | null;
  list_id: string;
  list_slug: string;
  list_title: string;
  list_status: string;
  paid_contributions_count: number;
  refunded_contributions_count: number;
  active_disputes_count: number;
  gift_funds_in_cents: number;
  gift_purchases_cents: number;
  gift_funds_balance_cents: number;
  platform_revenue_net_cents: number;
  stripe_fees_net_cents: number;
  expected_stripe_net_balance_cents: number;
  gross_paid_cents: number;
  stripe_net_settled_cents: number;
  reconciliation_diff_cents: number;
  charge_currency: string;
  settlement_currency: string;
  settlement_gross_cents: number;
  eur_reconciliation_diff_cents: number;
  settlement_reconciliation_diff_cents: number;
  stripe_fee_eur_equiv_cents: number;
}

interface LedgerRow {
  id: string;
  created_at: string;
  entry_type: string;
  account_bucket: "gift_funds" | "platform_revenue" | "payment_fees" | "disputes";
  amount_cents: number;
  amount_euros: string | number;
  currency: string;
  parent_id: string | null;
  parent_email: string | null;
  parent_name: string | null;
  list_id: string | null;
  list_slug: string | null;
  list_title: string | null;
  gift_title: string | null;
  guest_name: string | null;
  payment_status: string | null;
  stripe_payment_intent_id: string | null;
  stripe_charge_id: string | null;
  stripe_balance_transaction_id: string | null;
  description: string;
}

interface NotificationEventRow {
  id: string;
  created_at: string;
  event_type: string;
  recipient_role: "parent" | "admin";
  recipient_email: string;
  subject: string;
  list_id: string | null;
  gift_id: string | null;
  provider: "resend" | "n8n_gmail" | "none";
  status: "sent" | "failed" | "skipped";
  error_message: string | null;
  acknowledged_at: string | null;
}

interface AdminOverviewResponse {
  ok: true;
  adminEmail: string;
  stripeDashboardBaseUrl: string;
  queue: AdminQueueRow[];
  fundedWithoutOrder: FundedWithoutOrderRow[];
  summary: GlobalSummaryRow | null;
  reconciliation: ReconciliationRow[];
  ledger: LedgerRow[];
  notifications: NotificationEventRow[];
}

interface MarkOrderFormState {
  merchant: string;
  costEuros: string;
  reference: string;
  trackingUrl: string;
  notes: string;
  submitting: boolean;
  error: string | null;
}

type QueueFilter =
  | "parent_approved"
  | "proposal_ready"
  | "ordered"
  | "funded_uncompared"
  | "all";
type BucketFilter =
  | "all"
  | "gift_funds"
  | "platform_revenue"
  | "payment_fees"
  | "disputes";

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
    if (passcode) {
      window.sessionStorage.setItem(ADMIN_PASSCODE_STORAGE_KEY, passcode);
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

function formatDateFr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function buildResolvedAddress(row: AdminQueueRow): {
  fullName: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  phone: string;
  hasAddress: boolean;
  clipboardText: string;
} {
  const addr = row.shipping_address_json ?? {};
  const fullName = (addr.fullName || row.parent_name || "").trim();
  const street = (addr.street || row.parent_street || "").trim();
  const postalCode = (addr.postalCode || row.parent_postal_code || "").trim();
  const city = (addr.city || row.parent_city || "").trim();
  const country = (addr.country || row.parent_country || "France").trim();
  const phone = (addr.phone || row.parent_phone || "").trim();
  const hasAddress = Boolean(street && (postalCode || city));

  const lines = [
    fullName,
    street,
    [postalCode, city].filter(Boolean).join(" "),
    country,
    phone ? `Tél : ${phone}` : "",
  ].filter(Boolean);

  return {
    fullName,
    street,
    postalCode,
    city,
    country,
    phone,
    hasAddress,
    clipboardText: lines.join("\n"),
  };
}

function unwrapListMeta(
  lists: FundedWithoutOrderRow["lists"]
): FundedListMeta | null {
  if (!lists) return null;
  if (Array.isArray(lists)) return lists[0] ?? null;
  return lists;
}

const BUCKET_LABELS: Record<
  LedgerRow["account_bucket"],
  { label: string; className: string }
> = {
  gift_funds: {
    label: "Fonds cadeaux",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  platform_revenue: {
    label: "Conciergerie",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  payment_fees: {
    label: "Frais Stripe",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  disputes: {
    label: "Litiges",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

const WORKFLOW_BADGES: Record<
  AdminQueueRow["workflow_status"],
  { label: string; className: string }
> = {
  parent_approved: {
    label: "Validé parent • À commander",
    className: "bg-amber-100 text-amber-900 border-amber-300",
  },
  proposal_ready: {
    label: "Attente validation parent",
    className: "bg-sky-50 text-sky-800 border-sky-200",
  },
  ordered: {
    label: "Commandé ✓",
    className: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
  cancelled: {
    label: "Annulé",
    className: "bg-stone-100 text-stone-600 border-stone-200",
  },
};

export function AdminBackofficeClient() {
  const [authState, setAuthState] = useState<
    | "loading"
    | "unauthenticated"
    | "forbidden"
    | "passcode_required"
    | "ready"
    | "error"
  >("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [data, setData] = useState<AdminOverviewResponse | null>(null);

  const [passcodeInput, setPasscodeInput] = useState("");
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [passcodeSubmitting, setPasscodeSubmitting] = useState(false);
  const [hasPasscodeUnlocked, setHasPasscodeUnlocked] = useState(false);

  const [activeTab, setActiveTab] = useState<
    "queue" | "accounting" | "notifications"
  >("queue");
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("parent_approved");
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>("all");
  const [selectedClientId, setSelectedClientId] = useState<string>("all");
  const [selectedListId, setSelectedListId] = useState<string>("all");
  const [adminSearch, setAdminSearch] = useState("");
  const [notifRoleFilter, setNotifRoleFilter] = useState<
    "all" | "admin" | "parent"
  >("all");
  const [notifStatusFilter, setNotifStatusFilter] = useState<
    "all" | "unread" | "sent" | "failed"
  >("all");
  const [notifEventFilter, setNotifEventFilter] = useState<
    | "all"
    | "parent_proposal_ready"
    | "admin_order_ready"
    | "parent_order_placed"
  >("all");
  const [notifBusyId, setNotifBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openMarkFormGiftId, setOpenMarkFormGiftId] = useState<string | null>(
    null
  );
  const [markForms, setMarkForms] = useState<Record<string, MarkOrderFormState>>(
    {}
  );
  const [exportingType, setExportingType] = useState<
    "ledger" | "reconciliation" | null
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

  // Options dynamiques de filtres Client & Liste
  const { clientOptions, listOptions } = useMemo(() => {
    const clientsMap = new Map<string, string>();
    const listsMap = new Map<
      string,
      { id: string; parentId: string; title: string; slug: string }
    >();

    for (const row of data?.queue ?? []) {
      if (row.parent_id) {
        const label =
          row.parent_name && row.parent_email
            ? `${row.parent_name} (${row.parent_email})`
            : row.parent_name || row.parent_email || row.parent_id.slice(0, 8);
        clientsMap.set(row.parent_id, label);
      }
      if (row.list_id) {
        listsMap.set(row.list_id, {
          id: row.list_id,
          parentId: row.parent_id,
          title: row.list_title,
          slug: row.list_slug,
        });
      }
    }

    for (const rec of data?.reconciliation ?? []) {
      if (rec.parent_id && !clientsMap.has(rec.parent_id)) {
        const label =
          rec.parent_name && rec.parent_email
            ? `${rec.parent_name} (${rec.parent_email})`
            : rec.parent_name || rec.parent_email || rec.parent_id.slice(0, 8);
        clientsMap.set(rec.parent_id, label);
      }
      if (rec.list_id && !listsMap.has(rec.list_id)) {
        listsMap.set(rec.list_id, {
          id: rec.list_id,
          parentId: rec.parent_id,
          title: rec.list_title,
          slug: rec.list_slug,
        });
      }
    }

    for (const gift of data?.fundedWithoutOrder ?? []) {
      const listMeta = unwrapListMeta(gift.lists);
      if (listMeta && !listsMap.has(listMeta.id)) {
        listsMap.set(listMeta.id, {
          id: listMeta.id,
          parentId: listMeta.parent_id,
          title: listMeta.title,
          slug: listMeta.slug,
        });
      }
    }

    const clients = Array.from(clientsMap.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr"));

    const lists = Array.from(listsMap.values()).sort((a, b) =>
      a.title.localeCompare(b.title, "fr")
    );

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

  const normalizedSearch = adminSearch.trim().toLowerCase();

  // Filtrage commun par client, liste et recherche textuelle
  const baseFilteredQueue = useMemo(() => {
    return (data?.queue ?? []).filter((row) => {
      if (selectedClientId !== "all" && row.parent_id !== selectedClientId) {
        return false;
      }
      if (effectiveListId !== "all" && row.list_id !== effectiveListId) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        row.gift_title,
        row.gift_merchant,
        row.approved_merchant,
        row.order_merchant,
        row.order_reference,
        row.list_title,
        row.list_slug,
        row.parent_name,
        row.parent_email,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [data, selectedClientId, effectiveListId, normalizedSearch]);

  const baseFilteredFundedWithoutOrder = useMemo(() => {
    return (data?.fundedWithoutOrder ?? []).filter((gift) => {
      const listMeta = unwrapListMeta(gift.lists);
      if (
        selectedClientId !== "all" &&
        listMeta?.parent_id !== selectedClientId
      ) {
        return false;
      }
      if (effectiveListId !== "all" && gift.list_id !== effectiveListId) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        gift.title,
        gift.merchant,
        listMeta?.title,
        listMeta?.slug,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [data, selectedClientId, effectiveListId, normalizedSearch]);

  const queueCounts = useMemo(() => {
    return {
      parent_approved: baseFilteredQueue.filter(
        (q) => q.workflow_status === "parent_approved"
      ).length,
      proposal_ready: baseFilteredQueue.filter(
        (q) => q.workflow_status === "proposal_ready"
      ).length,
      ordered: baseFilteredQueue.filter((q) => q.workflow_status === "ordered")
        .length,
      funded_uncompared: baseFilteredFundedWithoutOrder.length,
      all: baseFilteredQueue.length,
    };
  }, [baseFilteredQueue, baseFilteredFundedWithoutOrder]);

  const filteredQueue = useMemo(() => {
    if (queueFilter === "all") return baseFilteredQueue;
    if (queueFilter === "funded_uncompared") return [];
    return baseFilteredQueue.filter((row) => row.workflow_status === queueFilter);
  }, [baseFilteredQueue, queueFilter]);

  const filteredReconciliation = useMemo(() => {
    return (data?.reconciliation ?? []).filter((rec) => {
      if (selectedClientId !== "all" && rec.parent_id !== selectedClientId) {
        return false;
      }
      if (effectiveListId !== "all" && rec.list_id !== effectiveListId) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        rec.list_title,
        rec.list_slug,
        rec.parent_email,
        rec.parent_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [data, selectedClientId, effectiveListId, normalizedSearch]);

  const filteredLedger = useMemo(() => {
    return (data?.ledger ?? []).filter((row) => {
      if (selectedClientId !== "all" && row.parent_id !== selectedClientId) {
        return false;
      }
      if (effectiveListId !== "all" && row.list_id !== effectiveListId) {
        return false;
      }
      if (bucketFilter !== "all" && row.account_bucket !== bucketFilter) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        row.parent_email,
        row.parent_name,
        row.list_slug,
        row.list_title,
        row.gift_title,
        row.guest_name,
        row.stripe_payment_intent_id,
        row.stripe_charge_id,
        row.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [data, selectedClientId, effectiveListId, bucketFilter, normalizedSearch]);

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
    bucketFilter !== "all" ||
    notifRoleFilter !== "all" ||
    notifStatusFilter !== "all" ||
    notifEventFilter !== "all";

  const resetAllFilters = () => {
    setSelectedClientId("all");
    setSelectedListId("all");
    setAdminSearch("");
    setBucketFilter("all");
    setNotifRoleFilter("all");
    setNotifStatusFilter("all");
    setNotifEventFilter("all");
  };

  const handleAcknowledgeNotifications = async (opts: {
    notificationId?: string;
    acknowledgeAll?: boolean;
  }) => {
    if (!accessToken) return;
    const key = opts.acknowledgeAll ? "__all__" : opts.notificationId || "";
    setNotifBusyId(key);
    try {
      const res = await fetch("/api/admin/notifications/acknowledge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAdminHeaders(accessToken),
        },
        body: JSON.stringify(opts),
      });
      if (res.ok) {
        const nowIso = new Date().toISOString();
        setData((prev) =>
          prev
            ? {
                ...prev,
                notifications: prev.notifications.map((n) =>
                  opts.acknowledgeAll || n.id === opts.notificationId
                    ? { ...n, acknowledged_at: n.acknowledged_at ?? nowIso }
                    : n
                ),
              }
            : prev
        );
      } else {
        setActionBanner({
          type: "error",
          text: "Impossible de marquer la notification comme lue.",
        });
      }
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

  const handleCopyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    } catch {
      setActionBanner({
        type: "error",
        text: "Copie impossible automatiquement dans ce navigateur.",
      });
    }
  };

  const openMarkOrderedForm = (row: AdminQueueRow) => {
    const defaultMerchant =
      row.approved_merchant ||
      row.proposal_json?.recommendedMerchant ||
      row.gift_merchant ||
      "";
    const defaultPriceCents =
      row.approved_price_cents ??
      (row.proposal_json?.recommendedPriceEuros
        ? Math.round(row.proposal_json.recommendedPriceEuros * 100)
        : row.gift_price_cents);

    setMarkForms((prev) => ({
      ...prev,
      [row.gift_id]: prev[row.gift_id] ?? {
        merchant: defaultMerchant,
        costEuros: (defaultPriceCents / 100).toFixed(2),
        reference: "",
        trackingUrl: "",
        notes: "",
        submitting: false,
        error: null,
      },
    }));
    setOpenMarkFormGiftId((curr) => (curr === row.gift_id ? null : row.gift_id));
  };

  const updateMarkForm = (giftId: string, patch: Partial<MarkOrderFormState>) => {
    setMarkForms((prev) => ({
      ...prev,
      [giftId]: {
        ...(prev[giftId] ?? {
          merchant: "",
          costEuros: "",
          reference: "",
          trackingUrl: "",
          notes: "",
          submitting: false,
          error: null,
        }),
        ...patch,
      },
    }));
  };

  const submitMarkOrdered = async (row: AdminQueueRow) => {
    if (!accessToken) return;
    const form = markForms[row.gift_id];
    if (!form) return;

    const normalizedCost = Number(form.costEuros.replace(",", "."));
    if (!form.merchant.trim()) {
      updateMarkForm(row.gift_id, {
        error: "Veuillez indiquer le marchand utilisé.",
      });
      return;
    }
    if (!Number.isFinite(normalizedCost) || normalizedCost <= 0) {
      updateMarkForm(row.gift_id, {
        error: "Veuillez saisir un coût réel valide (> 0 €).",
      });
      return;
    }
    if (!form.reference.trim()) {
      updateMarkForm(row.gift_id, {
        error: "Veuillez saisir le numéro de commande marchand.",
      });
      return;
    }

    updateMarkForm(row.gift_id, { submitting: true, error: null });
    setActionBanner(null);

    try {
      const res = await fetch("/api/admin/orders/mark-ordered", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAdminHeaders(accessToken),
        },
        body: JSON.stringify({
          giftId: row.gift_id,
          orderMerchant: form.merchant.trim(),
          actualCostEuros: normalizedCost,
          orderReference: form.reference.trim(),
          orderTrackingUrl: form.trackingUrl.trim() || null,
          notes: form.notes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        result?: {
          duplicate?: boolean;
          savings_transferred_cents?: number;
        };
      };

      if (res.status === 403 && json.code === "PASSCODE_REQUIRED") {
        writeStoredPasscode("");
        setHasPasscodeUnlocked(false);
        setAuthState("passcode_required");
        return;
      }

      if (!res.ok || !json.ok) {
        updateMarkForm(row.gift_id, {
          submitting: false,
          error: json.error || "Impossible d'enregistrer la commande.",
        });
        return;
      }

      const savingsCents = Number(json.result?.savings_transferred_cents ?? 0);
      setOpenMarkFormGiftId(null);
      setActionBanner({
        type: "success",
        text:
          savingsCents > 0
            ? `Commande « ${row.gift_title} » enregistrée (${form.reference.trim()}) • +${formatCurrencyCents(savingsCents, "eur")} reversés en cagnotte bonus !`
            : `Commande « ${row.gift_title} » enregistrée (${form.reference.trim()}).`,
      });
      await loadOverview(true);
    } catch {
      updateMarkForm(row.gift_id, {
        submitting: false,
        error: "Erreur réseau lors de l'enregistrement de la commande.",
      });
    }
  };

  const handleExportCsv = async (type: "ledger" | "reconciliation") => {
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
        type === "reconciliation"
          ? "cadeaubot-reconciliation-stripe.csv"
          : "cadeaubot-grand-livre.csv";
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

  const summary = data.summary;
  const settlementCurrency =
    summary?.settlement_currencies &&
    !summary.settlement_currencies.includes(",")
      ? summary.settlement_currencies
      : "eur";
  const diffCents = summary?.total_reconciliation_diff_cents ?? 0;
  const isReconciled = diffCents === 0;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 shadow-xs">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            Back-Office Opérateur • {data.adminEmail}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
            Conciergerie &amp; Comptabilité Stripe
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Exécutez les achats validés par les parents et vérifiez la
            réconciliation au centime près.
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

      {/* 5 KPI Cards (devises EUR vs devise de règlement Stripe CHF/EUR correctement distinctes) */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Fonds cadeaux (solde dû)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-stone-900">
            {formatCurrencyCents(summary?.total_gift_funds_balance_cents, "eur")}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {summary?.total_paid_contributions ?? 0} paiements •{" "}
            {formatCurrencyCents(summary?.total_gift_funds_in_cents, "eur")}{" "}
            collectés
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Revenus conciergerie nets
          </p>
          <p className="mt-1.5 text-2xl font-bold text-indigo-700">
            {formatCurrencyCents(
              summary?.total_platform_revenue_net_cents,
              "eur"
            )}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Frais conciergerie 5 % + 0,50 € (plaf. 9 €)
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Frais Stripe cumulés
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-700">
            {formatCurrencyCents(
              summary?.total_stripe_fees_net_cents,
              settlementCurrency
            )}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Équiv. EUR réel :{" "}
            {formatCurrencyCents(summary?.total_stripe_fee_eur_equiv_cents, "eur")}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-stone-500">
            Solde net Stripe attendu
          </p>
          <p className="mt-1.5 text-2xl font-bold text-stone-900">
            {formatCurrencyCents(
              summary?.total_expected_stripe_net_balance_cents,
              settlementCurrency
            )}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Encaissé EUR :{" "}
            {formatCurrencyCents(summary?.total_gross_paid_cents, "eur")}
          </p>
        </div>

        <div
          className={cn(
            "rounded-2xl border p-4 shadow-xs",
            isReconciled
              ? "border-emerald-200 bg-emerald-50/60"
              : "border-rose-300 bg-rose-50"
          )}
        >
          <p className="text-xs font-medium text-stone-600">
            Écart de réconciliation
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <p
              className={cn(
                "text-2xl font-bold",
                isReconciled ? "text-emerald-700" : "text-rose-700"
              )}
            >
              {formatCurrencyCents(diffCents, "eur")}
            </p>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                isReconciled
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-rose-200 text-rose-900"
              )}
            >
              {isReconciled ? (
                <>
                  <CheckCircle2 className="h-3 w-3" />
                  OK
                </>
              ) : (
                "À vérifier"
              )}
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-600">
            Règlement {settlementCurrency.toUpperCase()} :{" "}
            {formatCurrencyCents(
              summary?.total_settlement_gross_cents,
              settlementCurrency
            )}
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
                {l.title} (/{l.slug})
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
            placeholder="Rechercher cadeau, marchand, client, réf., pi_..."
            className="w-full rounded-full border border-stone-300 bg-white py-1.5 pr-3 pl-8 text-xs text-stone-900 focus:border-stone-900 focus:outline-none lg:w-72"
          />
        </div>
      </div>

      {/* Primary Tabs */}
      <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-stone-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("queue")}
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
            activeTab === "queue"
              ? "bg-stone-900 text-white shadow-xs"
              : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
          )}
        >
          <ShoppingBag className="h-4 w-4" />
          File « À commander »
          {queueCounts.parent_approved > 0 && (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs font-bold",
                activeTab === "queue"
                  ? "bg-amber-400 text-stone-950"
                  : "bg-amber-100 text-amber-900"
              )}
            >
              {queueCounts.parent_approved}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("accounting")}
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
            activeTab === "accounting"
              ? "bg-stone-900 text-white shadow-xs"
              : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
          )}
        >
          <Calculator className="h-4 w-4" />
          Comptabilité &amp; Réconciliation Stripe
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
          Notifications email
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

      {/* TAB 1: CONCIERGE QUEUE */}
      {activeTab === "queue" && (
        <div className="mt-6 space-y-6">
          {/* Sub-filters */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  id: "parent_approved",
                  label: "À commander (validés)",
                  count: queueCounts.parent_approved,
                },
                {
                  id: "proposal_ready",
                  label: "Attente validation parent",
                  count: queueCounts.proposal_ready,
                },
                {
                  id: "funded_uncompared",
                  label: "Financés sans comparaison",
                  count: queueCounts.funded_uncompared,
                },
                {
                  id: "ordered",
                  label: "Commandés",
                  count: queueCounts.ordered,
                },
                {
                  id: "all",
                  label: "Toutes les demandes",
                  count: queueCounts.all,
                },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setQueueFilter(pill.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
                  queueFilter === pill.id
                    ? "border-stone-900 bg-stone-900 text-white"
                    : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                )}
              >
                <span>{pill.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[11px]",
                    queueFilter === pill.id
                      ? "bg-white/20 text-white"
                      : "bg-stone-100 text-stone-700"
                  )}
                >
                  {pill.count}
                </span>
              </button>
            ))}
          </div>

          {/* Funded gifts without concierge_orders row */}
          {queueFilter === "funded_uncompared" && (
            <div className="space-y-4">
              {baseFilteredFundedWithoutOrder.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-600">
                  Aucun cadeau financé n&apos;est en attente de comparaison IA
                  pour ce filtre.
                </div>
              ) : (
                baseFilteredFundedWithoutOrder.map((gift) => {
                  const listMeta = unwrapListMeta(gift.lists);
                  return (
                    <div
                      key={gift.id}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-4">
                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                          <SafeGiftImage
                            src={gift.image_url || ""}
                            alt={gift.title}
                            fill
                            className="object-cover"
                          />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                              100 % financé • Comparaison IA non lancée
                            </span>
                            <span className="text-xs text-stone-500">
                              Statut : {gift.status}
                            </span>
                          </div>
                          <h3 className="mt-1 text-base font-bold text-stone-900">
                            {gift.title}
                          </h3>
                          <p className="text-xs text-stone-600">
                            Cagnotte :{" "}
                            {formatCurrencyCents(gift.funded_cents, "eur")} /{" "}
                            {formatCurrencyCents(gift.price_cents, "eur")} •
                            Marchand initial : {gift.merchant}
                          </p>
                          {listMeta && (
                            <Link
                              href={`/liste/${listMeta.slug}`}
                              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
                            >
                              Liste : {listMeta.title} (/{listMeta.slug})
                              <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {gift.external_url && (
                          <a
                            href={gift.external_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            Lien produit
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Concierge orders cards */}
          {queueFilter !== "funded_uncompared" && (
            <div className="space-y-4">
              {filteredQueue.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
                  <PackageCheck className="mx-auto h-8 w-8 text-stone-400" />
                  <p className="mt-3 text-sm font-semibold text-stone-800">
                    Aucune commande dans cette vue
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {queueFilter === "parent_approved" &&
                    queueCounts.proposal_ready > 0
                      ? `${queueCounts.proposal_ready} proposition(s) attendent la validation d'un parent.`
                      : "Ajustez les filtres client/liste ou changez de statut ci-dessus."}
                  </p>
                </div>
              ) : (
                filteredQueue.map((row) => {
                  const badge = WORKFLOW_BADGES[row.workflow_status];
                  const isCardOrder = isDigitalGiftCardOrder(row.proposal_json);
                  const address = buildResolvedAddress(row);
                  const chosenMerchant =
                    row.order_merchant ||
                    row.approved_merchant ||
                    row.proposal_json?.recommendedMerchant ||
                    row.gift_merchant;
                  const chosenPriceCents =
                    row.order_actual_cost_cents ??
                    row.approved_price_cents ??
                    (row.proposal_json?.recommendedPriceEuros
                      ? Math.round(row.proposal_json.recommendedPriceEuros * 100)
                      : row.gift_price_cents);
                  const chosenUrl =
                    row.approved_url ||
                    row.proposal_json?.recommendedUrl ||
                    row.gift_external_url;
                  const isFormOpen = openMarkFormGiftId === row.gift_id;
                  const form = markForms[row.gift_id];
                  const parsedFormCost = form
                    ? Number(form.costEuros.replace(",", "."))
                    : NaN;
                  const previewSavingsCents =
                    Number.isFinite(parsedFormCost) && parsedFormCost > 0
                      ? Math.max(
                          0,
                          row.gift_funded_cents -
                            Math.round(parsedFormCost * 100)
                        )
                      : 0;

                  return (
                    <div
                      key={row.order_id}
                      className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
                    >
                      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                        {/* Left: Gift + List + Merchant */}
                        <div className="flex flex-1 items-start gap-4">
                          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                            <SafeGiftImage
                              src={row.gift_image_url || ""}
                              alt={row.gift_title}
                              fill
                              className="object-cover"
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                                  badge.className
                                )}
                              >
                                {badge.label}
                              </span>
                              {isCardOrder && (
                                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                                  Carte-cadeau digitale
                                </span>
                              )}
                              <span className="text-xs text-stone-500">
                                Client :{" "}
                                <strong className="text-stone-700">
                                  {row.parent_name || row.parent_email || "Parent"}
                                </strong>
                              </span>
                              <span className="text-xs text-stone-400">
                                • {formatDateTimeFr(row.updated_at)}
                              </span>
                            </div>

                            <h3 className="mt-1.5 text-lg font-bold text-stone-900">
                              {row.gift_title}
                            </h3>

                            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
                              <span>
                                Budget cagnotte :{" "}
                                <strong className="text-stone-900">
                                  {formatCurrencyCents(
                                    row.gift_funded_cents,
                                    "eur"
                                  )}
                                </strong>{" "}
                                /{" "}
                                {formatCurrencyCents(row.gift_price_cents, "eur")}
                              </span>
                              <span>
                                Marchand sélectionné :{" "}
                                <strong className="text-stone-900">
                                  {chosenMerchant}
                                </strong>{" "}
                                ({formatCurrencyCents(chosenPriceCents, "eur")})
                              </span>
                              {row.gift_shipping_included_cents > 0 && (
                                <span>
                                  Marge port incluse :{" "}
                                  {formatCurrencyCents(
                                    row.gift_shipping_included_cents,
                                    "eur"
                                  )}
                                </span>
                              )}
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                              <Link
                                href={`/liste/${row.list_slug}`}
                                className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                              >
                                Liste « {row.list_title} »
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </Link>
                              {row.event_date && (
                                <span className="text-stone-500">
                                  Événement : {formatDateFr(row.event_date)}
                                </span>
                              )}
                              {chosenUrl && (
                                <a
                                  href={chosenUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 font-semibold text-stone-800 hover:bg-stone-200"
                                >
                                  Ouvrir chez {chosenMerchant}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>

                            {row.approved_at && (
                              <p className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-700">
                                <Clock className="h-3.5 w-3.5" />
                                Validé par le parent le{" "}
                                {formatDateTimeFr(row.approved_at)}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Right: Shipping address OR digital gift card email + CTA */}
                        <div className="w-full rounded-xl border border-stone-200 bg-stone-50/70 p-4 lg:w-88">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700">
                              {isCardOrder ? (
                                <Mail className="h-3.5 w-3.5 text-indigo-600" />
                              ) : (
                                <Truck className="h-3.5 w-3.5 text-stone-500" />
                              )}
                              {isCardOrder
                                ? "Destinataire e-carte cadeau (e-mail parent)"
                                : "Adresse de livraison"}
                            </span>
                            {isCardOrder
                              ? row.parent_email && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyText(
                                        row.order_id,
                                        row.parent_email || ""
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                                  >
                                    {copiedKey === row.order_id ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-600" />
                                        Copié ✓
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        Copier l&apos;e-mail
                                      </>
                                    )}
                                  </button>
                                )
                              : address.clipboardText && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyText(
                                        row.order_id,
                                        address.clipboardText
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                                  >
                                    {copiedKey === row.order_id ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-600" />
                                        Copié ✓
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        Copier l&apos;adresse
                                      </>
                                    )}
                                  </button>
                                )}
                          </div>

                          {isCardOrder ? (
                            <div className="mt-2 space-y-0.5 text-xs text-stone-700">
                              <p className="font-semibold text-stone-900">
                                {row.parent_email || "E-mail parent inconnu"}
                              </p>
                              {row.parent_name && <p>{row.parent_name}</p>}
                              {row.notes && (
                                <p className="mt-1 text-[11px] text-stone-500">
                                  {row.notes}
                                </p>
                              )}
                            </div>
                          ) : address.hasAddress ? (
                            <div className="mt-2 space-y-0.5 text-xs text-stone-700">
                              {address.fullName && (
                                <p className="font-semibold text-stone-900">
                                  {address.fullName}
                                </p>
                              )}
                              <p>{address.street}</p>
                              <p>
                                {address.postalCode} {address.city}
                              </p>
                              <p>{address.country}</p>
                              {address.phone && <p>Tél : {address.phone}</p>}
                            </div>
                          ) : (
                            <p className="mt-2 text-xs text-amber-800">
                              Adresse incomplète sur la liste ou le profil
                              parent ({row.parent_email || "e-mail inconnu"}).
                            </p>
                          )}

                          {row.workflow_status === "parent_approved" && (
                            <button
                              type="button"
                              onClick={() => openMarkOrderedForm(row)}
                              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-800"
                            >
                              <PackageCheck className="h-4 w-4" />
                              {isFormOpen
                                ? "Masquer le formulaire"
                                : "Marquer commandé"}
                            </button>
                          )}

                          {row.workflow_status === "ordered" && (
                            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                              <p className="font-semibold">
                                Commandé chez {row.order_merchant} • Réf.{" "}
                                {row.order_reference}
                              </p>
                              <p className="mt-0.5">
                                Payé :{" "}
                                {formatCurrencyCents(
                                  row.order_actual_cost_cents,
                                  "eur"
                                )}{" "}
                                • Le {formatDateTimeFr(row.ordered_at)}
                              </p>
                              {row.savings_transferred_cents > 0 && (
                                <p className="mt-0.5 font-semibold text-emerald-700">
                                  Économie reversée à la cagnotte : +
                                  {formatCurrencyCents(
                                    row.savings_transferred_cents,
                                    "eur"
                                  )}
                                </p>
                              )}
                              {row.order_tracking_url && (
                                <a
                                  href={row.order_tracking_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-800 underline"
                                >
                                  Suivi colis
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Inline "Marquer commandé" form */}
                      {isFormOpen &&
                        form &&
                        row.workflow_status === "parent_approved" && (
                          <div className="mt-5 rounded-xl border border-stone-200 bg-stone-50 p-4">
                            <h4 className="text-sm font-bold text-stone-900">
                              Enregistrer l&apos;achat marchand effectué
                            </h4>
                            <p className="mt-0.5 text-xs text-stone-600">
                              Cette action passe le cadeau en statut « Commandé
                              », reverse le reliquat éventuel dans la cagnotte
                              bonus du parent et lui envoie l&apos;e-mail de
                              confirmation (avec référence et notes ci-dessous).
                            </p>

                            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                              <div>
                                <label className="block text-xs font-semibold text-stone-700">
                                  Marchand final *
                                </label>
                                <input
                                  type="text"
                                  value={form.merchant}
                                  onChange={(e) =>
                                    updateMarkForm(row.gift_id, {
                                      merchant: e.target.value,
                                    })
                                  }
                                  placeholder="Ex: Fnac, Amazon.fr"
                                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-xs font-semibold text-stone-700">
                                  Coût réel payé (€ TTC port inclus) *
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={form.costEuros}
                                  onChange={(e) =>
                                    updateMarkForm(row.gift_id, {
                                      costEuros: e.target.value,
                                    })
                                  }
                                  placeholder="44.90"
                                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-xs font-semibold text-stone-700">
                                  N° de commande marchand *
                                </label>
                                <input
                                  type="text"
                                  value={form.reference}
                                  onChange={(e) =>
                                    updateMarkForm(row.gift_id, {
                                      reference: e.target.value,
                                    })
                                  }
                                  placeholder="Ex: AMZ-408-1234567"
                                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-xs font-semibold text-stone-700">
                                  Lien de suivi (optionnel)
                                </label>
                                <input
                                  type="url"
                                  value={form.trackingUrl}
                                  onChange={(e) =>
                                    updateMarkForm(row.gift_id, {
                                      trackingUrl: e.target.value,
                                    })
                                  }
                                  placeholder="https://..."
                                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
                                />
                              </div>
                            </div>

                            <div className="mt-3">
                              <label className="block text-xs font-semibold text-stone-700">
                                Informations pour le parent / note commande (optionnel)
                              </label>
                              <input
                                type="text"
                                value={form.notes}
                                onChange={(e) =>
                                  updateMarkForm(row.gift_id, {
                                    notes: e.target.value,
                                  })
                                }
                                placeholder="Ex: Code e-carte XXXX-YYYY ou emballage cadeau offert"
                                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
                              />
                            </div>

                            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="text-xs">
                                {Number.isFinite(parsedFormCost) &&
                                Math.round(parsedFormCost * 100) >
                                  row.gift_funded_cents ? (
                                  <span className="font-semibold text-amber-800">
                                    Attention : coût saisi supérieur au budget
                                    cagnotte (
                                    {formatCurrencyCents(
                                      row.gift_funded_cents,
                                      "eur"
                                    )}
                                    ).
                                  </span>
                                ) : (
                                  <span className="text-stone-700">
                                    Reliquat automatiquement transféré en
                                    cagnotte bonus :{" "}
                                    <strong className="text-emerald-700">
                                      +
                                      {formatCurrencyCents(
                                        previewSavingsCents,
                                        "eur"
                                      )}
                                    </strong>
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setOpenMarkFormGiftId(null)}
                                  className="rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                                >
                                  Annuler
                                </button>
                                <button
                                  type="button"
                                  disabled={form.submitting}
                                  onClick={() => void submitMarkOrdered(row)}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                                >
                                  <CheckCircle2 className="h-4 w-4" />
                                  {form.submitting
                                    ? "Enregistrement..."
                                    : "Confirmer la commande"}
                                </button>
                              </div>
                            </div>

                            {form.error && (
                              <p className="mt-2 text-xs font-semibold text-rose-700">
                                {form.error}
                              </p>
                            )}
                          </div>
                        )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ACCOUNTING & STRIPE RECONCILIATION */}
      {activeTab === "accounting" && (
        <div className="mt-6 space-y-8">
          {/* Export bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Exports comptables (CSV Excel FR • séparateur ;)
              </h2>
              <p className="text-xs text-stone-500">
                Encodage UTF-8 BOM compatible directement avec Microsoft Excel.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => void handleExportCsv("reconciliation")}
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingType === "reconciliation"
                  ? "Export..."
                  : "Export CSV Réconciliation"}
              </button>
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => void handleExportCsv("ledger")}
                className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingType === "ledger"
                  ? "Export..."
                  : "Export CSV Grand Livre"}
              </button>
            </div>
          </div>

          {/* Reconciliation table per list */}
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="border-b border-stone-200 px-5 py-4">
              <h3 className="text-base font-bold text-stone-900">
                Réconciliation par liste ({filteredReconciliation.length})
              </h3>
              <p className="text-xs text-stone-500">
                Comparaison entre les écritures du grand livre interne et les
                règlements Stripe réels.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Liste / Parent</th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Paiements
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Brut encaissé
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Solde cadeaux
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Conciergerie
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Frais Stripe
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Net Stripe
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Écart EUR
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-stone-800">
                  {filteredReconciliation.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-8 text-center text-stone-500"
                      >
                        Aucune activité Stripe pour ces filtres.
                      </td>
                    </tr>
                  ) : (
                    filteredReconciliation.map((rec) => {
                      const rowDiffOk = rec.eur_reconciliation_diff_cents === 0;
                      const recSettlementCurr =
                        rec.settlement_currency || "eur";
                      return (
                        <tr key={rec.list_id} className="hover:bg-stone-50/70">
                          <td className="px-4 py-3">
                            <Link
                              href={`/liste/${rec.list_slug}`}
                              className="font-semibold text-stone-900 hover:text-indigo-700 hover:underline"
                            >
                              {rec.list_title}
                            </Link>
                            <p className="text-[11px] text-stone-500">
                              /{rec.list_slug} •{" "}
                              {rec.parent_email || rec.parent_name || "Parent"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {rec.paid_contributions_count}
                            {rec.refunded_contributions_count > 0 && (
                              <span className="ml-1 text-amber-700">
                                ({rec.refunded_contributions_count} remb.)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-medium">
                            {formatCurrencyCents(
                              rec.gross_paid_cents,
                              rec.charge_currency
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                            {formatCurrencyCents(
                              rec.gift_funds_balance_cents,
                              "eur"
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-indigo-700">
                            {formatCurrencyCents(
                              rec.platform_revenue_net_cents,
                              "eur"
                            )}
                          </td>
                          <td className="px-4 py-3 text-right text-amber-800">
                            {formatCurrencyCents(
                              rec.stripe_fee_eur_equiv_cents,
                              "eur"
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div>
                              {formatCurrencyCents(
                                rec.stripe_net_settled_cents,
                                recSettlementCurr
                              )}
                            </div>
                            {recSettlementCurr.toLowerCase() !== "eur" && (
                              <div className="text-[10px] text-stone-400">
                                Att.{" "}
                                {formatCurrencyCents(
                                  rec.expected_stripe_net_balance_cents,
                                  recSettlementCurr
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold",
                                rowDiffOk
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-800"
                              )}
                            >
                              {formatCurrencyCents(
                                rec.eur_reconciliation_diff_cents,
                                "eur"
                              )}
                              {rowDiffOk && " ✓"}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ledger table */}
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="flex flex-col gap-3 border-b border-stone-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  Grand livre comptable ({filteredLedger.length} écritures
                  affichées)
                </h3>
                <p className="text-xs text-stone-500">
                  Jusqu&apos;aux 200 dernières écritures avec lien direct vers
                  chaque paiement Stripe.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: "Tous" },
                    { id: "gift_funds", label: "Fonds cadeaux" },
                    { id: "platform_revenue", label: "Conciergerie" },
                    { id: "payment_fees", label: "Frais Stripe" },
                    { id: "disputes", label: "Litiges" },
                  ] as const
                ).map((bucket) => (
                  <button
                    key={bucket.id}
                    type="button"
                    onClick={() => setBucketFilter(bucket.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                      bucketFilter === bucket.id
                        ? "border-stone-900 bg-stone-900 text-white"
                        : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                    )}
                  >
                    {bucket.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Compartiment</th>
                    <th className="px-4 py-3 font-semibold">Liste / Cadeau</th>
                    <th className="px-4 py-3 font-semibold">
                      Acteur / Description
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Montant
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      Référence Stripe
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-stone-800">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-stone-500"
                      >
                        Aucune écriture ne correspond aux filtres actuels.
                      </td>
                    </tr>
                  ) : (
                    filteredLedger.map((entry) => {
                      const bucketMeta = BUCKET_LABELS[entry.account_bucket];
                      return (
                        <tr key={entry.id} className="hover:bg-stone-50/70">
                          <td className="whitespace-nowrap px-4 py-3 text-stone-500">
                            {formatDateTimeFr(entry.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                                bucketMeta.className
                              )}
                            >
                              {bucketMeta.label}
                            </span>
                            <div className="mt-0.5 text-[10px] text-stone-400">
                              {entry.entry_type}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {entry.list_slug ? (
                              <Link
                                href={`/liste/${entry.list_slug}`}
                                className="font-semibold text-stone-900 hover:text-indigo-700 hover:underline"
                              >
                                {entry.list_title || entry.list_slug}
                              </Link>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                            {entry.gift_title && (
                              <p className="text-[11px] text-stone-500">
                                {entry.gift_title}
                              </p>
                            )}
                          </td>
                          <td className="max-w-xs px-4 py-3">
                            <p className="truncate font-medium text-stone-800">
                              {entry.description}
                            </p>
                            <p className="truncate text-[11px] text-stone-500">
                              {[
                                entry.guest_name &&
                                  `Invité : ${entry.guest_name}`,
                                entry.parent_email,
                              ]
                                .filter(Boolean)
                                .join(" • ") || "—"}
                            </p>
                          </td>
                          <td
                            className={cn(
                              "whitespace-nowrap px-4 py-3 text-right font-bold",
                              entry.amount_cents < 0
                                ? "text-rose-700"
                                : "text-emerald-700"
                            )}
                          >
                            {entry.amount_cents > 0 ? "+" : ""}
                            {formatCurrencyCents(
                              entry.amount_cents,
                              entry.currency
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {entry.stripe_payment_intent_id ? (
                              <a
                                href={`${data.stripeDashboardBaseUrl}/payments/${entry.stripe_payment_intent_id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-700 hover:underline"
                              >
                                {entry.stripe_payment_intent_id.slice(0, 18)}…
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-stone-400">—</span>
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

      {/* TAB 3: NOTIFICATION EVENTS HISTORY */}
      {activeTab === "notifications" && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Historique des notifications e-mail ({filteredNotifications.length}
                {(notifRoleFilter !== "all" ||
                  notifStatusFilter !== "all" ||
                  notifEventFilter !== "all" ||
                  selectedListId !== "all" ||
                  selectedClientId !== "all") &&
                (data.notifications?.length ?? 0) !== filteredNotifications.length
                  ? ` / ${data.notifications?.length ?? 0}`
                  : ""}
                )
              </h2>
              <p className="text-xs text-stone-500">
                100 derniers e-mails transactionnels envoyés aux parents (comparatif prêt, confirmation commande) et aux administrateurs (alerte « À commander »).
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
              <option value="admin">Admin</option>
              <option value="parent">Parent</option>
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
              <option value="unread">Non lues ({unreadNotificationsCount})</option>
              <option value="failed">En échec ({failedNotificationsCount})</option>
              <option value="sent">Envoyées</option>
            </select>

            <select
              aria-label="Filtrer par type d'événement"
              value={notifEventFilter}
              onChange={(e) =>
                setNotifEventFilter(
                  e.target.value as
                    | "all"
                    | "parent_proposal_ready"
                    | "admin_order_ready"
                    | "parent_order_placed"
                )
              }
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 outline-none focus:border-stone-400"
            >
              <option value="all">Tous événements</option>
              <option value="parent_proposal_ready">
                Offre prête à valider (parent)
              </option>
              <option value="admin_order_ready">
                Alerte à commander (admin)
              </option>
              <option value="parent_order_placed">
                Commande confirmée (parent)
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
                      Aucune notification e-mail ne correspond aux filtres sélectionnés.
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
                          {notif.recipient_role === "admin" ? "Admin" : "Parent"}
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
