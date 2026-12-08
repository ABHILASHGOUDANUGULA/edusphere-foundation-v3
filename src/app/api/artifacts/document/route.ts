import { createSupabaseServerClient } from "@/lib/supabase/server";

import { NextRequest, NextResponse } from 'next/server';
import PDFDocument from 'pdfkit';
import path from 'node:path';
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  VerticalAlign,
} from 'docx';

export const runtime = 'nodejs';

type DocumentRequest = {
  title: string;
  content: string;
  format: 'docx' | 'pdf';
  curriculum?: string;
  grade?: string;
  subject?: string;
  chapter?: string;
  resourceType?: string;
};

function cleanInlineMarkdown(value: string) {
  return value
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .trim();
}

function safeFilename(value: string) {
  return value
    .replace(/[^a-zA-Z0-9-_ ]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80) || 'edusphere-resource';
}

function unicodeFontRuns(value: string) {
  const runs: { text: string; options: { font: string } }[] = [];
  for (const character of value) {
    const font = /[\u0900-\u097f]/u.test(character) ? 'NotoSansDevanagari'
      : /[\u0c00-\u0c7f]/u.test(character) ? 'NotoSansTelugu'
        : 'NotoSans';
    const previous = runs[runs.length - 1];
    if (previous?.options.font === font) previous.text += character;
    else runs.push({ text: character, options: { font } });
  }
  return runs;
}

function writeUnicodePdfText(
  pdf: InstanceType<typeof PDFDocument>,
  value: string,
  options: { align?: 'left' | 'center' | 'right' | 'justify'; indent?: number; paragraphGap?: number } = {},
) {
  const runs = unicodeFontRuns(value);
  runs.forEach((run, index) => {
    pdf.font(run.options.font).text(run.text, {
      ...(index === 0 ? options : {}),
      continued: index < runs.length - 1,
    });
  });
  return pdf;
}

function makeWordParagraphs(content: string): (Paragraph | Table)[] {
  const lines = content.replace(/\r/g, '').split('\n');
  const elements: (Paragraph | Table)[] = [];

  let tableRows: string[][] = [];
  let isTableHeader = false;

  function flushTable() {
    if (tableRows.length === 0) return;
    const rows: TableRow[] = tableRows.map((cells, rowIndex) => {
      const isHeader = rowIndex === 0 && isTableHeader;
      return new TableRow({
        children: cells.map((cell) =>
          new TableCell({
            width: { size: Math.floor(9000 / Math.max(cells.length, 1)), type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 60, bottom: 60, left: 80, right: 80 },
            shading: isHeader ? { type: 'clear', fill: 'E8EDF5' } : undefined,
            children: [
              new Paragraph({
                children: [new TextRun({ text: cell, size: 20, bold: isHeader, color: isHeader ? '172554' : '263445' })],
                spacing: { after: 0 },
              }),
            ],
          })
        ),
      });
    });
    elements.push(new Table({ width: { size: 9000, type: WidthType.DXA }, rows, borders: {} }));
    tableRows = [];
    isTableHeader = false;
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();

    // Detect Markdown table row
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line
        .split('|')
        .map((cell) => cleanInlineMarkdown(cell))
        .filter(Boolean);

      // Skip separator rows (--- | ---)
      if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) {
        isTableHeader = tableRows.length === 1; // If we have exactly 1 row before separator, that's the header
        continue;
      }

      if (tableRows.length === 0) {
        // This could be a header row - we'll determine after seeing separator
      }

      tableRows.push(cells);
      continue;
    }

    // Non-table line: flush any pending table first
    if (tableRows.length > 0) {
      flushTable();
    }

    if (!line) {
      elements.push(new Paragraph({ text: '' }));
      continue;
    }

    if (/^[-*_]{3,}$/.test(line)) {
      elements.push(new Paragraph({ text: '' }));
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);

    if (heading) {
      const level = heading[1].length;
      const text = cleanInlineMarkdown(heading[2]);

      elements.push(
        new Paragraph({
          text,
          heading:
            level === 1
              ? HeadingLevel.HEADING_1
              : level === 2
                ? HeadingLevel.HEADING_2
                : HeadingLevel.HEADING_3,
          spacing: { before: 240, after: 120 },
        })
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      elements.push(
        new Paragraph({
          text: cleanInlineMarkdown(line.replace(/^[-*]\s+/, '')),
          bullet: { level: 0 },
          spacing: { after: 70 },
        })
      );
      continue;
    }

    const numbered = line.match(/^(\d+)[.)]\s+(.+)$/);

    if (numbered) {
      elements.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${numbered[1]}. `,
              bold: true,
              color: '334B87',
            }),
            new TextRun(cleanInlineMarkdown(numbered[2])),
          ],
          spacing: { after: 90 },
        })
      );
      continue;
    }

    elements.push(
      new Paragraph({
        children: [new TextRun(cleanInlineMarkdown(line))],
        alignment: AlignmentType.JUSTIFIED,
        spacing: { after: 110 },
      })
    );
  }

  // Flush any remaining table at end
  if (tableRows.length > 0) {
    flushTable();
  }

  return elements;
}

async function createWordDocument(input: DocumentRequest) {
  const metadata = [
    input.curriculum,
    input.grade,
    input.subject,
    input.chapter,
  ].filter(Boolean);

  const doc = new Document({
    creator: 'EDUSPHERE',
    title: input.title,
    description: 'Educational resource generated with EDUSPHERE',
    styles: {
      default: {
        document: {
          run: { font: { ascii: 'Noto Sans', hAnsi: 'Noto Sans', cs: 'Noto Sans Devanagari', eastAsia: 'Noto Sans Telugu' } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 900,
              right: 900,
              bottom: 900,
              left: 900,
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'EDUSPHERE',
                bold: true,
                color: '344B91',
                size: 30,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: input.title,
                bold: true,
                size: 34,
                color: '172554',
              }),
            ],
          }),
          ...(metadata.length
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 260 },
                  children: [
                    new TextRun({
                      text: metadata.join('  |  '),
                      color: '64748B',
                      size: 19,
                    }),
                  ],
                }),
              ]
            : []),
          new Paragraph({
            border: {
              bottom: {
                color: '344B91',
                style: 'single',
                size: 8,
                space: 1,
              },
            },
            spacing: { after: 220 },
          }),
          ...makeWordParagraphs(input.content),
          new Paragraph({
            spacing: { before: 300 },
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'Prepared with EDUSPHERE · Review before classroom use',
                color: '64748B',
                italics: true,
                size: 17,
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

async function createPdfDocument(input: DocumentRequest) {
  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4',
      margins: {
        top: 55,
        bottom: 55,
        left: 55,
        right: 55,
      },
      info: {
        Title: input.title,
        Author: 'EDUSPHERE',
        Subject: 'Educational Resource',
      },
    });
    pdf.registerFont('NotoSans', path.join(process.cwd(), 'public', 'fonts', 'NotoSans.ttf'));
    pdf.registerFont('NotoSansDevanagari', path.join(process.cwd(), 'public', 'fonts', 'NotoSansDevanagari.ttf'));
    pdf.registerFont('NotoSansTelugu', path.join(process.cwd(), 'public', 'fonts', 'NotoSansTelugu.ttf'));

    const chunks: Buffer[] = [];

    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    pdf.fillColor('#344B91').fontSize(12);
    writeUnicodePdfText(pdf, 'EDUSPHERE', { align: 'center' });

    pdf.moveDown(0.7);

    pdf.fillColor('#172554').fontSize(21);
    writeUnicodePdfText(pdf, input.title, { align: 'center' });

    const metadata = [
      input.curriculum,
      input.grade,
      input.subject,
      input.chapter,
    ].filter(Boolean);

    if (metadata.length) {
      pdf.moveDown(0.5);
      pdf.fillColor('#64748B').fontSize(9);
      writeUnicodePdfText(pdf, metadata.join('  |  '), { align: 'center' });
    }

    pdf.moveDown(1);
    pdf.strokeColor('#344B91')
      .lineWidth(1)
      .moveTo(55, pdf.y)
      .lineTo(540, pdf.y)
      .stroke();

    pdf.moveDown(1);

    const lines = input.content.replace(/\r/g, '').split('\n');

    for (const rawLine of lines) {
      const line = rawLine.trim();

      if (!line) {
        pdf.moveDown(0.45);
        continue;
      }

      if (/^[-*_]{3,}$/.test(line)) {
        pdf.moveDown(0.5);
        continue;
      }

      const heading = line.match(/^(#{1,3})\s+(.+)$/);

      if (heading) {
        const level = heading[1].length;
        pdf.moveDown(0.5).fillColor('#263777').fontSize(level === 1 ? 16 : level === 2 ? 13 : 11);
        writeUnicodePdfText(pdf, cleanInlineMarkdown(heading[2]), { paragraphGap: 4 });
        pdf.moveDown(0.25);
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        pdf.fillColor('#263445').fontSize(10);
        writeUnicodePdfText(pdf, `•  ${cleanInlineMarkdown(line.replace(/^[-*]\s+/, ''))}`, { indent: 12, paragraphGap: 5 });
        continue;
      }

      const numbered = line.match(/^(\d+)[.)]\s+(.+)$/);

      if (numbered) {
        pdf.fillColor('#263445').fontSize(10);
        writeUnicodePdfText(pdf, `${numbered[1]}.  ${cleanInlineMarkdown(numbered[2])}`, { indent: 8, paragraphGap: 5 });
        continue;
      }

      if (line.startsWith('|')) {
        const cells = line
          .split('|')
          .map((cell) => cleanInlineMarkdown(cell))
          .filter(Boolean);

        if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) {
          continue;
        }

        pdf.fillColor('#334155').fontSize(8);
        writeUnicodePdfText(pdf, cells.join('     |     '), { paragraphGap: 5 });
        continue;
      }

      pdf.fillColor('#263445').fontSize(10);
      writeUnicodePdfText(pdf, cleanInlineMarkdown(line), { align: 'left', paragraphGap: 5 });
    }

    pdf.moveDown(1.5);
    pdf.fillColor('#64748B').fontSize(8);
    writeUnicodePdfText(pdf, 'Prepared with EDUSPHERE · Review before classroom use', { align: 'center' });

    pdf.end();
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const input = (await request.json()) as DocumentRequest;

    if (
      !input.title?.trim() ||
      !input.content?.trim() ||
      !['docx', 'pdf'].includes(input.format)
    ) {
      return NextResponse.json(
        { error: 'A title, content and valid format (docx or pdf) are required.' },
        { status: 400 }
      );
    }

    if (input.title.length > 200 || input.content.length > 500000) {
      return NextResponse.json(
        { error: 'The document title or content exceeds the allowed size.' },
        { status: 413 }
      );
    }

    const filename = safeFilename(input.title);

    if (input.format === 'docx') {
      const buffer = await createWordDocument(input);

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="${filename}.docx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const buffer = await createPdfDocument(input);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('EDUSPHERE document generation error:', error);

    return NextResponse.json(
      { error: 'Document generation failed. Check the server terminal.' },
      { status: 500 }
    );
  }
}
