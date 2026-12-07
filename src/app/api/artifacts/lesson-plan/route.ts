import { createSupabaseServerClient } from "@/lib/supabase/server";

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  SectionType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';

export const runtime = 'nodejs';

type Concept = {
  name?: string;
  source?: 'Self' | 'Resource Pool' | '';
  content?: string;
  outcomes?: string;
  strategies?: string;
  skillsValues?: string;
  integration?: string;
  assessment?: string;
  resources?: string;
  extension?: string;
  competencyQuestions?: string;
  homework?: string;
};

type LessonPlanInput = {
  schoolName?: string;
  date?: string;
  classSection?: string;
  subject?: string;
  lesson?: string;
  periodsRequired?: string;
  commencementDate?: string;
  estimatedFrom?: string;
  estimatedTo?: string;
  completionDate?: string;
  enrolledStudents?: string;
  developer?: string;
  concepts?: Concept[];
  reflections?: string[];
  remedialPeriods?: string;
  remedialConcepts?: string;
};

const conceptInputSchema = z.object({
  name: z.string().max(240).optional(), source: z.enum(['Self', 'Resource Pool', '']).optional(),
  content: z.string().max(4_000).optional(), outcomes: z.string().max(2_000).optional(),
  strategies: z.string().max(2_000).optional(), skillsValues: z.string().max(2_000).optional(),
  integration: z.string().max(2_000).optional(), assessment: z.string().max(2_000).optional(),
  resources: z.string().max(2_000).optional(), extension: z.string().max(2_000).optional(),
  competencyQuestions: z.string().max(2_000).optional(), homework: z.string().max(2_000).optional(),
});
const lessonPlanInputSchema = z.object({
  schoolName: z.string().max(240).optional(), date: z.string().max(40).optional(),
  classSection: z.string().max(120).optional(), subject: z.string().max(160).optional(), lesson: z.string().max(300).optional(),
  periodsRequired: z.string().max(80).optional(), commencementDate: z.string().max(80).optional(),
  estimatedFrom: z.string().max(80).optional(), estimatedTo: z.string().max(80).optional(),
  completionDate: z.string().max(80).optional(), enrolledStudents: z.string().max(80).optional(),
  developer: z.string().max(240).optional(), concepts: z.array(conceptInputSchema).max(12).optional(),
  reflections: z.array(z.string().max(2_000)).max(12).optional(),
  remedialPeriods: z.string().max(80).optional(), remedialConcepts: z.string().max(2_000).optional(),
});

const PAGE1_WIDTH = 10606;
const PAGE2_WIDTH = 12800;

const border = {
  style: BorderStyle.SINGLE,
  size: 5,
  color: '555555',
};

const borders = {
  top: border,
  bottom: border,
  left: border,
  right: border,
  insideHorizontal: border,
  insideVertical: border,
};

function textParagraph(
  value: string,
  options: {
    bold?: boolean;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    color?: string;
  } = {}
) {
  return new Paragraph({
    alignment: options.align ?? AlignmentType.LEFT,
    spacing: { before: 25, after: 25 },
    children: [
      new TextRun({
        text: value || ' ',
        bold: options.bold ?? false,
        size: options.size ?? 18,
        color: options.color ?? '222222',
        font: 'Nirmala UI',
      }),
    ],
  });
}

function makeCell(
  value: string,
  options: {
    header?: boolean;
    width?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  } = {}
) {
  return new TableCell({
    width: options.width
      ? { size: options.width, type: WidthType.DXA }
      : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: {
      top: 65,
      bottom: 65,
      left: 75,
      right: 75,
    },
    shading: options.header
      ? { type: ShadingType.CLEAR, fill: 'E8EDF5' }
      : undefined,
    children: [
      textParagraph(value, {
        bold: options.header,
        size: options.header ? 16 : 17,
        align: options.align,
      }),
    ],
  });
}

function makeRow(
  values: string[],
  header = false,
  widths?: number[]
) {
  return new TableRow({
    children: values.map((value, index) =>
      makeCell(value, {
        header,
        width: widths?.[index],
        align: header ? AlignmentType.CENTER : AlignmentType.LEFT,
      })
    ),
  });
}

function makeTable(
  rows: TableRow[],
  width: number,
  columnWidths?: number[]
) {
  return new Table({
    width: { size: width, type: WidthType.DXA },
    columnWidths,
    borders,
    rows,
  });
}

function sectionTitle(value: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 110, after: 65 },
    children: [
      new TextRun({
        text: value,
        bold: true,
        size: 20,
        font: 'Nirmala UI',
      }),
    ],
  });
}

function getConcepts(input: LessonPlanInput): Concept[] {
  if (input.concepts?.length) return input.concepts;

  return [
    {
      name: 'Introduction to the Chapter',
      content: 'Overview of the primary concepts and learning objectives.',
      outcomes: 'Students will be able to identify the core themes.',
      strategies: 'Direct instruction and classroom discussion.',
      skillsValues: 'Critical thinking and collaboration.',
      integration: 'Connected with previous lessons.',
      assessment: 'Oral questioning.',
      resources: 'Textbook and whiteboard.',
      extension: 'Real-world examples.',
      competencyQuestions: 'What are the main goals?',
      homework: 'Read the first section.',
    },
    {
      name: 'Core Concepts & Exploration',
      content: 'Detailed exploration of the main topic.',
      outcomes: 'Detailed understanding of the subject matter.',
      strategies: 'Group activity and exploration.',
      skillsValues: 'Problem solving.',
      integration: 'Interdisciplinary links.',
      assessment: 'Worksheet.',
      resources: 'Activity kits.',
      extension: 'Advanced reading.',
      competencyQuestions: 'How does this apply?',
      homework: 'Complete exercise A.',
    },
  ];
}

// PAGE 1: PORTRAIT — LESSON PLAN ORGANIZER

function makeGeneralFacts(input: LessonPlanInput) {
  const widths = [2250, 3053, 2250, 3053];

  const fields: Array<[string, string]> = [
    ['कक्षा एवं अनुभाग:\nCLASS & SECTION:', input.classSection || ''],
    ['विषय:\nSUBJECT:', input.subject || ''],
    ['पाठ/अध्याय/इकाई:\nLESSON/CHAPTER/UNIT:', input.lesson || ''],
    ['प्रारम्भ तिथि:\nDATE OF COMMENCEMENT:', input.commencementDate || ''],
    ['आवश्यक अवधियों की संख्या:\nNO. OF PERIODS REQUIRED:', input.periodsRequired || ''],
    ['अनुमानित समय अवधि — FROM:', input.estimatedFrom || ''],
    ['अनुमानित समय अवधि — TO:', input.estimatedTo || ''],
    ['समापन की वास्तविक तिथि:\nACTUAL DATE OF COMPLETION:', input.completionDate || ''],
    ['नामांकित छात्रों की संख्या:\nNO. OF ENROLLED STUDENTS:', input.enrolledStudents || ''],
    [' ', ''],
  ];

  const rows: TableRow[] = [];

  for (let i = 0; i < fields.length; i += 2) {
    const left = fields[i];
    const right = fields[i + 1];

    rows.push(
      new TableRow({
        children: [
          makeCell(left[0], { header: true, width: widths[0] }),
          makeCell(left[1], { width: widths[1] }),
          makeCell(right[0], { header: true, width: widths[2] }),
          makeCell(right[1], { width: widths[3] }),
        ],
      })
    );
  }

  return makeTable(rows, PAGE1_WIDTH, widths);
}

function makeSourceAndDeveloper(input: LessonPlanInput) {
  const concepts = getConcepts(input);
  const leftWidth = 5303;
  const rightWidth = PAGE1_WIDTH - leftWidth;

  const sourceText = concepts
    .map((concept, index) => {
      const self = concept.source === 'Self' ? '☑' : '☐';
      const pool = concept.source === 'Resource Pool' ? '☑' : '☐';

      return [
        `संकल्पना ${index + 1}: ${concept.name || `Concept ${index + 1}`}`,
        `Concept ${index + 1}:  SELF ${self}     RESOURCE POOL ${pool}`,
      ].join('\n');
    })
    .join('\n\n');

  const developerText = [
    'पाठ योजना विकासक  Lesson Plan Developer',
    input.developer || '',
    '',
    ...concepts.map(
      (concept, index) =>
        `संकल्पना ${index + 1}: ${concept.name || `Concept ${index + 1}`}`
    ),
  ].join('\n');

  return makeTable(
    [
      new TableRow({
        children: [
          makeCell(
            `पाठ योजना का स्रोत  Source of the Lesson Plan\n\n${sourceText}`,
            { width: leftWidth }
          ),
          makeCell(developerText, { width: rightWidth }),
        ],
      }),
    ],
    PAGE1_WIDTH,
    [leftWidth, rightWidth]
  );
}

function makeReflectionTable(input: LessonPlanInput) {
  const questions = [
    'क्या कक्षा के सभी विद्यार्थी गतिविधियों में शामिल थे?\nWere all students engaged in all activities?',
    'क्या विद्यार्थियों की समझ जाँचने के लिए पूछे गए प्रश्न उपयुक्त थे?\nWere the questions posed to test students’ understanding appropriate?',
    'क्या मैं विभिन्न चरणों को सफलतापूर्वक पूरा करने में सक्षम था/थी?\nWas I able to move through the various stages successfully?',
    'क्या मैं समय का ध्यान रख पाया/पाई?\nWas I able to keep time?',
    'योजना का कार्यान्वयन कितना संतोषजनक रहा?\nHow satisfactory has been the implementation of the plan?',
    'क्या मुझे योजना में किसी संशोधन की आवश्यकता है?\nDo I need any modifications to the plan?',
  ];

  const widths = [6500, PAGE1_WIDTH - 6500];

  const rows = [
    makeRow(
      [
        'शिक्षक द्वारा आत्म-मूल्यांकन  SELF-ASSESSMENT BY THE TEACHER',
        'टिप्पणी / RESPONSE',
      ],
      true,
      widths
    ),
    ...questions.map((question, index) =>
      makeRow(
        [question, input.reflections?.[index] || ''],
        false,
        widths
      )
    ),
  ];

  return makeTable(rows, PAGE1_WIDTH, widths);
}

function makeRemedialTable(input: LessonPlanInput) {
  const widths = [6500, PAGE1_WIDTH - 6500];

  return makeTable(
    [
      makeRow(
        [
          'आवश्यक अवधियों की संख्या\nNo. of periods required',
          input.remedialPeriods || '',
        ],
        false,
        widths
      ),
      makeRow(
        [
          'अवधारणा/अवधारणाएँ जिनके लिए उपचारात्मक कक्षाओं की आवश्यकता है\nConcept/s for which remedial classes are required',
          input.remedialConcepts || '',
        ],
        false,
        widths
      ),
    ],
    PAGE1_WIDTH,
    widths
  );
}

function makeOrganizerPage(input: LessonPlanInput) {
  return [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 15 },
      children: [
        new TextRun({
          text: `दिनांक DATE: ${input.date || '________________'}`,
          size: 17,
          font: 'Nirmala UI',
        }),
      ],
    }),

    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 90 },
      children: [
        new TextRun({
          text: '33. पाठ योजना आयोजक  LESSON PLAN ORGANIZER',
          bold: true,
          size: 23,
          font: 'Nirmala UI',
        }),
      ],
    }),

    sectionTitle('सामान्य तथ्य  GENERAL FACTS'),
    makeGeneralFacts(input),

    makeSourceAndDeveloper(input),

    sectionTitle('शिक्षण के बाद चिंतन  POST TEACHING REFLECTION'),
    makeReflectionTable(input),

    sectionTitle('सुधारात्मक योजना  PLANNING FOR REMEDIAL'),
    makeRemedialTable(input),

    new Paragraph({
      spacing: { before: 430, after: 60 },
      children: [
        new TextRun({
          text: '____________________________                         ____________________________',
          size: 18,
        }),
      ],
    }),

    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: 'शिक्षक/शिक्षिका के हस्ताक्षर  SIGNATURE OF THE TEACHER                    प्राचार्य के हस्ताक्षर  SIGNATURE OF THE PRINCIPAL',
          bold: true,
          size: 14,
          font: 'Nirmala UI',
        }),
      ],
    }),
  ];
}

// PAGE 2: LANDSCAPE — ONE CONTINUOUS SEVEN-COLUMN TABLE

function makePlanningPage(input: LessonPlanInput) {
  const concepts = getConcepts(input);

  const widths = [
  2050,
  1850,
  1750,
  1850,
  1750,
  1750,
  1800,
];

  const headers = [
    'अवधारणा / पाठ्यचर्या लक्ष्य\nConcepts / Curricular Goals (CG1–13)',
    'दक्षताएँ / सीखने के परिणाम\nCompetencies / Learning Outcomes (NCERT)',
    'शैक्षणिक रणनीतियाँ\nPedagogical Strategies (Story telling, Theatre, Toy based, Experiential)',
    '21वीं सदी के कौशल / मूल्य शिक्षा / व्यावसायिक कौशल\n21st Century Skills / Value Education / Vocational Skills',
    'अन्य विषयों के साथ एकीकरण\nIntegration with other subjects',
    'मूल्यांकन (आइटम प्रारूप)\nAssessment (Item Format)',
    'संसाधन (डिजिटल/भौतिक)\nResources (Digital/Physical)',
  ];

  const mainRows = concepts.map((concept, index) =>
    makeRow(
      [
        concept.content || concept.name || `Concept ${index + 1}`,
        concept.outcomes || '',
        concept.strategies || '',
        concept.skillsValues || '',
        concept.integration || '',
        concept.assessment || '',
        concept.resources || '',
      ],
      false,
      widths
    )
  );

  // These three headings are placed below columns 5, 6 and 7.
  // The first four columns remain blank in these rows.
  const extensionAssessmentHomeworkHeader = makeRow(
    [
      '',
      '',
      '',
      '',
      'विस्तार / वास्तविक जीवन अनुप्रयोग\nExtension / Real Life Applications',
      'योग्यता आधारित\nCompetency Based',
      'गृहकार्य\nHomework',
    ],
    true,
    widths
  );

  const extensionAssessmentHomeworkRows = concepts.map((concept) =>
    makeRow(
      [
        '',
        '',
        '',
        '',
        concept.extension || '',
        concept.competencyQuestions || '',
        concept.homework || '',
      ],
      false,
      widths
    )
  );

  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 65 },
      children: [
        new TextRun({
          text: 'सामग्री CONTENT  —  DETAILED LESSON PLANNING',
          bold: true,
          size: 22,
          font: 'Nirmala UI',
        }),
      ],
    }),

    textParagraph(
      `CLASS: ${input.classSection || '________'}     SUBJECT: ${input.subject || '________'}     LESSON: ${input.lesson || '________'}`,
      { bold: true, size: 17 }
    ),

    makeTable(
      [
        makeRow(headers, true, widths),
        ...mainRows,
        extensionAssessmentHomeworkHeader,
        ...extensionAssessmentHomeworkRows,
      ],
      PAGE2_WIDTH,
      widths
    ),
  ];
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const parsed = lessonPlanInputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const details = parsed.error.issues.slice(0, 8).map((issue) => `${issue.path.join('.') || 'request'}: ${issue.message}`);
      return NextResponse.json({ error: 'Invalid KVS lesson plan fields.', details }, { status: 400 });
    }
    const input = parsed.data as LessonPlanInput;
    const concepts = getConcepts(input);

    if (concepts.length > 12) {
      return NextResponse.json(
        { error: 'A maximum of 12 concepts can be included in one lesson plan.' },
        { status: 400 }
      );
    }

    const doc = new Document({
      creator: 'EDUSPHERE',
      title: `KVS Lesson Plan - ${input.lesson || 'Lesson Plan'}`,
      description: 'KVS Lesson Plan Organizer and Detailed Planning',
      
sections: [
  {
    properties: {
      page: {
        size: {
          width: 11906,
          height: 16838,
        },
        margin: {
          top: 550,
          bottom: 550,
          left: 650,
          right: 650,
        },
      },
    },
    children: makeOrganizerPage(input),
  },
  {
    properties: {
      type: SectionType.NEXT_PAGE,
      page: {
        size: {
          width: 16838,
          height: 11906,
        },
        margin: {
          top: 500,
          bottom: 500,
          left: 500,
          right: 500,
        },
      },
    },
    children: makePlanningPage(input),
  },
],

    });

    const buffer = await Packer.toBuffer(doc);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition':
          'attachment; filename="EDUSPHERE-KVS-Lesson-Plan.docx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('KVS lesson plan generation error:', error);

    return NextResponse.json(
      { error: 'Lesson plan generation failed. Check the VS Code terminal.' },
      { status: 500 }
    );
  }
}
