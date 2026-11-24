import { requireAdminFromRequest } from "@/lib/admin-auth";
import { normalizePremiumTier, type PaidPremiumTier } from "@/lib/payment-direct";
import { jsonUtf8 } from "@/lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;

type ResolvedPassTier = PaidPremiumTier | "legacy" | "guest_tip";

function resolveSaleTier(params: {
  saleType: string;
  amountCents: number;
  listTier?: string | null;
}): ResolvedPassTier {
  if (params.saleType !== "list_pass") return "guest_tip";
  if (params.amountCents === 490) return "radar_pack";
  if (params.amountCents === 790) return "event_pack";
  if (params.amountCents === 990) return "full_pack";
  if (
    params.listTier === "radar_pack" ||
    params.listTier === "event_pack" ||
    params.listTier === "full_pack"
  ) {
    return params.listTier;
  }
  return "legacy";
}

/**
 * Agrège toutes les données analytiques V2 du Back-Office `/admin` :
 * - Ventes numériques Stripe (`digital_sales` par tier : Radar IA, Pack Fête, Pack Complet)
 * - Clics sortants affiliés (`outbound_clicks` invités vs parents) & participations directes (`gift_participations`)
 * - Centre d'audit des notifications e-mail (`notification_events`)
 */
export async function GET(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonUtf8(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  const { supabaseAdmin } = admin;
  const isLiveStripe =
    process.env.STRIPE_SECRET_KEY?.trim().startsWith("sk_live_") ?? false;
  const stripeDashboardBaseUrl = isLiveStripe
    ? "https://dashboard.stripe.com"
    : "https://dashboard.stripe.com/test";

  const [
    salesRes,
    clicksInitialRes,
    listsInitialRes,
    giftsRes,
    reservationsRes,
    participationsRes,
    profilesRes,
    notificationsRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("digital_sales")
      .select(
        "id, sale_type, parent_id, list_id, gift_id, amount_cents, currency, stripe_session_id, stripe_payment_intent_id, stripe_fee_cents, net_cents, status, waived_withdrawal_right, created_at, refunded_at"
      )
      .order("created_at", { ascending: false })
      .limit(300),
    supabaseAdmin
      .from("outbound_clicks")
      .select(
        "id, list_id, gift_id, actor_role, merchant, target_url, affiliate_network, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(1000),
    supabaseAdmin
      .from("lists")
      .select("id, slug, title, parent_id, status, is_premium, premium_tier, created_at")
      .order("created_at", { ascending: false }),
    supabaseAdmin.from("gifts").select("id, list_id, title, status"),
    supabaseAdmin
      .from("gift_reservations")
      .select("id, list_id, gift_id, status, created_at"),
    supabaseAdmin
      .from("gift_participations")
      .select("id, list_id, gift_id, participation_type, amount_cents, payment_method, status, created_at")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabaseAdmin.from("profiles").select("id, email, full_name"),
    supabaseAdmin
      .from("notification_events")
      .select(
        "id, created_at, event_type, recipient_role, recipient_email, subject, list_id, gift_id, provider, status, error_message, acknowledged_at, metadata"
      )
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  // Fallbacks gracieux si une colonne/table V2 n'a pas encore été appliquée
  let clicksData = clicksInitialRes.data as
    | Array<{
        id: string;
        list_id: string | null;
        gift_id: string | null;
        actor_role?: string | null;
        merchant: string;
        target_url: string;
        affiliate_network: string | null;
        created_at: string;
      }>
    | null;
  let clicksError = clicksInitialRes.error;
  if (clicksError && /actor_role|column/i.test(clicksError.message)) {
    const fallbackClicks = await supabaseAdmin
      .from("outbound_clicks")
      .select("id, list_id, gift_id, merchant, target_url, affiliate_network, created_at")
      .order("created_at", { ascending: false })
      .limit(1000);
    clicksData = fallbackClicks.data as typeof clicksData;
    clicksError = fallbackClicks.error;
  }

  let listsData = listsInitialRes.data as
    | Array<{
        id: string;
        slug: string;
        title: string;
        parent_id: string | null;
        status: string;
        is_premium: boolean;
        premium_tier?: string | null;
      }>
    | null;
  let listsError = listsInitialRes.error;
  if (listsError && /premium_tier|column/i.test(listsError.message)) {
    const fallbackLists = await supabaseAdmin
      .from("lists")
      .select("id, slug, title, parent_id, status, is_premium, created_at")
      .order("created_at", { ascending: false });
    listsData = fallbackLists.data as typeof listsData;
    listsError = fallbackLists.error;
  }

  if (salesRes.error || clicksError || listsError) {
    return jsonUtf8(
      {
        ok: false,
        error:
          salesRes.error?.message ||
          clicksError?.message ||
          listsError?.message ||
          "Erreur lors du chargement du back-office.",
      },
      500
    );
  }

  const profileById = new Map<
    string,
    { email: string | null; full_name: string | null }
  >();
  for (const p of profilesRes.data ?? []) {
    profileById.set(String(p.id), {
      email: (p.email as string | null) ?? null,
      full_name: (p.full_name as string | null) ?? null,
    });
  }

  const listById = new Map<
    string,
    {
      id: string;
      slug: string;
      title: string;
      parent_id: string | null;
      status: string;
      is_premium: boolean;
      premium_tier: "free" | "radar_pack" | "event_pack" | "full_pack";
    }
  >();
  const listsByTier = {
    free: 0,
    radar_pack: 0,
    event_pack: 0,
    full_pack: 0,
  };

  for (const l of listsData ?? []) {
    const tier = normalizePremiumTier(l.premium_tier, Boolean(l.is_premium));
    listsByTier[tier] += 1;
    listById.set(String(l.id), {
      id: String(l.id),
      slug: String(l.slug ?? ""),
      title: String(l.title ?? ""),
      parent_id: (l.parent_id as string | null) ?? null,
      status: String(l.status ?? "active"),
      is_premium: tier !== "free",
      premium_tier: tier,
    });
  }

  const giftById = new Map<string, { id: string; title: string; status: string }>();
  for (const g of giftsRes.data ?? []) {
    giftById.set(String(g.id), {
      id: String(g.id),
      title: String(g.title ?? ""),
      status: String(g.status ?? "available"),
    });
  }

  // 1. Agrégation Revenus & Pass par Tier (`digital_sales`)
  const salesRows = salesRes.data ?? [];
  let passSalesCount = 0;
  let passRevenueCents = 0;
  let tipSalesCount = 0;
  let tipRevenueCents = 0;
  let stripeFeesCents = 0;
  let netSettledCents = 0;
  let settledSalesCount = 0;
  let refundedCount = 0;
  let disputedCount = 0;

  const tierBreakdown: Record<
    "radar_pack" | "event_pack" | "full_pack" | "legacy",
    { count: number; revenueCents: number }
  > = {
    radar_pack: { count: 0, revenueCents: 0 },
    event_pack: { count: 0, revenueCents: 0 },
    full_pack: { count: 0, revenueCents: 0 },
    legacy: { count: 0, revenueCents: 0 },
  };

  const sales = salesRows.map((row) => {
    const amountCents = Number(row.amount_cents ?? 0);
    const feeCents =
      row.stripe_fee_cents != null ? Number(row.stripe_fee_cents) : null;
    const netCents = row.net_cents != null ? Number(row.net_cents) : null;
    const status = String(row.status ?? "paid");
    const saleType = String(row.sale_type ?? "list_pass");
    const listMeta = row.list_id ? listById.get(String(row.list_id)) ?? null : null;
    const resolvedTier = resolveSaleTier({
      saleType,
      amountCents,
      listTier: listMeta?.premium_tier ?? null,
    });

    if (status === "paid") {
      if (saleType === "list_pass") {
        passSalesCount += 1;
        passRevenueCents += amountCents;
        if (resolvedTier !== "guest_tip") {
          tierBreakdown[resolvedTier].count += 1;
          tierBreakdown[resolvedTier].revenueCents += amountCents;
        }
      } else {
        tipSalesCount += 1;
        tipRevenueCents += amountCents;
      }
      if (feeCents != null) stripeFeesCents += feeCents;
      if (netCents != null) {
        netSettledCents += netCents;
        settledSalesCount += 1;
      }
    } else if (status === "refunded") {
      refundedCount += 1;
    } else if (status === "disputed") {
      disputedCount += 1;
    }

    const parentMeta = row.parent_id
      ? profileById.get(String(row.parent_id)) ?? null
      : null;
    const giftMeta = row.gift_id ? giftById.get(String(row.gift_id)) ?? null : null;

    return {
      ...row,
      resolved_tier: resolvedTier,
      parent_email: parentMeta?.email ?? null,
      parent_name: parentMeta?.full_name ?? null,
      list_slug: listMeta?.slug ?? null,
      list_title: listMeta?.title ?? null,
      gift_title: giftMeta?.title ?? null,
    };
  });

  const allLists = Array.from(listById.values());
  const totalListsCount = allLists.length;
  const premiumListsCount = allLists.filter((l) => l.is_premium).length;
  const conversionRatePct =
    totalListsCount > 0
      ? Math.round((premiumListsCount / totalListsCount) * 1000) / 10
      : 0;

  // 2. Agrégation Affiliation (`outbound_clicks` invités vs parents) & Participations directes
  const nowMs = Date.now();
  const cutoff7d = nowMs - 7 * DAY_MS;
  const cutoff30d = nowMs - 30 * DAY_MS;

  const clickRows = clicksData ?? [];
  let clicks7d = 0;
  let clicks30d = 0;
  let guestClicks = 0;
  let parentClicks = 0;

  const byMerchant = new Map<
    string,
    {
      merchant: string;
      total: number;
      clicks7d: number;
      clicks30d: number;
      guestClicks: number;
      parentClicks: number;
    }
  >();
  const byNetwork = new Map<
    string,
    { network: string; total: number; clicks7d: number; clicks30d: number }
  >();

  for (const c of clickRows) {
    const ts = new Date(String(c.created_at ?? 0)).getTime();
    const in7d = Number.isFinite(ts) && ts >= cutoff7d;
    const in30d = Number.isFinite(ts) && ts >= cutoff30d;
    const role: "guest" | "parent" =
      c.actor_role === "parent" ? "parent" : "guest";
    if (in7d) clicks7d += 1;
    if (in30d) clicks30d += 1;
    if (role === "parent") parentClicks += 1;
    else guestClicks += 1;

    const merchant = String(c.merchant || "Inconnu");
    const mEntry = byMerchant.get(merchant) ?? {
      merchant,
      total: 0,
      clicks7d: 0,
      clicks30d: 0,
      guestClicks: 0,
      parentClicks: 0,
    };
    mEntry.total += 1;
    if (in7d) mEntry.clicks7d += 1;
    if (in30d) mEntry.clicks30d += 1;
    if (role === "parent") mEntry.parentClicks += 1;
    else mEntry.guestClicks += 1;
    byMerchant.set(merchant, mEntry);

    const network = String(c.affiliate_network || "direct");
    const nEntry = byNetwork.get(network) ?? {
      network,
      total: 0,
      clicks7d: 0,
      clicks30d: 0,
    };
    nEntry.total += 1;
    if (in7d) nEntry.clicks7d += 1;
    if (in30d) nEntry.clicks30d += 1;
    byNetwork.set(network, nEntry);
  }

  const allGifts = giftsRes.data ?? [];
  const totalGiftsCount = allGifts.length;
  const takenGiftsCount = allGifts.filter(
    (g) =>
      g.status === "reserved" ||
      g.status === "purchased" ||
      g.status === "funded" ||
      g.status === "funding"
  ).length;
  const legacyReservationsCount = (reservationsRes.data ?? []).filter(
    (r) => r.status === "reserved" || r.status === "purchased"
  ).length;

  const participationRows = participationsRes.error
    ? []
    : (participationsRes.data ?? []);
  const activeParticipations = participationRows.filter(
    (p) => p.status !== "cancelled"
  );
  const fullReservationsV2Count = activeParticipations.filter(
    (p) => p.participation_type === "full_reservation"
  ).length;
  const partialPledges = activeParticipations.filter(
    (p) => p.participation_type === "partial_pledge"
  );
  const partialPledgesCount = partialPledges.length;
  const confirmedParticipationsCount = activeParticipations.filter(
    (p) => p.status === "confirmed_by_parent" || p.status === "purchased"
  ).length;
  const directPledgedVolumeCents = partialPledges.reduce(
    (sum, p) => sum + Number(p.amount_cents ?? 0),
    0
  );
  const directConfirmedVolumeCents = partialPledges
    .filter((p) => p.status === "confirmed_by_parent" || p.status === "purchased")
    .reduce((sum, p) => sum + Number(p.amount_cents ?? 0), 0);

  const activeReservationsCount = legacyReservationsCount + fullReservationsV2Count;
  const reservationRatePct =
    totalGiftsCount > 0
      ? Math.round((takenGiftsCount / totalGiftsCount) * 1000) / 10
      : 0;

  const clicks = clickRows.slice(0, 200).map((c) => {
    const listMeta = c.list_id ? listById.get(String(c.list_id)) ?? null : null;
    const giftMeta = c.gift_id ? giftById.get(String(c.gift_id)) ?? null : null;
    return {
      ...c,
      actor_role: c.actor_role === "parent" ? "parent" : "guest",
      list_slug: listMeta?.slug ?? null,
      list_title: listMeta?.title ?? null,
      gift_title: giftMeta?.title ?? null,
    };
  });

  const clients = Array.from(profileById.entries()).map(([id, meta]) => ({
    id,
    email: meta.email,
    full_name: meta.full_name,
  }));

  return jsonUtf8({
    ok: true,
    adminEmail: admin.email,
    stripeDashboardBaseUrl,
    revenueSummary: {
      passSalesCount,
      passRevenueCents,
      tipSalesCount,
      tipRevenueCents,
      grossRevenueCents: passRevenueCents + tipRevenueCents,
      stripeFeesCents,
      netSettledCents,
      settledSalesCount,
      refundedCount,
      disputedCount,
      totalListsCount,
      premiumListsCount,
      conversionRatePct,
      tierBreakdown,
      listsByTier,
    },
    sales,
    affiliationSummary: {
      totalClicks: clickRows.length,
      clicks7d,
      clicks30d,
      guestClicks,
      parentClicks,
      totalGiftsCount,
      takenGiftsCount,
      activeReservationsCount,
      fullReservationsCount: activeReservationsCount,
      partialPledgesCount,
      confirmedParticipationsCount,
      directPledgedVolumeCents,
      directConfirmedVolumeCents,
      reservationRatePct,
    },
    merchantBreakdown: Array.from(byMerchant.values()).sort(
      (a, b) => b.total - a.total
    ),
    networkBreakdown: Array.from(byNetwork.values()).sort(
      (a, b) => b.total - a.total
    ),
    clicks,
    clients,
    lists: allLists,
    notifications: notificationsRes.data ?? [],
  });
}
