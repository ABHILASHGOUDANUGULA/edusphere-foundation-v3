/**
 * EDUSPHERE domain types.
 * IDs are UUIDs from Supabase. Keep these names aligned with the live schema.
 */

export type UUID = string;
export type Visibility = "public" | "community" | "private" | "restricted";
export type ResourceStatus = "draft" | "review" | "published" | "archived";
export type JobStatus = "queued" | "processing" | "completed" | "failed" | "cancelled";
export type ProcessingStatus = "pending" | "processing" | "completed" | "failed";

export type ResourceType =
  | "lesson_plan"
  | "worksheet"
  | "notes"
  | "teaching_aid"
  | "assessment"
  | "game"
  | "activity"
  | "project"
  | "presentation"
  | "mind_map"
  | "other";

export interface AcademicClass {
  id: UUID;
  name: string;
  sort_order: number;
  created_at: string;
}

export interface Subject {
  id: UUID;
  class_id: UUID;
  name: string;
  created_at: string;
}

export interface Chapter {
  id: UUID;
  owner_id: UUID;
  class_id: UUID;
  subject_id: UUID;
  lesson_number: string;
  lesson_name: string;
  curriculum: string | null;
  academic_year: string | null;
  source_type: "manual" | "google_drive";
  source_drive_file_id: string | null;
  extracted_content: string | null;
  processing_status: ProcessingStatus;
  created_at: string;
  updated_at: string;
}

export interface ChapterFile {
  id: UUID;
  owner_id: UUID;
  chapter_id: UUID;
  file_name: string;
  storage_path: string | null;
  drive_file_id: string | null;
  mime_type: string | null;
  file_size: number | null;
  extraction_status: ProcessingStatus;
  created_at: string;
}

export interface InstructionProfile {
  id: UUID;
  owner_id: UUID;
  resource_type: ResourceType;
  profile_name: string;
  instructions: string;
  reference_file_path: string | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChapterInstruction {
  id: UUID;
  owner_id: UUID;
  chapter_id: UUID;
  resource_type: ResourceType;
  instructions: string | null;
  settings: Record<string, unknown>;
  created_at: string;
}

export interface GenerationJob {
  id: UUID;
  owner_id: UUID;
  chapter_id: UUID;
  resource_type: ResourceType;
  status: JobStatus;
  input_data: Record<string, unknown>;
  output_data: Record<string, unknown>;
  error_message: string | null;
  attempts: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GeneratedResource {
  id: UUID;
  owner_id: UUID;
  chapter_id: UUID;
  job_id: UUID | null;
  resource_type: ResourceType;
  title: string;
  file_format: string | null;
  storage_path: string | null;
  content_url: string | null;
  version: number;
  status: ResourceStatus;
  created_at: string;
  updated_at: string;
}

export interface ChapterResourceDraft {
  id: UUID;
  owner_id: UUID;
  curriculum: string;
  grade: string;
  subject: string;
  chapter: string;
  title: string;
  resource_type: ResourceType;
  description: string;
  content: string;
  created_at: string;
  updated_at: string;
}

/** Planned V2 academic catalog tables. Added by migration 0002. */
export interface Curriculum {
  id: UUID;
  name: string;
  country_code: string;
  board_name: string | null;
  language: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Competency {
  id: UUID;
  curriculum_id: UUID | null;
  code: string | null;
  name: string;
  description: string | null;
  created_at: string;
}

export interface LearningOutcome {
  id: UUID;
  academic_node_id: UUID | null;
  competency_id: UUID | null;
  code: string | null;
  statement: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AcademicNode {
  id: UUID;
  curriculum_id: UUID;
  parent_id: UUID | null;
  node_type: "stage" | "grade" | "subject" | "book" | "chapter" | "topic";
  name: string;
  slug: string;
  sort_order: number;
  description: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}
