import { jsonUtf8 } from "@/lib/utils";

const GONE_RESPONSE = {
  ok: false,
  code: "DEPRECATED_V1",
  error: "Cette ancienne fonctionnalité n'est plus active sur Jolylist.",
};

export async function POST() {
  return jsonUtf8(GONE_RESPONSE, 410);
}

export async function GET() {
  return jsonUtf8(GONE_RESPONSE, 410);
}
