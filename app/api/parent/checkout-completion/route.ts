import { jsonUtf8 } from "@/lib/utils";

const GONE_RESPONSE = {
  ok: false,
  code: "DEPRECATED_V1",
  error:
    "Cette route de paiement conciergerie V1 a été désactivée suite au pivot V2 (Pass Liste Magique uniquement).",
};

export async function POST() {
  return jsonUtf8(GONE_RESPONSE, 410);
}

export async function GET() {
  return jsonUtf8(GONE_RESPONSE, 410);
}
