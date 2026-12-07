import type { z } from "zod";
import type { mcqSetSchema, printableWorksheetSchema, studentNotesSchema } from "@/lib/ai/resource-schemas";

type StudentNotes = z.infer<typeof studentNotesSchema>;
type PrintableWorksheet = z.infer<typeof printableWorksheetSchema>;
type MCQSet = z.infer<typeof mcqSetSchema>;

function bulletList(items: string[]) { return items.map((item) => `- ${item}`).join("\n"); }

export function formatStudentNotes(notes: StudentNotes) {
  const concepts = notes.concepts.map((concept) => [
    `### ${concept.heading}`,
    concept.definition ? `> **Key definition:** ${concept.definition}` : "",
    concept.explanation,
    concept.sourceReference ? `*Source: ${concept.sourceReference}*` : "",
  ].filter(Boolean).join("\n\n")).join("\n\n");
  const examples = notes.workedExamples.map((example, index) => `### Solved example ${index + 1}\n**Question:** ${example.question}\n\n${example.solutionSteps.map((step, stepIndex) => `${stepIndex + 1}. ${step}`).join("\n")}\n\n**Answer:** ${example.answer}${example.sourceReference ? `\n\n*Source: ${example.sourceReference}*` : ""}`).join("\n\n");
  const questions = notes.reviewQuestions.map((item, index) => `**${index + 1}. (${item.kind}) ${item.question}**\n\n${item.answer}`).join("\n\n");
  const practice = notes.practice.map((item, index) => `**${index + 1}. (${item.kind}) ${item.prompt}**${item.options.length ? `\n\n${item.options.map((option, optionIndex) => `${String.fromCharCode(65 + optionIndex)}. ${option}`).join("\n")}` : ""}\n\n**Answer:** ${item.answer}${item.reasoning ? `\n\n*Reasoning: ${item.reasoning}*` : ""}`).join("\n\n");
  return `# ${notes.title}\n\n## Chapter introduction\n${notes.introduction}\n\n## Learning objectives\n${bulletList(notes.learningObjectives)}\n\n## Key concepts and explanations\n${concepts}\n\n## Solved examples\n${examples || "No worked example is included for this chapter."}\n\n## Review questions and answers\n${questions || "No review questions were suitable for this source."}\n\n## Practice exercises and answer key\n${practice || "No additional practice was suitable for this chapter."}\n\n## Quick revision\n${bulletList(notes.quickRevision)}`;
}

function formatQuestion(question: PrintableWorksheet["questions"][number], index: number) {
  const number = index + 1;
  if (question.kind === "multiple-choice") return `${number}. ${question.prompt}\n${question.options.map((option, optionIndex) => `   ${String.fromCharCode(65 + optionIndex)}. ${option}`).join("\n")}\n   Answer: ____________________`;
  if (question.kind === "fill-in") return `${number}. ${question.prompt.replace(/_{2,}/g, "________________")}${question.prompt.includes("_") ? "" : " ____________________"}`;
  if (question.kind === "true-false") return `${number}. ${question.prompt}  (True / False: __________)`;
  if (question.kind === "matching") return `${number}. ${question.prompt}\n${question.pairs.map((pair, pairIndex) => `   ${pairIndex + 1}. ${pair.left}     (____)`).join("\n")}\n   Match choices: ${question.pairs.map((pair, pairIndex) => `${String.fromCharCode(65 + pairIndex)}. ${pair.right}`).join("; ")}`;
  return `${number}. ${question.prompt}\n   Answer: ______________________________________________________________\n   ${question.kind === "long-answer" ? "________________________________________________________________________" : ""}`;
}

export function formatPrintableWorksheet(worksheet: PrintableWorksheet) {
  const questions = worksheet.questions.map(formatQuestion).join("\n\n");
  const answers = worksheet.answerKey.sort((a, b) => a.questionNumber - b.questionNumber).map((item) => `${item.questionNumber}. ${item.answer}`).join("\n");
  return `# ${worksheet.title}\n\n${worksheet.instructions}\n\nName: __________________________   Class: __________   Date: __________\n\n## Questions\n\n${questions}\n\n## Answer key (teacher copy)\n\n${answers}`;
}

export function formatMCQSet(set: MCQSet) {
  return `# ${set.title}\n\n${set.instructions}\n\nName: __________________________   Class: __________   Date: __________\n\n${set.questions.map((question, index) => `${index + 1}. ${question.prompt}\n${question.options.map((option, optionIndex) => `   ${String.fromCharCode(65 + optionIndex)}. ${option}`).join("\n")}`).join("\n\n")}\n\n## Answer key and explanations\n\n${set.questions.map((question, index) => `${index + 1}. ${String.fromCharCode(65 + question.answerIndex)}. ${question.options[question.answerIndex]} — ${question.explanation}`).join("\n")}`;
}
