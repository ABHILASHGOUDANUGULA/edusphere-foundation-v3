import type { SupabaseClient } from "@supabase/supabase-js";

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export async function savePowerPointArtifact(input: {
  supabase: SupabaseClient;
  ownerId: string;
  chapterId: string;
  draftId: string;
  title: string;
  content: string;
  curriculum: string;
  grade: string;
  subject: string;
  chapter: string;
}) {
  const response = await fetch("/api/artifacts/presentation", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: input.title, content: input.content, curriculum: input.curriculum, grade: input.grade, subject: input.subject, chapter: input.chapter }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "PowerPoint export failed.");
  }
  const file = await response.blob();
  const safeName = input.title.replace(/[^a-zA-Z0-9-_ ]/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "chapter-presentation";
  const fileName = `${safeName}.pptx`;
  const storagePath = `${input.ownerId}/${input.chapterId}/${input.draftId}.pptx`;
  const { error: uploadError } = await input.supabase.storage.from("chapter-resources").upload(storagePath, file, {
    contentType: PPTX_MIME, upsert: true,
  });
  if (uploadError) throw new Error(`PowerPoint was created but could not be saved: ${uploadError.message}`);
  const { error: rowError } = await input.supabase.from("chapter_resource_artifacts").upsert({
    owner_id: input.ownerId, chapter_id: input.chapterId, draft_id: input.draftId,
    resource_type: "Presentation", file_name: fileName, mime_type: PPTX_MIME,
    storage_path: storagePath, file_size: file.size,
  }, { onConflict: "storage_path" });
  if (rowError) {
    await input.supabase.storage.from("chapter-resources").remove([storagePath]);
    throw new Error(`PowerPoint was created but the chapter link could not be saved: ${rowError.message}`);
  }
  return { fileName, storagePath, fileSize: file.size };
}
