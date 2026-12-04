
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
  }
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return NextResponse.json({
      success: false,
      message: "Supabase credentials are missing.",
    }, { status: 500 });
  }

  try {
    const response = await fetch(`${url}/auth/v1/settings`, {
      method: "GET",
      headers: {
        apikey: key,
      },
      cache: "no-store",
    });

    const details = await response.text();

    return NextResponse.json({
      success: response.ok,
      message: response.ok
        ? "EDUSPHERE successfully reached Supabase Auth!"
        : "Supabase connection test failed.",
      status: response.status,
      details: response.ok ? undefined : details,
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      message: error instanceof Error
        ? error.message
        : "Connection failed.",
    }, { status: 500 });
  }
}
