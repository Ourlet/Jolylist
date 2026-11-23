import { jsonUtf8 } from "@/lib/utils";

const GONE_RESPONSE = {
  ok: false,
  code: "DEPRECATED_V1",
  error:
    "La validation d'achat conciergerie V1 est désactivée : les proches achètent désormais directement chez les marchands.",
};

export async function POST() {
  return jsonUtf8(GONE_RESPONSE, 410);
}
