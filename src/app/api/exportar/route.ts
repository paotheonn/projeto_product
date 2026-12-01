import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getAllData } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const loteId = sp.get("loteId") || "ALL";
    const tab = sp.get("tab") || "all";

    const all = await getAllData();
    const byLote = <T extends { lote_id: string }>(arr: T[]) =>
      loteId && loteId !== "ALL" ? arr.filter((x) => x.lote_id === loteId) : arr;

    const cadastradas = byLote(all.cadastradas);
    const excecoes = byLote(all.excecoes);
    const revisao = excecoes.filter((e) => e.status === "REVISAO_HUMANA");
    const rejeitadas = excecoes.filter((e) => e.status === "REJEITADA");

    const wb = XLSX.utils.book_new();

    if (tab === "all" || tab === "cadastradas") {
      const sheetCad = XLSX.utils.json_to_sheet(
        cadastradas.map((c) => ({
          Linha: c.id_linha,
          "Código Produto": c.cod_produto,
          Produto: c.descricao_produto,
          Categoria: c.categoria,
          Filial: c.cod_filial,
          "Nome Filial": c.nome_filial,
          "Preço Atual (R$)": c.preco_atual,
          "Custo (R$)": c.custo,
          "Preço Promocional (R$)": c.preco_promocional,
          "Desconto (%)": c.desconto_pct,
          "Margem (%)": c.margem_pct,
          Início: c.data_inicio,
          Fim: c.data_fim,
          "Duração (dias)": c.duracao_dias,
          Solicitante: c.solicitante,
          Origem:
            c.origem_aprovacao === "revisao_humana"
              ? "Revisão humana"
              : c.foi_normalizada
                ? "Automática (normalizada)"
                : "Automática",
          Motivo: c.motivo_aprovacao,
        }))
      );
      XLSX.utils.book_append_sheet(wb, sheetCad, "Cadastradas");
    }

    if (tab === "all" || tab === "revisao") {
      const sheetRev = XLSX.utils.json_to_sheet(
        revisao.map((r) => ({
          Linha: r.id_linha,
          "Código Produto": r.cod_produto || "",
          "Código Sugerido": r.cod_produto_sugerido || "",
          Produto: r.descricao_produto,
          Filial: r.cod_filial || "",
          "Preço Promocional": r.preco_promocional ?? r.preco_raw,
          "Custo (R$)": r.custo ?? "",
          Início: r.data_inicio || r.data_inicio_raw,
          Fim: r.data_fim || r.data_fim_raw,
          Solicitante: r.solicitante,
          "Motivo Principal": r.motivo_principal,
          "Explicação": r.explicacao_ia,
        }))
      );
      XLSX.utils.book_append_sheet(wb, sheetRev, "Revisao Humana");
    }

    if (tab === "all" || tab === "rejeitadas") {
      const sheetRej = XLSX.utils.json_to_sheet(
        rejeitadas.map((r) => ({
          Linha: r.id_linha,
          "Código Produto": r.cod_produto || "",
          Produto: r.descricao_produto,
          Filial: r.cod_filial || "",
          "Preço Informado": r.preco_promocional ?? r.preco_raw,
          Início: r.data_inicio || r.data_inicio_raw,
          Fim: r.data_fim || r.data_fim_raw,
          Solicitante: r.solicitante,
          "Motivo Principal": r.motivo_principal,
          "Todos os Motivos": r.todos_motivos.map((m) => m.mensagem).join(" | "),
          "Explicação": r.explicacao_ia,
        }))
      );
      XLSX.utils.book_append_sheet(wb, sheetRej, "Rejeitadas");
    }

    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const fileName =
      tab === "all"
        ? "promocoes_resultado.xlsx"
        : `promocoes_${tab}.xlsx`;

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Erro ao exportar planilha Excel.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
