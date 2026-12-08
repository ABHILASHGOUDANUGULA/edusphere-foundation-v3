import type { Subject } from "@/types";

export type SubjectDatabaseRow = {
  id: string;
  class_id: string;
  subjects: string;
  created_at: string;
};

/** Adapt the live `subjects.subjects` column to the app's `Subject.name` model. */
export function mapSubjectDatabaseRow(row: SubjectDatabaseRow): Subject {
  return {
    id: row.id,
    class_id: row.class_id,
    name: row.subjects,
    created_at: row.created_at,
  };
}
