
import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker } from "tesseract.js";
import {
  createCanvas,
  DOMMatrix,
  ImageData,
  Path2D,
} from "@napi-rs/canvas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_PAGES = 100;
const MAX_EXTRACTED_CHARACTERS = 300_000;
const OCR_RENDER_SCALE = 1.5;

type ExtractedPage = {
  pageNumber: number;
  text: string;
  method: "PDF text" | "OCR" | "No text found";
};

const pdfWorkerPath = path.join(
  process.cwd(),
  "node_modules",
  "pdfjs-dist",
  "legacy",
  "build",
  "pdf.worker.mjs"
);

if (fs.existsSync(pdfWorkerPath)) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(pdfWorkerPath).href;
} else {
  // Fallback to CDN worker for non-standard node_modules deployment environments
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
}
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please upload a PDF file." },
        { status: 400 }
      );
    }

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      return NextResponse.json(
        { error: "Only PDF files are supported." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "The PDF must be smaller than 20 MB and cannot be empty." },
        { status: 400 }
      );
    }

    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    const signature = new TextDecoder().decode(bytes.slice(0, 5));

    if (signature !== "%PDF-") {
      return NextResponse.json(
        { error: "The uploaded file is not a valid PDF." },
        { status: 400 }
      );
    }

    // Make native canvas APIs available to PDF.js.
    const canvasGlobals = globalThis as unknown as Record<
  string,
  unknown
>;

canvasGlobals.DOMMatrix ??= DOMMatrix;
canvasGlobals.ImageData ??= ImageData;
canvasGlobals.Path2D ??= Path2D;

    loadingTask = pdfjsLib.getDocument({
  data: bytes,
  useSystemFonts: true,
});

    const pdf = await loadingTask.promise;

    if (pdf.numPages > MAX_PAGES) {
      return NextResponse.json(
        {
          error: `This version supports a maximum of ${MAX_PAGES} pages per PDF.`,
        },
        { status: 400 }
      );
    }

    const pages: ExtractedPage[] = [];
    let totalCharacters = 0;
    let ocrPages = 0;
    let textPages = 0;

    for (
      let pageNumber = 1;
      pageNumber <= pdf.numPages &&
      totalCharacters < MAX_EXTRACTED_CHARACTERS;
      pageNumber++
    ) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();

      let pageText = textContent.items
        .filter(
          (item): item is typeof item & { str: string } =>
            "str" in item && typeof item.str === "string"
        )
        .map((item) => item.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      let method: ExtractedPage["method"] = "PDF text";

      // If the page contains very little selectable text,
      // render it and use OCR to recognise printed text.
      if (pageText.length < 30) {
        try {
          if (!worker) {
            worker = await createWorker("eng+hin+tel");
          }

          const viewport = page.getViewport({
            scale: OCR_RENDER_SCALE,
          });

          const width = Math.ceil(viewport.width);
          const height = Math.ceil(viewport.height);

          const canvas = createCanvas(width, height);
          const context = canvas.getContext("2d");

          await page.render({
  canvas: canvas as unknown as HTMLCanvasElement,
  canvasContext:
    context as unknown as CanvasRenderingContext2D,
  viewport,
}).promise;

          const imageBuffer = canvas.toBuffer("image/png");
          const recognition = await worker.recognize(imageBuffer);

          const ocrText = recognition.data.text
            .replace(/\s+/g, " ")
            .trim();

          if (ocrText.length > pageText.length) {
            pageText = ocrText;
            method = "OCR";
            ocrPages++;
          } else if (pageText.length > 0) {
            textPages++;
          } else {
            method = "No text found";
          }
        } catch (ocrError) {
          console.error(
            `OCR failed on page ${pageNumber}:`,
            ocrError
          );

          method =
            pageText.length > 0 ? "PDF text" : "No text found";
        }
      } else {
        textPages++;
      }

      pages.push({
        pageNumber,
        text: pageText,
        method,
      });

      totalCharacters += pageText.length;

      await page.cleanup();
    }

    const extractedText = pages
      .map(
        (page) =>
          `--- Page ${page.pageNumber} (${page.method}) ---\n${page.text}`
      )
      .join("\n\n")
      .slice(0, MAX_EXTRACTED_CHARACTERS);

    const pagesWithText = pages.filter(
      (page) => page.text.length >= 20
    ).length;

    const needsOCR =
      pagesWithText < Math.ceil(pdf.numPages * 0.5);

    return NextResponse.json({
      success: true,
      fileName: file.name,
      fileSize: file.size,
      pageCount: pdf.numPages,
      pagesExtracted: pages.length,
      characterCount: extractedText.length,
      textPages,
      ocrPages,
      needsOCR,
      extractionMethod: "PDF text extraction and OCR",
      pages,
      extractedText,
      message: needsOCR
        ? "Some pages could not be read. Further OCR or manual review may be required."
        : "PDF text extraction and OCR completed.",
    });
  } catch (error) {
  console.error("PDF analysis error:", error);

  const errorDetails =
    error instanceof Error
      ? `${error.name}: ${error.message}\n${error.stack || ''}`
      : String(error);

  return NextResponse.json(
    {
      error: "PDF analysis failed.",
      details:
        process.env.NODE_ENV === "development"
          ? errorDetails
          : undefined,
    },
    { status: 500 }
  );
}
 finally {
    if (worker) {
      await worker.terminate().catch(console.error);
    }

    if (loadingTask) {
      await loadingTask.destroy().catch(console.error);
    }
  }
}
