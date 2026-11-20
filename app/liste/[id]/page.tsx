import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { GuestListClient } from "@/components/GuestListClient";
import { DEMO_LIST_SLUGS } from "@/lib/auth-helpers";
import { getDemoListById, type GiftList } from "@/lib/mock-data";
import { fetchPublicGiftListBySlug } from "@/lib/supabase";

function redactGuestList(list: GiftList): GiftList {
  return {
    ...list,
    contributions: list.contributions.map((c, idx) => ({
      id: `anon-${idx}`,
      giftId: c.giftId,
      guestName: "",
      amount: 0,
      message: "",
      createdAtLabel: "",
      paymentMethod: "Carte Bancaire" as const,
    })),
  };
}

function buildListShareMetadata(params: {
  slug: string;
  title: string;
  description: string;
  noIndex: boolean;
}): Metadata {
  const encodedSlug = encodeURIComponent(params.slug);
  const ogImageUrl = `/api/og/liste/${encodedSlug}`;
  const fullTitle = `${params.title} — Cagnotte CadeauBot`;

  return {
    title: fullTitle,
    description: params.description,
    ...(params.noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: "website",
      locale: "fr_FR",
      siteName: "CadeauBot",
      title: fullTitle,
      description: params.description,
      url: `/liste/${encodedSlug}`,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: params.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: params.description,
      images: [ogImageUrl],
    },
  };
}

export async function generateMetadata({
  params,
}: PageProps<"/liste/[id]">): Promise<Metadata> {
  const { id } = await params;

  if (DEMO_LIST_SLUGS.has(id.toLowerCase())) {
    const demo = getDemoListById(id);
    return buildListShareMetadata({
      slug: id,
      title: demo.title,
      description: `Exemple interactif CadeauBot : ${demo.gifts.length} cadeaux pour ${demo.childName} (${demo.occasion}). Participez sans compte via Stripe.`,
      noIndex: false,
    });
  }

  await connection();
  const realList = await fetchPublicGiftListBySlug(id);

  if (!realList) {
    return {
      title: "Cagnotte introuvable — CadeauBot",
      robots: { index: false, follow: false },
    };
  }

  return buildListShareMetadata({
    slug: realList.slug,
    title: realList.title,
    description: `Participez librement aux ${realList.gifts.length} cadeaux choisis pour ${realList.childName} (${realList.occasion}). Paiement 100 % sécurisé via Stripe, sans compte requis.`,
    noIndex: true,
  });
}

export function generateStaticParams() {
  return [
    { id: "demo" },
    { id: "leo-7ans" },
    { id: "leo-7-ans" },
    { id: "maya-4-ans" },
  ];
}

async function GuestListLoader({ params }: Pick<PageProps<"/liste/[id]">, "params">) {
  const { id } = await params;

  if (DEMO_LIST_SLUGS.has(id.toLowerCase())) {
    return (
      <GuestListClient
        initialList={redactGuestList(getDemoListById(id))}
        isSupabaseList={false}
      />
    );
  }

  await connection();
  const realList = await fetchPublicGiftListBySlug(id);

  if (realList) {
    return (
      <GuestListClient
        initialList={redactGuestList(realList)}
        isSupabaseList={true}
      />
    );
  }

  notFound();
}

export default function ListeInvitesPage(props: PageProps<"/liste/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-muted">
          Chargement de la cagnotte CadeauBot...
        </div>
      }
    >
      <GuestListLoader params={props.params} />
    </Suspense>
  );
}
