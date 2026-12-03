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
        "Cette ancienne méthode de participation n'est plus active.",
    },
    410
  );
}
