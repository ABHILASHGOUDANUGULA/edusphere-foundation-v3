import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ error: "AI game generation is disabled. Administrators manage games in the manual Game Library." }, { status: 410 });
}
