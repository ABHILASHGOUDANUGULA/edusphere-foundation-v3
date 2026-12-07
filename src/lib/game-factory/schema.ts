import { z } from "zod";

export const gameCategorySchema = z.enum([
  "3d-exploration", "3d-simulation", "3d-construction", "3d-physics",
  "3d-puzzle", "3d-adventure", "interactive-3d-model", "2d-arcade",
  "2d-puzzle", "quiz-activity",
]);
export const gameEngineSchema = z.enum(["angle-hunt-classroom", "frame-builder", "opposite-faces-cube", "concept-expedition"]);
export type GameCategory = z.infer<typeof gameCategorySchema>;
export type GameEngineId = z.infer<typeof gameEngineSchema>;

export const gameIdeaSchema = z.object({
  id: z.string().min(1).max(60),
  title: z.string().trim().min(3).max(120),
  learningGoal: z.string().trim().min(8).max(300),
  mechanic: z.enum(["multiple-choice", "sequence", "scenario", "challenge", "exploration"]),
  rationale: z.string().trim().min(8).max(300),
  gameCategory: gameCategorySchema,
  engine: gameEngineSchema,
}).strict();
// Previously saved plans do not have engine/category. They remain loadable for backwards compatibility.
export const gameIdeaInputSchema = gameIdeaSchema.extend({
  gameCategory: gameCategorySchema.optional(),
  engine: gameEngineSchema.optional(),
}).strict();
export const gameIdeasSchema = z.array(gameIdeaSchema).min(1).max(20).superRefine((ideas, ctx) => {
  const expected: Record<GameEngineId, GameCategory> = {
    "angle-hunt-classroom": "3d-exploration", "frame-builder": "3d-construction",
    "opposite-faces-cube": "3d-puzzle", "concept-expedition": "3d-adventure",
  };
  ideas.forEach((idea, index) => {
    if (idea.gameCategory !== expected[idea.engine]) ctx.addIssue({ code: "custom", path: [index, "gameCategory"], message: "Idea category must match its playable engine." });
  });
});

export const chapterAnalysisSchema = z.object({
  summary: z.string().trim().min(20).max(1600),
  concepts: z.array(z.string().trim().min(2).max(180)).min(1).max(14),
  learningOutcomes: z.array(z.string().trim().min(5).max(220)).max(12).default([]),
  vocabulary: z.array(z.object({ term: z.string().trim().min(1).max(100), meaning: z.string().trim().min(3).max(240) }).strict()).max(12).default([]),
  formulasAndRules: z.array(z.string().trim().min(2).max(240)).max(10).default([]),
  examples: z.array(z.string().trim().min(2).max(240)).max(10).default([]),
  difficulty: z.enum(["foundational", "developing", "advanced", "mixed"]),
}).strict();
export type ChapterAnalysis = z.infer<typeof chapterAnalysisSchema>;

export const outcomeMissionSchema = z.object({
  outcome: z.string().trim().min(5).max(220),
  missionIds: z.array(z.string().trim().min(1).max(40)).min(1).max(8),
}).strict();
export const gameMissionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  title: z.string().trim().min(3).max(100),
  objective: z.string().trim().min(8).max(360),
  interaction: z.enum(["inspect-and-classify", "collect-and-discover", "construct-and-test", "rotate-and-pair", "experiment-and-observe", "solve-puzzle"]),
  target: z.string().trim().min(1).max(80),
  successFeedback: z.string().trim().min(3).max(200),
}).strict();

const immersiveGameSpecBase = z.object({
  specVersion: z.literal(2),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(500),
  learningGoal: z.string().trim().min(8).max(300),
  format: z.literal("3d"),
  gameCategory: z.enum(["3d-exploration", "3d-simulation", "3d-construction", "3d-physics", "3d-puzzle", "3d-adventure", "interactive-3d-model"]),
  engine: gameEngineSchema,
  designDocument: z.object({
    chapterAnalysis: z.string().trim().min(20).max(1200),
    storyline: z.string().trim().min(20).max(800),
    protagonist: z.string().trim().min(2).max(120),
    world: z.string().trim().min(10).max(600),
    learningOutcomes: z.array(z.string().trim().min(5).max(220)).min(1).max(10),
    outcomeMapping: z.array(outcomeMissionSchema).min(1).max(10),
    controls: z.array(z.string().trim().min(3).max(160)).min(2).max(8),
    accessibility: z.array(z.string().trim().min(3).max(160)).min(1).max(6),
    mobileSupport: z.string().trim().min(8).max(240),
  }).strict(),
  missions: z.array(gameMissionSchema).min(3).max(8),
  scoring: z.object({
    correctInteraction: z.number().int().min(0).max(100),
    exploration: z.number().int().min(0).max(100),
    completionBonus: z.number().int().min(0).max(200),
  }).strict(),
  completion: z.object({
    winCondition: z.string().trim().min(8).max(240),
    loseCondition: z.string().trim().min(8).max(240),
  }).strict(),
}).strict().superRefine((spec, ctx) => {
  const categoryForEngine: Record<GameEngineId, GameCategory> = {
    "angle-hunt-classroom": "3d-exploration",
    "frame-builder": "3d-construction",
    "opposite-faces-cube": "3d-puzzle",
    "concept-expedition": "3d-adventure",
  };
  if (spec.gameCategory !== categoryForEngine[spec.engine]) {
    ctx.addIssue({ code: "custom", path: ["gameCategory"], message: "Game category must match the playable engine." });
  }
  const engineInteractions: Record<GameEngineId, string[]> = {
    "angle-hunt-classroom": ["inspect-and-classify", "collect-and-discover"],
    "frame-builder": ["construct-and-test", "experiment-and-observe"],
    "opposite-faces-cube": ["rotate-and-pair", "solve-puzzle"],
    "concept-expedition": ["collect-and-discover", "experiment-and-observe", "solve-puzzle"],
  };
  spec.missions.forEach((mission, index) => {
    if (!engineInteractions[spec.engine].includes(mission.interaction)) ctx.addIssue({ code: "custom", path: ["missions", index, "interaction"], message: `This interaction is not supported by the ${spec.engine} runtime.` });
  });
  const missionIds = new Set(spec.missions.map((mission) => mission.id));
  for (const mapping of spec.designDocument.outcomeMapping) {
    if (!mapping.missionIds.some((id) => missionIds.has(id))) {
      ctx.addIssue({ code: "custom", path: ["designDocument", "outcomeMapping"], message: `Learning outcome is not mapped to a playable mission: ${mapping.outcome}` });
    }
  }
  const mappedOutcomes = new Set(spec.designDocument.outcomeMapping.map((mapping) => mapping.outcome));
  for (const outcome of spec.designDocument.learningOutcomes) {
    if (!mappedOutcomes.has(outcome)) ctx.addIssue({ code: "custom", path: ["designDocument", "outcomeMapping"], message: `Learning outcome has no mission mapping: ${outcome}` });
  }
  if (spec.missions.length < 3) ctx.addIssue({ code: "custom", path: ["missions"], message: "A playable game needs at least three missions." });
});

export const legacyGameQuestionSchema = z.object({
  type: z.enum(["choice", "sequence"]).default("choice"),
  prompt: z.string().trim().min(5).max(500),
  options: z.array(z.string().trim().min(1).max(180)).min(2).max(4),
  answerIndex: z.number().int().min(0).max(3).optional(),
  answerOrder: z.array(z.number().int().min(0).max(3)).optional(),
  explanation: z.string().trim().min(3).max(500),
}).strict().refine((question) => question.type === "sequence"
  ? Array.isArray(question.answerOrder) && question.answerOrder.length === question.options.length && [...question.answerOrder].sort().every((value, index) => value === index)
  : typeof question.answerIndex === "number" && question.answerIndex < question.options.length, {
  message: "Choice questions need an answerIndex; sequence questions need a complete answerOrder permutation.",
});

const legacyQuizSpecSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(500),
  learningGoal: z.string().trim().min(8).max(300),
  format: z.enum(["2d", "3d"]),
  mechanic: z.enum(["multiple-choice", "sequence", "scenario", "challenge", "exploration"]),
  questions: z.array(legacyGameQuestionSchema).min(4).max(12),
}).strict();

export const immersiveGameSpecSchema = immersiveGameSpecBase;
export const gameSpecSchema = z.union([immersiveGameSpecSchema, legacyQuizSpecSchema]);

export function inferGameEngine(idea: Pick<GameIdea, "title" | "learningGoal"> & Partial<Pick<GameIdea, "engine">>): GameEngineId {
  if (idea.engine) return idea.engine;
  const text = `${idea.title} ${idea.learningGoal}`.toLowerCase();
  if (/angle|acute|obtuse|right angle/.test(text)) return "angle-hunt-classroom";
  if (/opposite face|cube|spatial face/.test(text)) return "opposite-faces-cube";
  if (/frame|structure|triangle|stability|build|construct/.test(text)) return "frame-builder";
  return "concept-expedition";
}
export function categoryForEngine(engine: GameEngineId): GameCategory {
  return ({
    "angle-hunt-classroom": "3d-exploration",
    "frame-builder": "3d-construction",
    "opposite-faces-cube": "3d-puzzle",
    "concept-expedition": "3d-adventure",
  } as const)[engine];
}

export function isImmersiveGameSpec(value: unknown): value is ImmersiveGameSpec {
  return immersiveGameSpecSchema.safeParse(value).success;
}
export type ImmersiveGameSpec = z.infer<typeof immersiveGameSpecSchema>;
export type GameIdea = z.infer<typeof gameIdeaInputSchema>;
export type LegacyGameSpec = z.infer<typeof legacyQuizSpecSchema>;
export type GameSpec = ImmersiveGameSpec | LegacyGameSpec;
