import test from "node:test";
import assert from "node:assert/strict";
import PDFDocument from "pdfkit";
import { createCanvas } from "@napi-rs/canvas";
import { analyzePdfBytes, classifyPdfPage, pageRequiresOcr } from "../src/lib/pdf/engine.ts";
import { buildChapterContext } from "../src/lib/ai/chapter-context.ts";
import { readFile } from "node:fs/promises";
import path from "node:path";

async function makePdf({ text = "", image = false, pageCount = 1 } = {}) {
  const document = new PDFDocument({ autoFirstPage: true, size: "A4" });
  const chunks = [];
  document.on("data", (chunk) => chunks.push(chunk));
  const ended = new Promise((resolve, reject) => {
    document.on("end", resolve);
    document.on("error", reject);
  });
  for (let page = 0; page < pageCount; page++) {
    if (page > 0) document.addPage();
    if (text) document.fontSize(11).text(text);
    if (image) {
      const canvas = createCanvas(360, 220);
      const context = canvas.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, 360, 220);
      context.fillStyle = "#000";
      context.font = "28px sans-serif";
      context.fillText("Sample page", 20, 90);
      document.image(canvas.toBuffer("image/png"), 60, 180, { width: 300 });
    }
  }
  document.end();
  await ended;
  return Buffer.concat(chunks);
}

const noop = async () => {};

test("page classification distinguishes digital, scanned, mixed, and text-poor pages", () => {
  assert.equal(classifyPdfPage(500, false), "digital_text");
  assert.equal(classifyPdfPage(500, true), "mixed");
  assert.equal(classifyPdfPage(0, true), "scanned_image");
  assert.equal(classifyPdfPage(20, false), "text_poor");
  assert.equal(classifyPdfPage(-1, false), "extraction_failed");
});

test("fast mode never schedules OCR; balanced mode OCRs sparse pages, not image-rich text pages", () => {
  assert.equal(pageRequiresOcr("fast", 0), false);
  assert.equal(pageRequiresOcr("visual", 10), false);
  assert.equal(pageRequiresOcr("balanced", 30), true);
  assert.equal(pageRequiresOcr("balanced", 500), false);
});

test("digital PDFs extract page text in fast mode without rendering", async () => {
  const bytes = await makePdf({ text: "Digital textbook content with selectable text. ".repeat(15) });
  const result = await analyzePdfBytes(bytes, { mode: "fast", languages: ["eng"], visualPages: [], onPage: noop, onProgress: noop, shouldCancel: async () => false });
  assert.equal(result.pageCount, 1);
  assert.equal(result.pages[0].classification, "digital_text");
  assert.equal(result.pages[0].ocrStatus, "not_needed");
  assert.match(result.extractedText, /Page 1/);
});

test("image pages are OCR'd with selected Hindi and Telugu languages in balanced mode", async () => {
  const bytes = await makePdf({ image: true });
  let languages;
  const result = await analyzePdfBytes(bytes, {
    mode: "balanced", languages: ["eng", "hin", "tel"], visualPages: [], onPage: noop, onProgress: noop, shouldCancel: async () => false,
    createOcrWorker: async (selected) => { languages = selected; return { recognize: async () => ({ data: { text: "नमस्ते తెలుగు" } }), terminate: async () => {} }; },
  });
  assert.deepEqual(languages, ["eng", "hin", "tel"]);
  assert.equal(result.pages[0].classification, "scanned_image");
  assert.equal(result.pages[0].ocrStatus, "completed");
  assert.match(result.extractedText, /नमस्ते తెలుగు/);
});

test("mixed pages with text and an embedded image are not full-page OCR'd", async () => {
  const bytes = await makePdf({ text: "Readable textbook paragraph. ".repeat(16), image: true });
  let ocrCalls = 0;
  const result = await analyzePdfBytes(bytes, {
    mode: "balanced", languages: ["eng"], visualPages: [], onPage: noop, onProgress: noop, shouldCancel: async () => false,
    createOcrWorker: async () => { ocrCalls++; return { recognize: async () => ({ data: { text: "unexpected" } }), terminate: async () => {} }; },
  });
  assert.equal(result.pages[0].classification, "mixed");
  assert.equal(result.pages[0].ocrStatus, "not_needed");
  assert.equal(ocrCalls, 0);
});

test("empty and corrupt PDFs are handled as errors or text-poor pages", async () => {
  const blank = await makePdf();
  const result = await analyzePdfBytes(blank, { mode: "fast", languages: ["eng"], visualPages: [], onPage: noop, onProgress: noop, shouldCancel: async () => false });
  assert.equal(result.pages[0].classification, "text_poor");
  await assert.rejects(() => analyzePdfBytes(new Uint8Array(Buffer.from("not a pdf")), { mode: "fast", languages: [], visualPages: [], onPage: noop, onProgress: noop, shouldCancel: async () => false }));
});

test("large multi-page PDFs preserve page numbering, and page limits fail explicitly", async () => {
  const large = await makePdf({ text: "Long chapter page text. ".repeat(12), pageCount: 50 });
  let lastProgress = 0;
  const result = await analyzePdfBytes(large, { mode: "fast", languages: [], visualPages: [], onPage: noop, onProgress: async (progress) => { lastProgress = progress.processedPages; }, shouldCancel: async () => false });
  assert.equal(result.pages.length, 50);
  assert.equal(result.pages[49].pageNumber, 50);
  assert.equal(lastProgress, 50);
  const oversizedByPageCount = await makePdf({ pageCount: 101 });
  await assert.rejects(() => analyzePdfBytes(oversizedByPageCount, { mode: "fast", languages: [], visualPages: [], onPage: noop, onProgress: noop, shouldCancel: async () => false }), /maximum is 100/);
});

test("OCR failures can be retried without repeating successful page extraction", async () => {
  const bytes = await makePdf({ image: true });
  const cached = new Map();
  const first = await analyzePdfBytes(bytes, {
    mode: "balanced", languages: ["eng"], visualPages: [], onProgress: noop, shouldCancel: async () => false,
    onPage: async (page) => cached.set(page.pageNumber, page),
    createOcrWorker: async () => ({ recognize: async () => { throw new Error("OCR test failure"); }, terminate: async () => {} }),
  });
  assert.equal(first.failedPages, 1);
  let extractedAgain = false;
  const retry = await analyzePdfBytes(bytes, {
    mode: "balanced", languages: ["eng"], visualPages: [], cachedPages: cached, onProgress: async (progress) => { if (progress.detail?.startsWith("Extracting page")) extractedAgain = true; }, shouldCancel: async () => false,
    onPage: async (page) => cached.set(page.pageNumber, page),
    createOcrWorker: async () => ({ recognize: async () => ({ data: { text: "retry succeeded" } }), terminate: async () => {} }),
  });
  assert.equal(extractedAgain, false);
  assert.equal(retry.failedPages, 0);
  assert.match(retry.extractedText, /retry succeeded/);
});

test("visual mode sends only selected rendered pages through the configured AI provider router", async () => {
  const names = ["AI_PROVIDER_ORDER", "PDFTEST_API_KEY", "PDFTEST_BASE_URL", "PDFTEST_MODEL"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  let messages;
  process.env.AI_PROVIDER_ORDER = "pdftest";
  process.env.PDFTEST_API_KEY = "test-key";
  process.env.PDFTEST_BASE_URL = "https://pdf-test.invalid/v1";
  process.env.PDFTEST_MODEL = "multimodal-test";
  globalThis.fetch = async (_url, init) => {
    messages = JSON.parse(init.body).messages;
    return new Response(JSON.stringify({ choices: [{ message: { content: "A diagram is visible on page 1." } }] }), { status: 200 });
  };
  try {
    const bytes = await makePdf({ image: true });
    const result = await analyzePdfBytes(bytes, { mode: "visual", languages: ["eng"], visualPages: [1], onPage: noop, onProgress: noop, shouldCancel: async () => false });
    assert.equal(result.pages[0].visualStatus, "completed");
    assert.match(result.pages[0].visualText, /diagram is visible/);
    assert.equal(messages.at(-1).content.filter((part) => part.type === "image_url").length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test("cancellation is checked between pages and large context retains source page references", async () => {
  const bytes = await makePdf({ text: "Source. ".repeat(50), pageCount: 3 });
  await assert.rejects(() => analyzePdfBytes(bytes, { mode: "fast", languages: [], visualPages: [], onPage: noop, onProgress: noop, shouldCancel: async () => true }), /PDF_ANALYSIS_CANCELLED/);
  const source = Array.from({ length: 6 }, (_, index) => `--- Page ${index + 1} (digital_text) ---\n${"fractions numerator denominator equivalent example ".repeat(20)}`).join("\n\n");
  const context = buildChapterContext(source, "fraction numerator example", 1_500);
  assert.match(context, /Relevant source selection/);
  assert.match(context, /Source page \d+/);
  assert.ok(context.length < 2_000);
});

test("Noto Unicode font files embed into PDF exports and retain Indic text", async () => {
  const document = new PDFDocument();
  const chunks = [];
  document.on("data", (chunk) => chunks.push(chunk));
  const ended = new Promise((resolve, reject) => { document.on("end", resolve); document.on("error", reject); });
  document.registerFont("NotoSans", path.join(process.cwd(), "public/fonts/NotoSans.ttf"));
  document.registerFont("NotoSansDevanagari", path.join(process.cwd(), "public/fonts/NotoSansDevanagari.ttf"));
  document.registerFont("NotoSansTelugu", path.join(process.cwd(), "public/fonts/NotoSansTelugu.ttf"));
  document.font("NotoSansDevanagari").text("नमस्ते");
  document.font("NotoSansTelugu").text("తెలుగు");
  document.end();
  await ended;
  const pdf = Buffer.concat(chunks);
  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.match(pdf.toString("latin1"), /FontFile2/);
});

test("analysis and generation routes enforce owner scope, bounded files, queueing and chapter reuse", async () => {
  const [analyze, status, retry, sql, generate, dashboard, context] = await Promise.all([
    readFile(new URL("../src/app/api/documents/analyze/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/documents/analyze/[analysisId]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/documents/analyze/[analysisId]/retry/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/0019_durable_pdf_analysis.sql", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/ai/generate/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/components/Dashboard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/ai/chapter-context.ts", import.meta.url), "utf8"),
  ]);
  assert.match(analyze, /PDF_MAX_FILE_BYTES/);
  assert.match(analyze, /source-pdfs/);
  assert.match(analyze, /file_hash/);
  assert.match(status, /eq\("owner_id", user\.id\)/);
  assert.match(retry, /failed_pages/);
  assert.match(sql, /unique \(analysis_id, page_number\)/);
  assert.match(sql, /security definer/);
  assert.match(generate, /eq\("chapter_id", chapterId\)/);
  assert.match(context, /Relevant source selection/);
  assert.match(dashboard, /value="fast"/);
  assert.match(dashboard, /value="balanced"/);
  assert.match(dashboard, /value="visual"/);
  assert.match(dashboard, /Retry failed pages/);
});
