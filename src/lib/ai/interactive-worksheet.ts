import { z } from "zod";

const choiceActivity = z.object({
  id: z.string().min(1).max(60), type: z.literal("choice"), prompt: z.string().min(5).max(500),
  options: z.array(z.string().min(1).max(200)).min(2).max(6), answerIndex: z.number().int().min(0).max(5),
  explanation: z.string().min(3).max(500), hint: z.string().max(300).optional(),
}).refine((activity) => activity.answerIndex < activity.options.length, { message: "answerIndex must refer to an existing option." });

const fillActivity = z.object({
  id: z.string().min(1).max(60), type: z.literal("fill"), prompt: z.string().min(5).max(500),
  answer: z.string().min(1).max(200), acceptedAnswers: z.array(z.string().min(1).max(200)).max(8).default([]),
  explanation: z.string().min(3).max(500), hint: z.string().max(300).optional(),
});

const matchingActivity = z.object({
  id: z.string().min(1).max(60), type: z.literal("matching"), prompt: z.string().min(5).max(500),
  pairs: z.array(z.object({ left: z.string().min(1).max(160), right: z.string().min(1).max(160) })).min(3).max(8),
  explanation: z.string().min(3).max(500), hint: z.string().max(300).optional(),
});

const orderingActivity = z.object({
  id: z.string().min(1).max(60), type: z.literal("ordering"), prompt: z.string().min(5).max(500),
  items: z.array(z.string().min(1).max(160)).min(3).max(8),
  answerOrder: z.array(z.number().int().min(0).max(7)).min(3).max(8),
  explanation: z.string().min(3).max(500), hint: z.string().max(300).optional(),
}).refine((activity) => activity.answerOrder.length === activity.items.length && [...activity.answerOrder].sort().every((value, index) => value === index), {
  message: "answerOrder must be a complete permutation of item indexes.",
});

export const interactiveActivitySchema = z.discriminatedUnion("type", [choiceActivity, fillActivity, matchingActivity, orderingActivity]);
export const interactiveWorksheetSchema = z.object({
  title: z.string().min(3).max(160),
  instructions: z.string().min(10).max(600),
  activities: z.array(interactiveActivitySchema).min(4).max(12),
});
export type InteractiveWorksheet = z.infer<typeof interactiveWorksheetSchema>;
