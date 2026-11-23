import { jsonUtf8 } from "@/lib/utils";

/**
 * Route héritée V1 (contributions cagnotte) : définitivement désactivée suite au pivot V2.
 * Utiliser `/api/reservations` pour réserver un cadeau ou `/api/stripe/checkout` pour
 * le Pass Liste Magique (6,90 €) et les pourboires facultatifs.
 */
export async function POST() {
  return jsonUtf8(
    {
      ok: false,
      code: "GONE",
      error:
        "Les contributions cagnotte V1 sont désactivées : utilisez /api/reservations ou /api/stripe/checkout.",
    },
    410
  );
}
