import { jsonUtf8 } from "@/lib/utils";

const GONE_RESPONSE = {
  ok: false,
  code: "DEPRECATED_V1",
  error:
    "La réallocation de fonds V1 est désactivée : utilisez la libération ou réorganisation des réservations.",
};

export async function POST() {
  return jsonUtf8(GONE_RESPONSE, 410);
}
