import { NextRequest, NextResponse } from "next/server";
import { getDashboardMetrics } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const data = await getDashboardMetrics({
      loteId: sp.get("loteId") || undefined,
      filial: sp.get("filial") || undefined,
      produto: sp.get("produto") || undefined,
      dataInicio: sp.get("dataInicio") || undefined,
      dataFim: sp.get("dataFim") || undefined,
    });
    return NextResponse.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao carregar dashboard";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
