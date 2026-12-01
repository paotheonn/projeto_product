import { NextRequest, NextResponse } from "next/server";
import { resolveReviewItem, type ReviewEdits } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      acao?: "aprovar" | "rejeitar";
      edits?: ReviewEdits;
    };
    if (body.acao !== "aprovar" && body.acao !== "rejeitar") {
      return NextResponse.json(
        { error: "Informe a ação: aprovar ou rejeitar." },
        { status: 400 }
      );
    }
    const result = await resolveReviewItem(id, body.acao, body.edits);
    return NextResponse.json(result);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Erro ao registrar decisão.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
