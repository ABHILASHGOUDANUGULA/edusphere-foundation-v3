import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSubjectDatabaseRow } from "@/lib/academic-catalog";
import type { AcademicClass, Chapter, GeneratedResource, GenerationJob, Subject } from "@/types";

export async function getAcademicClasses(): Promise<AcademicClass[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("academic_classes")
    .select("id,name,sort_order,created_at")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`Unable to load classes: ${error.message}`);
  return (data ?? []) as AcademicClass[];
}

export async function getSubjectsForClass(classId: string): Promise<Subject[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("subjects")
    .select("id,class_id,subjects,created_at")
    .eq("class_id", classId)
    .order("subjects");
  if (error) throw new Error(`Unable to load subjects: ${error.message}`);
  return (data ?? []).map(mapSubjectDatabaseRow);
}

export async function getOwnedChapters(): Promise<Chapter[]> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Authentication required.");
  const { data, error } = await supabase
    .from("chapters")
    .select("*")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`Unable to load chapters: ${error.message}`);
  return (data ?? []) as Chapter[];
}

export async function getChapterResources(chapterId: string): Promise<GeneratedResource[]> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Authentication required.");
  const { data, error } = await supabase
    .from("generated_resources")
    .select("*")
    .eq("chapter_id", chapterId)
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Unable to load resources: ${error.message}`);
  return (data ?? []) as GeneratedResource[];
}

export async function getChapterJobs(chapterId: string): Promise<GenerationJob[]> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Authentication required.");
  const { data, error } = await supabase
    .from("generation_jobs")
    .select("*")
    .eq("chapter_id", chapterId)
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Unable to load generation jobs: ${error.message}`);
  return (data ?? []) as GenerationJob[];
}
