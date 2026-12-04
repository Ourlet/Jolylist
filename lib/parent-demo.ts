import { DEMO_AGENT_LOGS, DEMO_LISTS } from "@/lib/mock-data";
import type {
  SupabaseGiftItem,
  SupabaseParentList,
  SupabaseParticipationItem,
} from "@/lib/supabase";

/**
 * Construit la liste de démonstration interactive côté Parent (Hub `/dashboard` et `/dashboard/liste/demo`).
 */
export function buildDemoParentList(): SupabaseParentList {
  const demo = DEMO_LISTS.demo;

  const demoParticipations: SupabaseParticipationItem[] = [
    {
      id: "demo-part-telescope",
      listId: demo.id,
      giftId: "gift-telescope-junior",
      participationType: "partial_pledge",
      guestName: "Tonton Marc",
      guestEmail: null,
      guestMessage: "Pour l'observation de la Lune !",
      amountCents: 4500,
      amountEuros: 45,
      paymentMethod: "bank_transfer",
      paymentReference: "JL-DEMO45",
      status: "pledged",
      thankYouSentAt: null,
      createdAtLabel: "Hier",
    },
  ];

  const gifts: SupabaseGiftItem[] = demo.gifts.map((gift, index) => {
    const status: SupabaseGiftItem["status"] =
      gift.status === "funding" ||
      gift.status === "reserved" ||
      gift.status === "funded" ||
      gift.status === "purchased"
        ? gift.status
        : "available";

    const reservation =
      status === "reserved"
        ? {
            id: `demo-res-${gift.id}`,
            giftId: gift.id,
            guestName: "Tonton Marc",
            guestMessage: "En avant petit astronaute !",
            selectedMerchant:
              gift.comparedOffers?.[0]?.merchant ?? gift.merchant,
            status: "reserved" as const,
            createdAtLabel: "Hier",
          }
        : status === "purchased"
          ? {
              id: `demo-res-${gift.id}`,
              giftId: gift.id,
              guestName: "Mamie Françoise",
              guestMessage: "Joyeux anniversaire Léo ✨",
              selectedMerchant:
                gift.comparedOffers?.[0]?.merchant ?? gift.merchant,
              status: "purchased" as const,
              createdAtLabel: "Il y a 2 jours",
            }
          : null;

    const giftParticipations = demoParticipations.filter(
      (p) => p.giftId === gift.id
    );
    const fundedEuros =
      status === "purchased" || status === "funded"
        ? gift.price
        : status === "funding"
          ? gift.fundedAmount
          : 0;

    return {
      id: gift.id,
      position: index,
      source: "ai_curated" as const,
      title: gift.title,
      category: gift.category,
      price: gift.price,
      fundedEuros,
      merchant: gift.merchant,
      externalUrl: gift.externalUrl ?? null,
      imageUrl: gift.imageUrl,
      whyIdeal: gift.whyIdeal,
      status,
      comparedOffers: gift.comparedOffers ?? [],
      offersUpdatedAt: gift.offersUpdatedAt ?? null,
      bestPriceEuros: gift.bestPriceEuros ?? null,
      reservation,
      participations: giftParticipations,
    };
  });

  const reservations = gifts
    .map((g) => g.reservation)
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  return {
    id: demo.id,
    slug: "demo",
    title: demo.title,
    childName: demo.childName,
    childAge: demo.childAge,
    childGender: "Garçon",
    childPassions: ["Espace", "Dinosaures"],
    aiDescription: null,
    occasion: demo.occasion,
    eventDate: demo.eventDateLabel,
    status: "active",
    isPremium: Boolean(demo.isPremium),
    premiumTier: demo.isPremium ? "full_pack" : "free",
    premiumUnlockedAt: null,
    aiGenerationsUsed: 1,
    partialFundingEnabled: Boolean(demo.partialFundingEnabled),
    paymentBeneficiary: "Camille Martin (Démo)",
    paymentIban: "FR7630006000011234567890189",
    paymentBic: "AGRIFRPPXXX",
    paymentTwintPhone: "+41 79 000 00 00",
    paymentWeroContact: "+33 6 00 00 00 00",
    externalPotUrl: demo.externalPotUrl ?? null,
    externalPotLabel: demo.externalPotLabel ?? null,
    shareShippingOnReserve: Boolean(demo.shareShippingOnReserve),
    themePreset: demo.themePreset ?? "classic",
    themeStyle: demo.themeStyle ?? "sage",
    welcomeMessage: demo.welcomeMessage ?? null,
    coverImageUrl: demo.coverImageUrl ?? null,
    eventTime: demo.eventTime ?? "14h30",
    eventLocation: demo.eventLocation ?? "Lyon",
    rsvpEnabled: Boolean(demo.rsvpEnabled),
    invitationText: null,
    giftsCount: gifts.length,
    gifts,
    reservations,
    participations: demoParticipations,
    agentLogs: DEMO_AGENT_LOGS,
  };
}
