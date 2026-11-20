import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (
    !supabaseUrl ||
    !supabaseKey ||
    supabaseUrl.includes("votre-projet") ||
    supabaseKey.includes("votre-cle")
  ) {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        error: "Variables Supabase absentes dans .env.local",
      },
      { status: 503 }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const { data, count, error } = await supabase
    .from("curated_catalog")
    .select("slug, title, merchant, price_cents", { count: "exact" })
    .eq("is_active", true)
    .limit(5);

  if (error) {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        projectUrl: supabaseUrl,
        error: error.message,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    connected: true,
    projectUrl: supabaseUrl,
    curatedCatalogCount: count ?? data?.length ?? 0,
    sample: data ?? [],
  });
}
