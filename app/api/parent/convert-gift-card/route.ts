import { jsonUtf8 } from "@/lib/utils";

const GONE_RESPONSE = {
  ok: false,
  code: "DEPRECATED_V1",
  error:
    "La conversion en carte-cadeau conciergerie V1 a été désactivée suite au pivot V2.",
};

export async function POST() {
  return jsonUtf8(GONE_RESPONSE, 410);
}
