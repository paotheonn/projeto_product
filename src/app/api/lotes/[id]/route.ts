import { NextRequest, NextResponse } from "next/server";
import { deleteLote } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteLote(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao remover envio.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
