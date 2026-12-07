import { z } from "zod";

export const gameIdeaSchema = z.object({
  id: z.string().min(1).max(60),
  title: z.string().trim().min(3).max(120),
  learningGoal: z.string().trim().min(8).max(300),
  mechanic: z.enum(["multiple-choice", "sequence", "scenario", "challenge", "exploration"]),
  rationale: z.string().trim().min(8).max(300),
});

export const gameIdeasSchema = z.array(gameIdeaSchema).min(1).max(20);

export const chapterAnalysisSchema = z.object({
  summary: z.string().trim().min(20).max(1600),
  concepts: z.array(z.string().trim().min(2).max(180)).min(1).max(14),
  learningOutcomes: z.array(z.string().trim().min(5).max(220)).max(12).default([]),
  vocabulary: z.array(z.object({ term: z.string().trim().min(1).max(100), meaning: z.string().trim().min(3).max(240) })).max(12).default([]),
  formulasAndRules: z.array(z.string().trim().min(2).max(240)).max(10).default([]),
  examples: z.array(z.string().trim().min(2).max(240)).max(10).default([]),
  difficulty: z.enum(["foundational", "developing", "advanced", "mixed"]),
});
export type ChapterAnalysis = z.infer<typeof chapterAnalysisSchema>;

export const gameQuestionSchema = z.object({
  type: z.enum(["choice", "sequence"]).default("choice"),
  prompt: z.string().trim().min(5).max(500),
  options: z.array(z.string().trim().min(1).max(180)).min(2).max(4),
  answerIndex: z.number().int().min(0).max(3).optional(),
  answerOrder: z.array(z.number().int().min(0).max(3)).optional(),
  explanation: z.string().trim().min(3).max(500),
}).refine((question) => question.type === "sequence"
  ? Array.isArray(question.answerOrder) && question.answerOrder.length === question.options.length && [...question.answerOrder].sort().every((value, index) => value === index)
  : typeof question.answerIndex === "number" && question.answerIndex < question.options.length, {
  message: "Choice questions need an answerIndex; sequence questions need a complete answerOrder permutation.",
});

export const gameSpecSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(500),
  learningGoal: z.string().trim().min(8).max(300),
  format: z.enum(["2d", "3d"]),
  mechanic: z.enum(["multiple-choice", "sequence", "scenario", "challenge", "exploration"]),
  questions: z.array(gameQuestionSchema).min(4).max(12),
});

export type GameIdea = z.infer<typeof gameIdeaSchema>;
export type GameSpec = z.infer<typeof gameSpecSchema>;
