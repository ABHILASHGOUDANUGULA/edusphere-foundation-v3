import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ error: "AI game planning is disabled. Use the manual Game Library." }, { status: 410 });
}

export async function POST() {
  return NextResponse.json({ error: "AI game planning is disabled. Use the manual Game Library." }, { status: 410 });
}
