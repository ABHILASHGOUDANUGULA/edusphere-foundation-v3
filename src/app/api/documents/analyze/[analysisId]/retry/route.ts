import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ analysisId: string }> };

export async function POST(_request: Request, context: RouteContext) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { analysisId } = await context.params;
  const { data: record } = await supabase.from("pdf_analysis_records").select("id,status,chapter_id,failed_pages,visual_analysis_metadata")
    .eq("id", analysisId).eq("owner_id", user.id).maybeSingle();
  if (!record) return NextResponse.json({ error: "Analysis job was not found." }, { status: 404 });
  const failedVisualPages = Array.isArray(record.visual_analysis_metadata?.failed_pages) ? record.visual_analysis_metadata.failed_pages.length : 0;
  if (record.status !== "failed" && record.status !== "cancelled" && !(record.status === "completed" && (record.failed_pages > 0 || failedVisualPages > 0))) {
    return NextResponse.json({ error: "This analysis has no failed pages to retry." }, { status: 409 });
  }
  const { error } = await supabase.from("pdf_analysis_records").update({
    status: "queued",
    cancel_requested: false,
    error_message: null,
    started_at: null,
    completed_at: null,
    lease_expires_at: null,
    updated_at: new Date().toISOString(),
  }).eq("id", analysisId).eq("owner_id", user.id);
  if (error) return NextResponse.json({ error: "The analysis could not be retried." }, { status: 500 });
  if (record.chapter_id) await supabase.from("chapters").update({ processing_status: "pending" })
    .eq("id", record.chapter_id).eq("owner_id", user.id);
  return NextResponse.json({ success: true, status: "queued" }, { status: 202 });
}
