import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ analysisId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { analysisId } = await context.params;
  const { data: record, error } = await supabase.from("pdf_analysis_records").select(
    "id,status,source_file_name,file_size_bytes,page_count,processed_pages,scanned_pages,failed_pages,processing_mode,ocr_languages,visual_pages,visual_analysis_metadata,processing_duration_ms,error_message,extraction_metadata,cancel_requested,created_at,updated_at,completed_at"
  ).eq("id", analysisId).eq("owner_id", user.id).maybeSingle();
  if (error || !record) return NextResponse.json({ error: "Analysis job was not found." }, { status: 404 });
  const { data: pages, error: pagesError } = await supabase.from("pdf_analysis_pages")
    .select("page_number,classification,extracted_text,ocr_status,visual_status,visual_text,error_message")
    .eq("analysis_id", analysisId).eq("owner_id", user.id).order("page_number");
  if (pagesError) return NextResponse.json({ error: "Analysis page results are temporarily unavailable." }, { status: 503 });
  return NextResponse.json({ success: true, record, pages: pages || [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { analysisId } = await context.params;
  const { data: record } = await supabase.from("pdf_analysis_records").select("id,status")
    .eq("id", analysisId).eq("owner_id", user.id).maybeSingle();
  if (!record) return NextResponse.json({ error: "Analysis job was not found." }, { status: 404 });
  if (record.status === "completed" || record.status === "failed" || record.status === "cancelled") {
    return NextResponse.json({ error: "This analysis job is no longer running." }, { status: 409 });
  }
  const nextStatus = record.status === "queued" ? "cancelled" : record.status;
  const { error } = await supabase.from("pdf_analysis_records").update({
    status: nextStatus,
    cancel_requested: true,
    updated_at: new Date().toISOString(),
  }).eq("id", analysisId).eq("owner_id", user.id);
  if (error) return NextResponse.json({ error: "The analysis could not be cancelled." }, { status: 500 });
  return NextResponse.json({ success: true, status: nextStatus === "cancelled" ? "cancelled" : "cancelling" });
}
