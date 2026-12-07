import { z } from "zod";

export const chapterKnowledgeSchema = z.object({
  title: z.string().min(2).max(240),
  subject: z.string().min(1).max(120),
  classLevel: z.string().min(1).max(80),
  summary: z.string().min(30).max(3_000),
  concepts: z.array(z.object({ name: z.string().min(2).max(180), explanation: z.string().min(10).max(1_500), sourceReference: z.string().max(120).optional() }).strict()).min(1).max(30),
  definitions: z.array(z.object({ term: z.string().min(1).max(120), meaning: z.string().min(5).max(500), sourceReference: z.string().max(120).optional() }).strict()).max(40),
  formulasAndRules: z.array(z.object({ expression: z.string().min(1).max(240), explanation: z.string().min(4).max(500), sourceReference: z.string().max(120).optional() }).strict()).max(30),
  examples: z.array(z.object({ title: z.string().min(2).max(160), steps: z.array(z.string().min(2).max(500)).min(1).max(12), sourceReference: z.string().max(120).optional() }).strict()).max(24),
  activities: z.array(z.object({ title: z.string().min(2).max(160), description: z.string().min(5).max(600), sourceReference: z.string().max(120).optional() }).strict()).max(24),
  learningOutcomes: z.array(z.string().min(5).max(240)).max(20),
}).strict();

export const learningObjectivesSchema = z.object({
  objectives: z.array(z.object({ objective: z.string().min(8).max(240), concept: z.string().min(2).max(180), assessmentEvidence: z.string().min(4).max(240) }).strict()).min(2).max(12),
}).strict();

export const studentNotesSchema = z.object({
  title: z.string().min(3).max(180),
  introduction: z.string().min(20).max(1_200),
  learningObjectives: z.array(z.string().min(5).max(220)).min(2).max(10),
  concepts: z.array(z.object({ heading: z.string().min(2).max(160), explanation: z.string().min(15).max(1_000), definition: z.string().max(400).optional(), sourceReference: z.string().max(120).optional() }).strict()).min(2).max(16),
  workedExamples: z.array(z.object({ question: z.string().min(3).max(500), solutionSteps: z.array(z.string().min(2).max(500)).min(1).max(10), answer: z.string().min(1).max(250), sourceReference: z.string().max(120).optional() }).strict()).max(8),
  reviewQuestions: z.array(z.object({ question: z.string().min(5).max(400), answer: z.string().min(2).max(600), kind: z.enum(["short", "long", "competency", "higher-order"]).default("short") }).strict()).max(16),
  practice: z.array(z.object({ prompt: z.string().min(5).max(400), kind: z.enum(["multiple-choice", "fill-in", "true-false", "matching", "short-answer", "application", "competency", "higher-order"]), options: z.array(z.string().min(1).max(200)).max(6).default([]), answer: z.string().min(1).max(400), reasoning: z.string().max(500).optional() }).strict()).max(24),
  quickRevision: z.array(z.string().min(4).max(240)).min(3).max(16),
}).strict();

const worksheetQuestionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("multiple-choice"), prompt: z.string().min(5).max(400), options: z.array(z.string().min(1).max(180)).min(2).max(6), answerIndex: z.number().int().min(0).max(5), explanation: z.string().min(3).max(400) }).strict().refine((item) => item.answerIndex < item.options.length, { message: "answerIndex is outside the options list." }),
  z.object({ kind: z.literal("fill-in"), prompt: z.string().min(5).max(400), answer: z.string().min(1).max(240), acceptedAnswers: z.array(z.string().min(1).max(240)).max(5).default([]) }).strict(),
  z.object({ kind: z.literal("true-false"), prompt: z.string().min(5).max(400), answer: z.boolean(), explanation: z.string().min(3).max(400) }).strict(),
  z.object({ kind: z.literal("matching"), prompt: z.string().min(5).max(400), pairs: z.array(z.object({ left: z.string().min(1).max(140), right: z.string().min(1).max(140) }).strict()).min(3).max(8) }).strict(),
  z.object({ kind: z.enum(["short-answer", "long-answer", "application", "competency", "higher-order"]), prompt: z.string().min(5).max(500), answerGuide: z.string().min(5).max(700), marks: z.number().int().min(1).max(20).optional() }).strict(),
]);

export const printableWorksheetSchema = z.object({
  title: z.string().min(3).max(180), instructions: z.string().min(10).max(500),
  questions: z.array(worksheetQuestionSchema).min(6).max(40),
  answerKey: z.array(z.object({ questionNumber: z.number().int().min(1).max(40), answer: z.string().min(1).max(700) }).strict()).min(4).max(40),
}).strict().superRefine((worksheet, context) => {
  const covered = new Set<number>();
  for (const item of worksheet.answerKey) {
    if (covered.has(item.questionNumber)) context.addIssue({ code: "custom", path: ["answerKey"], message: `Question ${item.questionNumber} appears more than once in the answer key.` });
    covered.add(item.questionNumber);
  }
  worksheet.questions.forEach((_, index) => {
    if (!covered.has(index + 1)) context.addIssue({ code: "custom", path: ["answerKey"], message: `Question ${index + 1} is missing an answer.` });
  });
});

export const mcqSetSchema = z.object({
  title: z.string().min(3).max(180), instructions: z.string().min(5).max(400),
  questions: z.array(z.object({ prompt: z.string().min(5).max(400), options: z.array(z.string().min(1).max(180)).min(2).max(6), answerIndex: z.number().int().min(0).max(5), explanation: z.string().min(3).max(400), difficulty: z.enum(["recall", "understanding", "application", "reasoning"]) }).strict().refine((item) => item.answerIndex < item.options.length, { message: "answerIndex is outside the options list." })).min(5).max(30),
}).strict();

export const lessonPlanSchema = z.object({
  title: z.string().min(3).max(180), objectives: z.array(z.string().min(5).max(240)).min(2).max(10),
  materials: z.array(z.string().min(2).max(180)).max(20),
  steps: z.array(z.object({ minutes: z.number().int().min(1).max(120), teacherAction: z.string().min(5).max(600), learnerAction: z.string().min(5).max(600), checkForUnderstanding: z.string().min(3).max(400) }).strict()).min(3).max(12),
  differentiation: z.string().min(10).max(800), closure: z.string().min(5).max(500), assessment: z.string().min(5).max(700),
}).strict();

export const resourceMetadataSchema = z.object({
  title: z.string().min(3).max(180), resourceType: z.string().min(2).max(60), summary: z.string().min(10).max(500),
  curriculum: z.string().max(120), grade: z.string().max(80), subject: z.string().max(120), chapter: z.string().max(240),
  sourceReferences: z.array(z.string().max(120)).max(30).default([]),
}).strict();
