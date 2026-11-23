import { jsonUtf8 } from "@/lib/utils";

const GONE_RESPONSE = {
  ok: false,
  code: "DEPRECATED_V1",
  error:
    "Les bonus de cagnotte V1 ont été désactivés suite au pivot V2.",
};

export async function POST() {
  return jsonUtf8(GONE_RESPONSE, 410);
}
