import { jsonUtf8 } from "@/lib/utils";

const GONE_RESPONSE = {
  ok: false,
  code: "DEPRECATED_V1",
  error:
    "Le traitement manuel des commandes marchands V1 a été désactivé suite au pivot V2.",
};

export async function POST() {
  return jsonUtf8(GONE_RESPONSE, 410);
}
