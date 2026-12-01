import { NextRequest, NextResponse } from "next/server";
import { getAllData } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const loteId = sp.get("loteId") || "ALL";
    const all = await getAllData();

    const filterLote = <T extends { lote_id: string }>(arr: T[]) =>
      loteId && loteId !== "ALL" ? arr.filter((x) => x.lote_id === loteId) : arr;

    const cadastradas = filterLote(all.cadastradas);
    const excecoes = filterLote(all.excecoes);
    const revisao = excecoes.filter((e) => e.status === "REVISAO_HUMANA");
    const rejeitadas = excecoes.filter((e) => e.status === "REJEITADA");

    return NextResponse.json({
      cadastradas,
      revisao,
      rejeitadas,
      lotes: all.lotes,
      produtos: all.produtos,
      filiais: all.filiais,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao carregar triagem";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
