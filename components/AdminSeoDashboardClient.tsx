"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileQuestion,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  SearchCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type AuthState = "loading" | "not-found" | "passcode-required" | "ready" | "error";
type AgentFilter = "all" | "antigravity" | "n8n";
type BacklogStatus =
  | "idea"
  | "proposed"
  | "approved"
  | "briefed"
  | "draft"
  | "published"
  | "rejected"
  | "archived";
type BacklogPriority = "P0" | "P1" | "P2";
type PageType = "guide-pratique" | "modele-de-liste" | "comparatif-neutre";
type TargetRouteType = "supabase_guide" | "nextjs_pillar";

interface SeoAgentCard {
  slug: string;
  name: string;
  source: "antigravity" | "n8n";
  phase: "P0" | "P1" | "P2";
  mission: string;
  command: string;
  workflowId?: string;
  runsCount: number;
  lastRunAt: string | null;
  lastStatus: string;
  lastSummary: string | null;
}

interface BacklogRow {
  id: string;
  slug: string;
  title: string;
  target_query: string;
  page_type: PageType;
  event_type: string;
  market: string;
  priority: BacklogPriority;
  status: BacklogStatus;
  assigned_agent: string;
  notes: string | null;
  source_signal?: string | null;
  target_route_type?: TargetRouteType | null;
  telegram_message_id?: string | null;
  draft_guide_id?: string | null;
  created_at: string;
  updated_at: string;
}

interface RunRow {
  id: string;
  agent_slug: string;
  agent_source: "antigravity" | "n8n" | "script";
  status: "running" | "success" | "warning" | "error";
  summary: string;
  items_processed: number;
  metrics: Record<string, unknown>;
  created_at: string;
}

interface FlaggedGuide {
  id: string;
  slug: string;
  title: string;
  published: boolean;
  updatedAt: string;
  ageDays: number;
  ideasCount: number;
  missingLinks: number;
  missingImages: number;
  faqCount: number;
  issues: string[];
}

interface SeoDashboardPayload {
  ok: boolean;
  adminEmail: string;
  actionMessage?: string;
  kpis: {
    healthScore: number;
    publishedGuides: number;
    totalGuides: number;
    missingProductLinks: number;
    staleGuides: number;
    backlogActiveCount: number;
    backlogP0Count: number;
    backlogTotalCount: number;
    totalRunsLogged: number;
    runsLast7d: number;
    creativesCount: number;
    opportunitiesCount: number;
    socialQueueCount: number;
    prospectsCount: number;
  };
  agents: SeoAgentCard[];
  backlog: BacklogRow[];
  recentRuns: RunRow[];
  guideHealth: {
    healthScore: number;
    totalGuides: number;
    publishedCount: number;
    totalIdeas: number;
    missingProductLinks: number;
    missingImages: number;
    staleGuides: number;
    titleTooLong: number;
    metaOutOfRange: number;
    missingFaq: number;
    flaggedGuides: FlaggedGuide[];
  };
}

const ADMIN_PASSCODE_STORAGE_KEY = "cadeaubot_admin_passcode";

const STATUS_LABELS: Record<BacklogStatus, string> = {
  idea: "Idée",
  proposed: "Proposé (N1)",
  approved: "Validé",
  briefed: "Briefé",
  draft: "Brouillon",
  published: "Publié",
  rejected: "Rejeté",
  archived: "Archivé",
};

const ROUTE_TYPE_LABELS: Record<TargetRouteType, string> = {
  supabase_guide: "Guide Supabase",
  nextjs_pillar: "Page Pilier Next.js",
};

const PAGE_TYPE_LABELS: Record<PageType, string> = {
  "guide-pratique": "Guide pratique",
  "modele-de-liste": "Modèle de liste",
  "comparatif-neutre": "Comparatif neutre",
};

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

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Jamais";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildRedactionPrompt(item: BacklogRow): string {
  return `/redaction-seo-geo Rédige la page "${item.title}" (requête cible : "${item.target_query}", type : ${item.page_type}, événement : ${item.event_type}, marché : ${item.market}).`;
}

export function AdminSeoDashboardClient() {
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [accessToken, setAccessToken] = useState("");
  const [data, setData] = useState<SeoDashboardPayload | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [runningAudit, setRunningAudit] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [passcodeInput, setPasscodeInput] = useState("");
  const [passcodeError, setPasscodeError] = useState("");
  const [hasPasscodeUnlocked, setHasPasscodeUnlocked] = useState(false);

  const [agentFilter, setAgentFilter] = useState<AgentFilter>("all");
  const [backlogFilter, setBacklogFilter] = useState<"all" | BacklogStatus>("all");
  const [runAgentFilter, setRunAgentFilter] = useState("all");
  const [runSourceFilter, setRunSourceFilter] = useState<
    "all" | "n8n" | "antigravity" | "script"
  >("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newQuery, setNewQuery] = useState("");
  const [newType, setNewType] = useState<PageType>("guide-pratique");
  const [newEvent, setNewEvent] = useState("generaliste");
  const [newMarket, setNewMarket] = useState("FR/CH/BE");
  const [newPriority, setNewPriority] = useState<BacklogPriority>("P1");
  const [newNotes, setNewNotes] = useState("");

  const fetchDashboard = useCallback(
    async (token: string, passcode?: string, isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      setErrorMessage("");

      try {
        const res = await fetch("/api/admin/seo-activity", {
          headers: buildAdminHeaders(token, passcode),
        });
        const json = (await res.json().catch(() => ({}))) as Partial<SeoDashboardPayload> & {
          error?: string;
          code?: string;
        };

        if (res.status === 401 || res.status === 403) {
          if (json.code === "PASSCODE_REQUIRED") {
            const hadStored = Boolean((passcode ?? readStoredPasscode()).trim());
            if (hadStored) {
              writeStoredPasscode("");
              setPasscodeError("Code d'accès Back-Office incorrect.");
            }
            setHasPasscodeUnlocked(false);
            setAuthState("passcode-required");
            return;
          }
          setAuthState("not-found");
          return;
        }

        if (!res.ok || !json.ok) {
          setErrorMessage(json.error || "Erreur lors du chargement du cockpit SEO.");
          setAuthState("error");
          return;
        }

        if ((passcode ?? readStoredPasscode()).trim()) {
          setHasPasscodeUnlocked(true);
        }
        setPasscodeError("");
        setData(json as SeoDashboardPayload);
        setAuthState("ready");
      } catch {
        setErrorMessage("Impossible de joindre /api/admin/seo-activity.");
        setAuthState("error");
      } finally {
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = getSupabaseClient();
      if (!supabase) {
        if (active) setAuthState("not-found");
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        if (active) setAuthState("not-found");
        return;
      }

      if (!active) return;
      setAccessToken(token);
      await fetchDashboard(token, readStoredPasscode(), false);
    }

    void init();
    return () => {
      active = false;
    };
  }, [fetchDashboard]);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = passcodeInput.trim();
    if (!cleaned) {
      setPasscodeError("Saisis le code d'accès Back-Office.");
      return;
    }
    writeStoredPasscode(cleaned);
    setPasscodeInput("");
    await fetchDashboard(accessToken, cleaned, true);
  };

  const handleLock = () => {
    writeStoredPasscode("");
    setHasPasscodeUnlocked(false);
    setData(null);
    setAuthState("passcode-required");
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setActionBanner({ type: "error", text: "Copie impossible dans ce navigateur." });
    }
  };

  const handlePostAction = async (
    body: Record<string, unknown>,
    onSuccess?: () => void
  ) => {
    if (!accessToken) return false;
    setActionBanner(null);

    try {
      const res = await fetch("/api/admin/seo-activity", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAdminHeaders(accessToken),
        },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<SeoDashboardPayload> & {
        error?: string;
      };

      if (!res.ok || !json.ok) {
        setActionBanner({
          type: "error",
          text: json.error || "Échec de l'action demandée.",
        });
        return false;
      }

      setData(json as SeoDashboardPayload);
      if (json.actionMessage) {
        setActionBanner({ type: "success", text: json.actionMessage });
      }
      onSuccess?.();
      return true;
    } catch {
      setActionBanner({
        type: "error",
        text: "Erreur réseau vers /api/admin/seo-activity.",
      });
      return false;
    }
  };

  const handleRunAudit = async () => {
    setRunningAudit(true);
    await handlePostAction({ action: "run_tech_audit" });
    setRunningAudit(false);
  };

  const handleAddBacklog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newQuery.trim()) {
      setActionBanner({
        type: "error",
        text: "Renseigne un titre et une requête cible.",
      });
      return;
    }
    setSubmittingAdd(true);
    const ok = await handlePostAction(
      {
        action: "add_backlog",
        title: newTitle.trim(),
        targetQuery: newQuery.trim(),
        pageType: newType,
        eventType: newEvent,
        market: newMarket,
        priority: newPriority,
        notes: newNotes.trim(),
      },
      () => {
        setNewTitle("");
        setNewQuery("");
        setNewNotes("");
        setShowAddForm(false);
      }
    );
    setSubmittingAdd(false);
    if (!ok) return;
  };

  const filteredAgents = useMemo(() => {
    const list = data?.agents ?? [];
    if (agentFilter === "all") return list;
    return list.filter((a) => a.source === agentFilter);
  }, [data?.agents, agentFilter]);

  const filteredBacklog = useMemo(() => {
    const list = data?.backlog ?? [];
    if (backlogFilter === "all") return list;
    return list.filter((b) => b.status === backlogFilter);
  }, [data?.backlog, backlogFilter]);

  const filteredRuns = useMemo(() => {
    const list = data?.recentRuns ?? [];
    return list.filter((r) => {
      if (runSourceFilter !== "all" && r.agent_source !== runSourceFilter) {
        return false;
      }
      if (runAgentFilter !== "all" && r.agent_slug !== runAgentFilter) {
        return false;
      }
      return true;
    });
  }, [data?.recentRuns, runAgentFilter, runSourceFilter]);

  if (authState === "loading") {
    return (
      <div className="mx-auto flex max-w-4xl flex-col items-center justify-center px-4 py-24 text-center">
        <RefreshCw className="h-6 w-6 animate-spin text-stone-500" />
        <p className="mt-3 text-sm text-stone-600">Chargement du cockpit SEO…</p>
      </div>
    );
  }

  if (authState === "not-found") {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-24 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-100 text-stone-600">
          <FileQuestion className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold text-stone-900">Page introuvable</h1>
        <p className="mt-2 text-sm text-stone-600">
          La page demandée n&apos;existe pas ou a été déplacée.
        </p>
        <Link
          href="/"
          className="mt-6 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
        >
          Retour à l&apos;accueil
        </Link>
      </div>
    );
  }

  if (authState === "passcode-required") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20">
        <form
          onSubmit={handlePasscodeSubmit}
          className="w-full rounded-3xl border border-stone-200 bg-white p-7 shadow-sm"
        >
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-900 text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold text-stone-900">
            Déverrouillage Cockpit SEO
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Saisis le code d&apos;accès Back-Office pour consulter l&apos;activité des agents.
          </p>
          <label
            htmlFor="seo-admin-passcode"
            className="mt-5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
          >
            Code d&apos;accès Back-Office
          </label>
          <input
            id="seo-admin-passcode"
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            className="mt-2 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
            autoComplete="off"
          />
          {passcodeError && (
            <p className="mt-2 text-xs font-medium text-rose-700">{passcodeError}</p>
          )}
          <button
            type="submit"
            className="mt-5 w-full rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800"
          >
            Déverrouiller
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
          Impossible de charger le cockpit SEO
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          {errorMessage || "Erreur inattendue."}
        </p>
        <button
          type="button"
          onClick={() => void fetchDashboard(accessToken, undefined, true)}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
        >
          <RefreshCw className="h-4 w-4" />
          Réessayer
        </button>
      </div>
    );
  }

  const { kpis, guideHealth } = data;
  const antigravityCount = data.agents.filter(
    (a) => a.source === "antigravity"
  ).length;
  const n8nCount = data.agents.filter((a) => a.source === "n8n").length;
  const uniqueRunSlugs = Array.from(
    new Set(data.recentRuns.map((r) => r.agent_slug))
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back-Office /admin
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">
              <Sparkles className="h-3.5 w-3.5" />
              Cockpit SEO &amp; Agents • {data.adminEmail}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
            Escouade SEO/GEO &amp; Journal d&apos;activité
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Pilote tes {antigravityCount} skills Antigravity, tes {n8nCount} workflows n8n (N1–N5 + growth) et ton backlog éditorial au même endroit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPasscodeUnlocked && (
            <button
              type="button"
              onClick={handleLock}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              <Lock className="h-3.5 w-3.5" />
              Verrouiller
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleRunAudit()}
            disabled={runningAudit}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-60"
          >
            <SearchCheck className={cn("h-3.5 w-3.5", runningAudit && "animate-pulse")} />
            {runningAudit ? "Audit en cours…" : "Lancer un audit SEO"}
          </button>
          <button
            type="button"
            onClick={() => void fetchDashboard(accessToken, undefined, true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            Actualiser
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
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

      {/* KPIs */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Score Santé SEO
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={cn(
                "text-3xl font-bold",
                kpis.healthScore >= 80
                  ? "text-emerald-700"
                  : kpis.healthScore >= 60
                    ? "text-amber-700"
                    : "text-rose-700"
              )}
            >
              {kpis.healthScore}/100
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-600">
            {kpis.publishedGuides} guide(s) publié(s) • {kpis.missingProductLinks} lien(s) manquant(s)
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Backlog SEO / GEO
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-900">
            {kpis.backlogActiveCount}
          </p>
          <p className="mt-1 text-xs text-stone-600">
            {kpis.backlogP0Count} priorité P0 • {kpis.backlogTotalCount} sujet(s) au total
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Activité Agents
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-900">
            {kpis.runsLast7d}
          </p>
          <p className="mt-1 text-xs text-stone-600">
            run(s) sur 7 jours • {kpis.totalRunsLogged} journalisé(s)
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Signaux Growth &amp; Social
          </p>
          <p className="mt-2 text-3xl font-bold text-stone-900">
            {kpis.creativesCount + kpis.socialQueueCount + kpis.prospectsCount + kpis.opportunitiesCount}
          </p>
          <p className="mt-1 text-xs text-stone-600">
            {kpis.creativesCount} carrousels • {kpis.socialQueueCount} vidéos • {kpis.prospectsCount} prospects • {kpis.opportunitiesCount} Reddit
          </p>
        </div>
      </div>

      {/* Agents Grid */}
      <section className="mt-8 rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              Escouade d&apos;agents ({data.agents.length})
            </h2>
            <p className="text-xs text-stone-600">
              Copie la commande d&apos;un skill Antigravity ou surveille les compteurs de tes workflows n8n.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", `Tous (${data.agents.length})`],
                ["antigravity", `Antigravity (${antigravityCount})`],
                ["n8n", `n8n (${n8nCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAgentFilter(key)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                  agentFilter === key
                    ? "bg-stone-900 text-white"
                    : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredAgents.map((agent) => {
            const copyId = `agent-${agent.slug}`;
            const isCopied = copiedKey === copyId;
            return (
              <div
                key={agent.slug}
                className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-stone-50/60 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                        agent.source === "antigravity"
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-amber-100 text-amber-900"
                      )}
                    >
                      {agent.source === "antigravity" ? (
                        <Bot className="h-3 w-3" />
                      ) : (
                        <Workflow className="h-3 w-3" />
                      )}
                      {agent.source === "antigravity" ? "Antigravity" : "n8n"} • {agent.phase}
                    </span>

                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        agent.lastStatus === "success"
                          ? "bg-emerald-50 text-emerald-800"
                          : agent.lastStatus === "warning"
                            ? "bg-amber-50 text-amber-800"
                            : agent.lastStatus === "error"
                              ? "bg-rose-50 text-rose-800"
                              : "bg-stone-200 text-stone-600"
                      )}
                    >
                      {agent.lastStatus === "success"
                        ? "Actif"
                        : agent.lastStatus === "warning"
                          ? "Alerte"
                          : agent.lastStatus === "error"
                            ? "Erreur"
                            : "En attente"}
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-sm font-bold text-stone-900">
                    {agent.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    {agent.mission}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-stone-200 pt-3 text-[11px] text-stone-600">
                  <span>
                    {agent.runsCount}{" "}
                    {agent.source === "n8n" ? "item(s)" : "run(s)"} •{" "}
                    {formatDateTime(agent.lastRunAt)}
                  </span>

                  {agent.source === "antigravity" ? (
                    <button
                      type="button"
                      onClick={() => void handleCopy(copyId, agent.command)}
                      className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 font-semibold text-stone-800 hover:bg-stone-100"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-700" />
                          Copié
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="h-3 w-3" />
                          {agent.command}
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="font-mono text-[10px] text-stone-500">
                      {agent.workflowId ? `${agent.workflowId} • ` : ""}
                      {agent.command}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Backlog Editorial */}
      <section className="mt-8 rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              Backlog éditorial SEO / GEO ({filteredBacklog.length})
            </h2>
            <p className="text-xs text-stone-600">
              File de sujets alimentée au-delà des 30 guides initiaux. Copie le prompt pour lancer `/redaction-seo-geo`.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={backlogFilter}
              onChange={(e) =>
                setBacklogFilter(e.target.value as "all" | BacklogStatus)
              }
              className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
            >
              <option value="all">Tous statuts</option>
              <option value="proposed">Proposé (N1)</option>
              <option value="approved">Validé</option>
              <option value="idea">Idée</option>
              <option value="briefed">Briefé</option>
              <option value="draft">Brouillon</option>
              <option value="published">Publié</option>
              <option value="rejected">Rejeté</option>
              <option value="archived">Archivé</option>
            </select>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-full bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter un sujet
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddBacklog}
            className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <input
              type="text"
              placeholder="Titre de la page"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900"
              required
            />
            <input
              type="text"
              placeholder="Requête cible principale"
              value={newQuery}
              onChange={(e) => setNewQuery(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900"
              required
            />
            <div className="flex gap-2">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as PageType)}
                className="flex-1 rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-900"
              >
                <option value="guide-pratique">Guide pratique</option>
                <option value="modele-de-liste">Modèle de liste</option>
                <option value="comparatif-neutre">Comparatif neutre</option>
              </select>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as BacklogPriority)}
                className="w-20 rounded-xl border border-stone-300 bg-white px-2 py-2 text-xs text-stone-900"
              >
                <option value="P0">P0</option>
                <option value="P1">P1</option>
                <option value="P2">P2</option>
              </select>
            </div>
            <input
              type="text"
              placeholder="Événement (naissance, noel, anniversaire…)"
              value={newEvent}
              onChange={(e) => setNewEvent(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900"
            />
            <input
              type="text"
              placeholder="Marché (FR ou FR/CH/BE)"
              value={newMarket}
              onChange={(e) => setNewMarket(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900"
            />
            <input
              type="text"
              placeholder="Note brève (optionnel)"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900"
            />
            <div className="flex items-center justify-end gap-2 sm:col-span-2 lg:col-span-3">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submittingAdd}
                className="rounded-full bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {submittingAdd ? "Ajout…" : "Enregistrer"}
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                <th className="py-2.5 pr-3 font-semibold">Sujet &amp; Requête</th>
                <th className="py-2.5 px-3 font-semibold">Format / Marché</th>
                <th className="py-2.5 px-3 font-semibold">Priorité</th>
                <th className="py-2.5 px-3 font-semibold">Statut</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredBacklog.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-stone-500">
                    Aucun sujet dans ce filtre.
                  </td>
                </tr>
              ) : (
                filteredBacklog.map((item) => {
                  const copyId = `backlog-${item.id}`;
                  const isCopied = copiedKey === copyId;
                  return (
                    <tr key={item.id} className="align-top">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-stone-900">{item.title}</p>
                        <p className="mt-0.5 text-stone-500">
                          Requête : {item.target_query}
                        </p>
                        {item.notes && (
                          <p className="mt-1 text-[11px] text-stone-500">{item.notes}</p>
                        )}
                        {item.source_signal && (
                          <p className="mt-1 text-[11px] text-stone-500">
                            Signal :{" "}
                            {item.source_signal.startsWith("https://") ? (
                              <a
                                href={item.source_signal}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-900"
                              >
                                Source
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            ) : (
                              <span>{item.source_signal}</span>
                            )}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-stone-700">
                        <p>{PAGE_TYPE_LABELS[item.page_type] || item.page_type}</p>
                        <p className="mt-0.5 text-stone-500">
                          {item.event_type} • {item.market}
                        </p>
                        {item.target_route_type && (
                          <span
                            className={cn(
                              "mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold",
                              item.target_route_type === "nextjs_pillar"
                                ? "bg-emerald-50 text-emerald-900"
                                : "bg-stone-100 text-stone-700"
                            )}
                          >
                            {ROUTE_TYPE_LABELS[item.target_route_type] ||
                              item.target_route_type}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 font-semibold",
                            item.priority === "P0"
                              ? "bg-rose-100 text-rose-800"
                              : item.priority === "P1"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-stone-100 text-stone-700"
                          )}
                        >
                          {item.priority}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={item.status}
                          onChange={(e) =>
                            void handlePostAction({
                              action: "update_backlog_status",
                              id: item.id,
                              status: e.target.value,
                            })
                          }
                          className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-800"
                        >
                          {(Object.keys(STATUS_LABELS) as BacklogStatus[]).map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(copyId, buildRedactionPrompt(item))
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 font-semibold text-stone-800 hover:bg-stone-100"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-700" />
                              Prompt copié
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="h-3 w-3" />
                              Copier prompt
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Runs + Guide Health */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Runs */}
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-xs lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-lg font-bold text-stone-900">
              <Activity className="h-4 w-4 text-emerald-700" />
              Journal des exécutions
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={runSourceFilter}
                onChange={(e) =>
                  setRunSourceFilter(
                    e.target.value as "all" | "n8n" | "antigravity" | "script"
                  )
                }
                className="rounded-full border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-700"
              >
                <option value="all">Toutes sources</option>
                <option value="n8n">n8n</option>
                <option value="antigravity">antigravity</option>
                <option value="script">script</option>
              </select>
              <select
                value={runAgentFilter}
                onChange={(e) => setRunAgentFilter(e.target.value)}
                className="rounded-full border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-700"
              >
                <option value="all">Tous agents</option>
                {uniqueRunSlugs.map((slug) => (
                  <option key={slug} value={slug}>
                    {slug}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {filteredRuns.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-stone-200 p-6 text-center text-xs text-stone-500">
                Aucun run journalisé pour le moment. Clique sur « Lancer un audit SEO ».
              </p>
            ) : (
              filteredRuns.slice(0, 20).map((run) => (
                <div
                  key={run.id}
                  className="rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
                      {run.status === "success" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <AlertTriangle
                          className={cn(
                            "h-3.5 w-3.5",
                            run.status === "error"
                              ? "text-rose-700"
                              : "text-amber-700"
                          )}
                        />
                      )}
                      {run.agent_slug}
                      <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-medium text-stone-700">
                        {run.agent_source}
                      </span>
                    </span>
                    <span className="text-[11px] text-stone-500">
                      {formatDateTime(run.created_at)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-stone-700">{run.summary}</p>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Guide Health */}
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-xs lg:col-span-6">
          <h2 className="text-lg font-bold text-stone-900">
            Santé des guides publiés ({guideHealth.publishedCount})
          </h2>
          <p className="mt-1 text-xs text-stone-600">
            {guideHealth.missingProductLinks} lien(s) manquant(s) • {guideHealth.missingImages} image(s) manquante(s) • {guideHealth.staleGuides} guide(s) &gt; 60 j • {guideHealth.metaOutOfRange} méta hors plage • {guideHealth.titleTooLong} titre(s) long(s).
          </p>

          <div className="mt-4 space-y-2.5">
            {guideHealth.flaggedGuides.length === 0 ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center text-xs font-medium text-emerald-900">
                Tous les guides publiés sont propres (liens, images, méta et fraîcheur).
              </div>
            ) : (
              guideHealth.flaggedGuides.map((guide) => (
                <div
                  key={guide.id}
                  className="flex flex-col gap-1.5 rounded-2xl border border-stone-200 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-stone-900">
                      {guide.title}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {guide.issues.map((issue) => (
                        <span
                          key={issue}
                          className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                        >
                          {issue}
                        </span>
                      ))}
                    </div>
                  </div>
                  <Link
                    href={`/idees-cadeaux/${guide.slug}`}
                    target="_blank"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Voir
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
