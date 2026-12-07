import { createSupabaseServerClient } from "@/lib/supabase/server";

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

export const runtime = 'nodejs';

const RESOURCE_TYPES = [
  'Lesson Plan', 'Worksheet', 'Student Notes', 'Assessment',
  'Learning Game', 'Mind Map', 'Presentation', 'Teaching Aid',
  'Lesson Plans', 'Worksheets', 'Teaching Learning Materials',
  'Assignments', 'Student Notes', 'Question Bank', 'Learning Games',
  'Activities', 'Projects', 'Presentations', 'Assessments',
] as const;

const requestSchema = z.object({
  resourceType: z.enum(RESOURCE_TYPES),
  curriculum: z.string().trim().max(120).optional(),
  grade: z.string().trim().min(1).max(80),
  subject: z.string().trim().min(1).max(120),
  chapter: z.string().trim().min(1).max(240),
  requirements: z.string().max(12_000).optional(),
  duration: z.string().trim().max(80).optional(),
  language: z.string().trim().max(80).optional(),
  extractedText: z.string().max(120_000).optional(),
});

export async function POST(request: NextRequest) {
  try {
    // API routes are excluded from the Next.js proxy matcher; authenticate here.
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const apiKey = process.env.FREELLMAPI_API_KEY;
    const baseUrl = process.env.FREELLMAPI_BASE_URL;
    const model = process.env.FREELLMAPI_MODEL || 'auto';

    if (!apiKey || !baseUrl) {
      return NextResponse.json(
        { error: 'FreeLLMAPI configuration missing. Check .env.local.' },
        { status: 500 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
    }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid generation request. Check required fields, lengths and resource type.' }, { status: 400 });
    }
    const { resourceType, curriculum, grade, subject, chapter, requirements, duration, language, extractedText } = parsed.data;

    const systemPrompt = `
You are EDUSPHERE AI, an expert educational resource developer.

Create accurate, practical and classroom-ready educational resources.

Requirements:
- Adapt content to the specified grade and subject.
- Use clear teacher-friendly language.
- Include measurable learning objectives.
- Include practical classroom activities.
- Include suitable assessment methods.
- Avoid fabricated textbook quotations and page numbers.
- Clearly identify assumptions where source information is missing.
- Use headings, tables and numbered lists where appropriate.
- Produce a complete first draft for teacher review.
${resourceType === 'Lesson Plan' ? '- Include observable learning objectives and success criteria, prior-knowledge activation, timed teacher/student steps, materials, formative checks, differentiated supports, closure and a brief reflection/check-for-understanding.' : ''}
${resourceType === 'Worksheet' ? '- Scaffold from accessible practice to transfer/challenge, vary question formats where suitable, leave learner response space, and include a separate answer key with brief reasoning.' : ''}
${resourceType === 'Assessment' ? '- Map items to objectives, balance recall/application/reasoning, show marks and directions, include an answer key or rubric, and add a short interpretation guide for next teaching steps.' : ''}
${resourceType === 'Student Notes' ? '- Use short sections, plain-language explanations, key vocabulary, worked examples where useful, retrieval questions and a concise recap.' : ''}
${resourceType === 'Mind Map' ? '- Present a clear central idea, hierarchical branches, concise node labels, meaningful cross-links and a plain-text accessible outline.' : ''}
${resourceType === 'Presentation' ? '- Structure each slide around one main idea, include concise on-slide text, teacher speaker notes, checks for understanding and descriptions of suggested visuals.' : ''}
${resourceType === 'Teaching Aid' ? '- Include a materials list, preparation, teacher steps, student interaction, low-cost alternatives, safety/accessibility adaptations and a way to check learning.' : ''}
${resourceType === 'Learning Game' ? '- For a Learning Game, follow the requested machine-readable game artifact format exactly; do not wrap the HTML document in Markdown.' : ''}
`;

    const safeExtractedText = typeof extractedText === "string"
      ? extractedText.slice(0, 120000)
      : "";

    const userPrompt = `
Create the following educational resource.

Resource type: ${resourceType}
Curriculum: ${curriculum || 'Not specified'}
Class: ${grade}
Subject: ${subject}
Chapter: ${chapter}
Duration: ${duration || 'Suggest a suitable duration'}
Language: ${language || 'English'}

Teacher requirements:
${typeof requirements === "string" ? requirements.slice(0, 12000) : 'Create a comprehensive classroom-ready resource.'}

Source chapter content (use this as the primary factual source; do not invent textbook details):
${safeExtractedText || "No extracted source text was supplied. Clearly state assumptions and avoid claiming textbook-specific facts."}

${resourceType === 'Learning Game' ? `GAME OUTPUT FORMAT:
- Return a complete playable single-file HTML document, without Markdown fences or commentary outside the document.
- Put all game styling and interaction code inside the HTML. Include clear instructions, an objective, learner feedback, scoring or progress, a restart control, keyboard and touch support, and an accessible text alternative.
- Use only the provided chapter facts for educational questions and feedback. Keep the game age-appropriate and usable on a classroom projector and mobile screen.
${typeof requirements === 'string' && requirements.includes('3D interactive learning scene') ? '- Build a lightweight 3D classroom learning scene with Three.js loaded from the official jsDelivr package CDN. Use simple geometry and interactions, provide a 2D/text fallback if WebGL is unavailable, and keep the main learning task usable without 3D.' : '- Build a polished 2D interactive learning game that works offline once the HTML file has been downloaded.'}
- Do not call external APIs, collect personal information, use cookies, or load remote images. Do not include trackers.` : ''}
`;

    const endpoint =
      `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
      }),
        signal: AbortSignal.timeout(300000),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      return NextResponse.json({ error: timedOut ? 'AI request timed out.' : 'Cannot connect to the configured AI service.' }, { status: 502 });
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      console.error('FreeLLMAPI response:', response.status, data);

      return NextResponse.json(
        {
          error:
            data?.error?.message ||
            data?.message ||
            `FreeLLMAPI error: HTTP ${response.status}`,
        },
        { status: 502 }
      );
    }

    const content = data?.choices?.[0]?.message?.content;

    if (typeof content !== 'string' || !content.trim()) {
      return NextResponse.json(
        { error: 'AI returned an empty response.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      content,
      model: data?.model || model,
    });

  } catch (error) {
    console.error('EDUSPHERE AI error:', error);

    return NextResponse.json(
      {
        error:
            'Unable to complete AI generation.',
      },
      { status: 500 }
    );
  }
}
