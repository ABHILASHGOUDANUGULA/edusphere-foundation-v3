/**
 * Public labels and persisted values for instruction_profiles.resource_type.
 * Keep these slugs aligned with the database CHECK constraint.
 */
export const INSTRUCTION_PROFILE_OPTIONS = [
  { label: "Lesson Plan", value: "lesson_plan" },
  { label: "Notes", value: "notes" },
  { label: "Game", value: "game" },
  { label: "Presentation", value: "presentation" },
  { label: "Worksheet", value: "worksheet" },
  { label: "TLM", value: "tlm" },
  { label: "Reading Resources", value: "reading_resources" },
] as const;

export type InstructionProfileResourceType =
  (typeof INSTRUCTION_PROFILE_OPTIONS)[number]["value"];

const generationResourceTypes = {
  "Lesson Plan": "lesson_plan",
  "Lesson Plans": "lesson_plan",
  Worksheet: "worksheet",
  Worksheets: "worksheet",
  "Interactive Worksheet": "worksheet",
  MCQ: "worksheet",
  "Question Bank": "worksheet",
  Assignments: "worksheet",
  Assessment: "worksheet",
  Assessments: "worksheet",
  Notes: "notes",
  "Student Notes": "notes",
  Game: "game",
  "Learning Game": "game",
  "Learning Games": "game",
  Presentation: "presentation",
  Presentations: "presentation",
  "Teaching Aid": "tlm",
  TLM: "tlm",
  "Teaching Learning Materials": "tlm",
  "Mind Map": "tlm",
  Activities: "tlm",
  Projects: "tlm",
  "Reading Resources": "reading_resources",
} as const satisfies Record<string, InstructionProfileResourceType>;

const legacyGenerationLabels: Record<InstructionProfileResourceType, readonly string[]> = {
  lesson_plan: ["Lesson Plan", "Lesson Plans"],
  notes: ["Notes", "Student Notes"],
  game: ["Game", "Learning Game", "Learning Games"],
  presentation: ["Presentation", "Presentations"],
  worksheet: ["Worksheet", "Worksheets", "Interactive Worksheet", "MCQ", "Question Bank", "Assignments", "Assessment", "Assessments"],
  tlm: ["TLM", "Teaching Aid", "Teaching Learning Materials", "Mind Map", "Activities", "Projects"],
  reading_resources: ["Reading Resources"],
};

const instructionProfileValues = new Set<string>(
  INSTRUCTION_PROFILE_OPTIONS.map(({ value }) => value),
);

export function isInstructionProfileResourceType(
  value: string,
): value is InstructionProfileResourceType {
  return instructionProfileValues.has(value);
}

export function instructionProfileTypeForGenerationResource(
  resourceType: string,
): InstructionProfileResourceType | undefined {
  return generationResourceTypes[resourceType as keyof typeof generationResourceTypes];
}

export function legacyInstructionLabels(
  value: InstructionProfileResourceType,
): readonly string[] {
  return legacyGenerationLabels[value];
}

export function instructionProfileLabel(
  value: InstructionProfileResourceType,
): string {
  return INSTRUCTION_PROFILE_OPTIONS.find((option) => option.value === value)!.label;
}
