import { NextRequest, NextResponse } from "next/server";
import {
  generateBatchSummaryWithAI,
  interpretUnparsedRowsWithAI,
} from "@/lib/ai-service";
import { getAllData, saveImportBatch } from "@/lib/db";
import { parseCsvText, parseSpreadsheetBuffer } from "@/lib/parser";
import { getSamplePromoCsv } from "@/lib/reference-data";
import { runValidationEngine } from "@/lib/validation-engine";
import type { RawPromoRow } from "@/types/promo";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let rawRows: RawPromoRow[] = [];
    let nomeArquivo = "promocoes_semana.csv";
    let dataReferencia = "2026-11-30";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const refInput = String(form.get("dataReferencia") || "2026-11-30").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(refInput)) {
        dataReferencia = refInput;
      }
      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: "Envie um arquivo Excel (.xlsx) ou CSV (.csv)." },
          { status: 400 }
        );
      }
      nomeArquivo = file.name;
      const buf = await file.arrayBuffer();
      rawRows = parseSpreadsheetBuffer(buf, file.name);
    } else {
      const body = (await req.json()) as {
        useSample?: boolean;
        dataReferencia?: string;
      };
      if (body.dataReferencia && /^\d{4}-\d{2}-\d{2}$/.test(body.dataReferencia)) {
        dataReferencia = body.dataReferencia;
      }
      if (!body.useSample) {
        return NextResponse.json(
          { error: "Envie uma planilha válida para importar." },
          { status: 400 }
        );
      }
      rawRows = parseCsvText(getSamplePromoCsv());
    }

    if (rawRows.length === 0) {
      return NextResponse.json(
        {
          error:
            "Nenhuma linha de promoção encontrada. Verifique se a planilha possui cabeçalho e dados.",
        },
        { status: 400 }
      );
    }

    const all = await getAllData();
    const existingKeys = all.cadastradas.map((c) => ({
      cod_produto: c.cod_produto,
      cod_filial: c.cod_filial,
      preco_promocional: c.preco_promocional,
      data_inicio: c.data_inicio,
      data_fim: c.data_fim,
      id_linha: c.id_linha,
    }));

    // Pass 1: Deterministic engine
    let engineRes = runValidationEngine(
      rawRows,
      all.produtos,
      all.filiais,
      dataReferencia,
      existingKeys
    );

    // Optional AI fallback ONLY for unparseable formats or non-exact empty-code matches
    if (engineRes.unparsedForAi.length > 0) {
      const aiFallbacks = await interpretUnparsedRowsWithAI(
        engineRes.unparsedForAi,
        all.produtos,
        all.filiais,
        dataReferencia
      );
      if (Object.keys(aiFallbacks).length > 0) {
        engineRes = runValidationEngine(
          rawRows,
          all.produtos,
          all.filiais,
          dataReferencia,
          existingKeys,
          aiFallbacks
        );
      }
    }

    const revisao = engineRes.excecoes.filter(
      (e) => e.status === "REVISAO_HUMANA"
    );
    const rejeitadas = engineRes.excecoes.filter(
      (e) => e.status === "REJEITADA"
    );

    const countBy = (arr: typeof engineRes.excecoes) => {
      const m = new Map<string, number>();
      for (const x of arr) {
        m.set(x.motivo_principal, (m.get(x.motivo_principal) || 0) + 1);
      }
      return [...m.entries()]
        .map(([motivo, quantidade]) => ({ motivo, quantidade }))
        .sort((a, b) => b.quantidade - a.quantidade);
    };

    // Compute worst active branch for executive summary
    const activeCodes = new Set(
      all.filiais.filter((f) => f.situacao === "ativa").map((f) => f.cod_filial)
    );
    const filAgg = new Map<string, { nome: string; total: number; prob: number }>();
    for (const c of engineRes.cadastradas) {
      if (!activeCodes.has(c.cod_filial)) continue;
      const cur = filAgg.get(c.cod_filial) || { nome: c.nome_filial, total: 0, prob: 0 };
      cur.total += 1;
      filAgg.set(c.cod_filial, cur);
    }
    for (const e of engineRes.excecoes) {
      if (!e.cod_filial || !activeCodes.has(e.cod_filial)) continue;
      const cur = filAgg.get(e.cod_filial) || {
        nome: e.nome_filial || e.cod_filial,
        total: 0,
        prob: 0,
      };
      cur.total += 1;
      cur.prob += 1;
      filAgg.set(e.cod_filial, cur);
    }
    const worstFil = [...filAgg.values()]
      .filter((v) => v.total > 0)
      .map((v) => ({ nome: v.nome, taxa: Math.round((v.prob / v.total) * 100) }))
      .sort((a, b) => b.taxa - a.taxa)[0] ?? null;

    const topRejeicoes = countBy(rejeitadas);
    const topRevisoes = countBy(revisao);
    const totalNormalizadas = engineRes.cadastradas.filter(
      (c) => c.foi_normalizada
    ).length;

    const resumoIa = await generateBatchSummaryWithAI({
      nomeArquivo,
      recebidas: rawRows.length,
      cadastradas: engineRes.cadastradas.length,
      revisao: revisao.length,
      rejeitadas: rejeitadas.length,
      topMotivosRejeicao: topRejeicoes.slice(0, 3),
      topMotivosRevisao: topRevisoes.slice(0, 3),
      filialMaisErros: worstFil,
    });

    const lote = await saveImportBatch({
      nomeArquivo,
      dataReferencia,
      resumoIa,
      cadastradas: engineRes.cadastradas,
      excecoes: engineRes.excecoes,
    });

    return NextResponse.json({
      lote,
      totais: {
        recebidas: rawRows.length,
        cadastradas: engineRes.cadastradas.length,
        revisao: revisao.length,
        rejeitadas: rejeitadas.length,
        normalizadas: totalNormalizadas,
      },
      resumoIa,
      topRejeicoes,
      topRevisoes,
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Erro ao processar a planilha.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
