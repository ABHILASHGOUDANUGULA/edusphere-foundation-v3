import test from "node:test";
import assert from "node:assert/strict";
import { parseAIJson } from "../src/lib/ai/json.ts";
import { buildChapterContext } from "../src/lib/ai/chapter-context.ts";
import { classifyAIError, requestChatCompletion, resetInvalidAIModelsForTests } from "../src/lib/ai/provider-router.ts";
import { interactiveWorksheetSchema } from "../src/lib/ai/interactive-worksheet.ts";
import { printableWorksheetSchema, studentNotesSchema } from "../src/lib/ai/resource-schemas.ts";
import { driveFolderRequestMatchesSaved, parseDriveFolderSelection } from "../src/lib/google-drive-folder.ts";
import { gameIdeasSchema, gameSpecSchema, immersiveGameSpecSchema, isImmersiveGameSpec } from "../src/lib/game-factory/schema.ts";

test("AI JSON parser accepts fenced JSON and JSON surrounded by prose", () => {
  assert.deepEqual(parseAIJson('```json\n{"ok":true}\n```'), { value: { ok: true } });
  assert.deepEqual(parseAIJson('Here is the result:\n{"items":[1,2]}\nDone.'), { value: { items: [1, 2] } });
});

test("AI JSON parser marks truncated responses and does not invent values", () => {
  const result = parseAIJson('{"items":[1,2');
  assert.equal("error" in result, true);
  if ("error" in result) assert.equal(result.truncated, true);
});

test("structured resource schemas reject incomplete or invalid answer keys", () => {
  const activity = (id) => ({ id, type: "choice", prompt: "Which statement matches the chapter?", options: ["Supported", "Unsupported"], answerIndex: 0, explanation: "The source states this fact." });
  const interactive = { title: "Chapter practice", instructions: "Answer each activity and check your work.", activities: [1, 2, 3, 4].map((id) => activity(String(id))) };
  assert.equal(interactiveWorksheetSchema.safeParse(interactive).success, true);
  assert.equal(interactiveWorksheetSchema.safeParse({ ...interactive, activities: [{ ...activity("bad"), answerIndex: 4 }, ...interactive.activities.slice(1)] }).success, false);

  const question = { kind: "short-answer", prompt: "Explain the idea using the chapter.", answerGuide: "Mention the two main ideas." };
  const worksheet = { title: "Practice", instructions: "Complete every question.", questions: Array.from({ length: 6 }, () => question), answerKey: Array.from({ length: 5 }, (_, index) => ({ questionNumber: index + 1, answer: "A supported answer." })) };
  assert.equal(printableWorksheetSchema.safeParse(worksheet).success, false);
  assert.equal(studentNotesSchema.safeParse({}).success, false);
});

test("game planner requires a real engine and matching game category", () => {
  const idea = { id: "angle-hunt", title: "Classroom Angle Hunt", learningGoal: "Identify angles in real classroom objects", mechanic: "exploration", rationale: "Students inspect objects and classify their real corners.", gameCategory: "3d-exploration", engine: "angle-hunt-classroom" };
  assert.equal(gameIdeasSchema.safeParse([idea]).success, true);
  assert.equal(gameIdeasSchema.safeParse([{ ...idea, gameCategory: "3d-puzzle" }]).success, false);
  assert.equal(gameIdeasSchema.safeParse([{ ...idea, engine: "answer-card-quiz" }]).success, false);
});

test("immersive game validation requires playable missions and complete learning mappings", () => {
  const missions = ["discover", "practice", "master"].map((id) => ({ id, title: `${id} angles`, objective: "Inspect an object and apply the correct angle relationship.", interaction: "inspect-and-classify", target: "right angle", successFeedback: "You found the right angle." }));
  const spec = { specVersion: 2, title: "Classroom Angle Hunt", description: "Explore classroom objects and inspect their geometric corners.", learningGoal: "Classify acute, right and obtuse angles in familiar spaces.", format: "3d", gameCategory: "3d-exploration", engine: "angle-hunt-classroom", designDocument: { chapterAnalysis: "The chapter introduces angle size and classification through visual comparison.", storyline: "Help the classroom explorer catalogue geometric discoveries before the school opens.", protagonist: "Mira", world: "A bright classroom filled with familiar objects and visible corners.", learningOutcomes: ["Identify the difference between acute, right and obtuse angles."], outcomeMapping: [{ outcome: "Identify the difference between acute, right and obtuse angles.", missionIds: ["discover", "practice", "master"] }], controls: ["Move with WASD", "Click objects to inspect them"], accessibility: ["Use text controls as an alternative to scene clicking"], mobileSupport: "Use the on-screen direction pad and large action buttons." }, missions, scoring: { correctInteraction: 10, exploration: 2, completionBonus: 30 }, completion: { winCondition: "Complete all three classroom discovery missions.", loseCondition: "There is no fail state; retry a mission when needed." } };
  assert.equal(immersiveGameSpecSchema.safeParse(spec).success, true);
  assert.equal(immersiveGameSpecSchema.safeParse({ ...spec, questions: [{ prompt: "A quiz cannot be the whole game." }] }).success, false);
  assert.equal(immersiveGameSpecSchema.safeParse({ ...spec, designDocument: { ...spec.designDocument, outcomeMapping: [] } }).success, false);
  assert.equal(isImmersiveGameSpec(spec), true);
});

test("legacy 3D question records remain readable but are classified as quiz activities", () => {
  const legacy = { title: "Old classroom quiz", description: "A saved question activity from the previous game generator.", learningGoal: "Identify right angles in the classroom.", format: "3d", mechanic: "multiple-choice", questions: Array.from({ length: 4 }, (_, index) => ({ type: "choice", prompt: `Which angle matches item ${index + 1}?`, options: ["Acute", "Right"], answerIndex: 1, explanation: "The chapter explains the right angle." })) };
  assert.equal(gameSpecSchema.safeParse(legacy).success, true);
  assert.equal(isImmersiveGameSpec(legacy), false);
});

test("provider error categories distinguish common upstream failures", () => {
  assert.equal(classifyAIError(400, "context_length_exceeded", "prompt is too long"), "context_too_large");
  assert.equal(classifyAIError(404, "model_not_found", "unknown model"), "model_not_found");
  assert.equal(classifyAIError(401, "", "unauthorized"), "authentication_error");
  assert.equal(classifyAIError(429, "", "too many requests"), "rate_limit");
  assert.equal(classifyAIError(402, "insufficient_quota", "quota exceeded"), "insufficient_quota");
  assert.equal(classifyAIError(undefined, "", ""), "network_timeout");
});

test("chapter context retains source page labels and bounds large prompts", () => {
  const source = Array.from({ length: 8 }, (_, index) => `--- Page ${index + 1} (PDF text) ---\n${"fractions numerator denominator equivalent example ".repeat(32)}`).join("\n\n");
  const context = buildChapterContext(source, "fraction numerator example", 2_000);
  assert.ok(context.length < 2_500);
  assert.match(context, /Source page \d+/);
  assert.match(context, /character offsets/);
});

test("Drive parser accepts folder URLs and IDs but rejects file links and other hosts", () => {
  const id = "1W6ZGNhM3k5M-HPKXG4Vr84g_0SNXfVMF";
  assert.deepEqual(parseDriveFolderSelection(`https://drive.google.com/drive/folders/${id}?usp=sharing`), { id, source: "url" });
  assert.deepEqual(parseDriveFolderSelection(id), { id, source: "id" });
  assert.throws(() => parseDriveFolderSelection(`https://drive.google.com/file/d/${id}/view`), /not a supported Google Drive folder URL/);
  assert.throws(() => parseDriveFolderSelection(`https://drive.google.com.evil.test/drive/folders/${id}`), /Use a secure Google Drive URL/);
  const secondId = "0B8Jk12newClassFolder000000000";
  assert.equal(driveFolderRequestMatchesSaved(id, id), true);
  assert.equal(driveFolderRequestMatchesSaved(secondId, secondId), true);
  assert.equal(driveFolderRequestMatchesSaved(secondId, id), false);
});

test("provider router skips an invalid model and preserves the successful response", async () => {
  const names = ["AI_PROVIDER_ORDER", "FREELLMAPI_API_KEY", "FREELLMAPI_BASE_URL", "FREELLMAPI_MODEL", "FREELLMAPI_FALLBACK_MODELS", "FALLBACK_TIME_BUDGET_MS", "FREELLMAPI_TIMEOUT_MS"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const attempts = [];
  resetInvalidAIModelsForTests();
  process.env.FREELLMAPI_API_KEY = "unit-test-key";
  process.env.FREELLMAPI_BASE_URL = "https://mock.invalid/v1";
  process.env.FREELLMAPI_MODEL = "invalid-model";
  process.env.FREELLMAPI_FALLBACK_MODELS = "working-model,working-model";
  process.env.AI_PROVIDER_ORDER = "freellmapi";
  process.env.FALLBACK_TIME_BUDGET_MS = "3000";
  process.env.FREELLMAPI_TIMEOUT_MS = "1000";
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    attempts.push(body.model);
    if (body.model === "invalid-model") return new Response(JSON.stringify({ error: { code: "model_not_found", message: "Model not found" } }), { status: 404 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "mock success" } }], model: body.model }), { status: 200 });
  };
  try {
    const result = await requestChatCompletion({ messages: [{ role: "user", content: "hello" }] });
    assert.equal(result.content, "mock success");
    assert.equal(result.model, "working-model");
    assert.deepEqual(attempts, ["invalid-model", "working-model"]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
    resetInvalidAIModelsForTests();
  }
});

test("provider router moves to the next configured endpoint after authentication failure", async () => {
  const names = ["AI_PROVIDER_ORDER", "PRIMARY_API_KEY", "PRIMARY_BASE_URL", "PRIMARY_MODEL", "PRIMARY_TIMEOUT_MS", "SECONDARY_API_KEY", "SECONDARY_BASE_URL", "SECONDARY_MODEL", "SECONDARY_TIMEOUT_MS", "FALLBACK_TIME_BUDGET_MS"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const endpoints = [];
  process.env.AI_PROVIDER_ORDER = "primary,secondary";
  process.env.PRIMARY_API_KEY = "mock-primary-key";
  process.env.PRIMARY_BASE_URL = "https://primary.invalid/v1";
  process.env.PRIMARY_MODEL = "primary-model";
  process.env.PRIMARY_TIMEOUT_MS = "1000";
  process.env.SECONDARY_API_KEY = "mock-secondary-key";
  process.env.SECONDARY_BASE_URL = "https://secondary.invalid/v1";
  process.env.SECONDARY_MODEL = "secondary-model";
  process.env.SECONDARY_TIMEOUT_MS = "1000";
  process.env.FALLBACK_TIME_BUDGET_MS = "3000";
  globalThis.fetch = async (url) => {
    endpoints.push(String(url));
    if (String(url).includes("primary.invalid")) return new Response(JSON.stringify({ error: { message: "invalid api key" } }), { status: 401 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "secondary success" } }] }), { status: 200 });
  };
  try {
    const result = await requestChatCompletion({ messages: [{ role: "user", content: "hello" }] });
    assert.equal(result.content, "secondary success");
    assert.equal(result.provider, "secondary");
    assert.deepEqual(endpoints, ["https://primary.invalid/v1/chat/completions", "https://secondary.invalid/v1/chat/completions"]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test("provider router retries context errors with a smaller user context", async () => {
  const names = ["AI_PROVIDER_ORDER", "FREELLMAPI_API_KEY", "FREELLMAPI_BASE_URL", "FREELLMAPI_MODEL", "FREELLMAPI_FALLBACK_MODELS", "FALLBACK_TIME_BUDGET_MS", "FREELLMAPI_TIMEOUT_MS"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const sourceLengths = [];
  process.env.FREELLMAPI_API_KEY = "unit-test-key";
  process.env.AI_PROVIDER_ORDER = "freellmapi";
  process.env.FREELLMAPI_BASE_URL = "https://mock.invalid/v1";
  process.env.FREELLMAPI_MODEL = "context-model";
  process.env.FREELLMAPI_FALLBACK_MODELS = "";
  process.env.FALLBACK_TIME_BUDGET_MS = "3000";
  process.env.FREELLMAPI_TIMEOUT_MS = "1000";
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const userPayload = JSON.parse(body.messages.at(-1).content);
    sourceLengths.push(userPayload.chapterText.length);
    if (sourceLengths.length === 1) return new Response(JSON.stringify({ error: { code: "context_length_exceeded", message: "context window exceeded" } }), { status: 400 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "short-context success" } }] }), { status: 200 });
  };
  try {
    const result = await requestChatCompletion({ messages: [{ role: "user", content: JSON.stringify({ task: "analyze", chapterText: "source ".repeat(800), chapter: "test" }) }] });
    assert.equal(result.content, "short-context success");
    assert.ok(sourceLengths[1] < sourceLengths[0]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
