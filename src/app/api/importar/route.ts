import { NextRequest, NextResponse } from "next/server";
import {
  generateBatchSummaryWithAI,
  interpretUnparsedRowsWithAI,
} from "@/lib/ai-service";
import { getAllData, saveImportBatch } from "@/lib/db";
import { parseCsvText, parseSpreadsheetBuffer } from "@/lib/parser";
import { getSamplePromoCsv } from "@/lib/reference-data";
import { runValidationEngine } from "@/lib/validation-engine";
import type {
  PromocaoCadastrada,
  PromocaoExcecao,
  RawPromoRow,
} from "@/types/promo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function countByMotivo(
  arr: Array<Pick<PromocaoExcecao, "motivo_principal">>
): Array<{ motivo: string; quantidade: number }> {
  const m = new Map<string, number>();
  for (const x of arr) {
    m.set(x.motivo_principal, (m.get(x.motivo_principal) || 0) + 1);
  }
  return [...m.entries()]
    .map(([motivo, quantidade]) => ({ motivo, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade);
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let rawRows: RawPromoRow[] = [];
    let nomeArquivo = "promocoes_semana.csv";
    let dataReferencia = "2026-11-30";
    let isPreview = false;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const refInput = String(form.get("dataReferencia") || "2026-11-30").trim();
      isPreview = String(form.get("preview") || "") === "true";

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
        commit?: boolean;
        preview?: boolean;
        useSample?: boolean;
        nomeArquivo?: string;
        dataReferencia?: string;
        resumoIa?: string;
        cadastradas?: Array<Omit<PromocaoCadastrada, "id" | "lote_id" | "criado_em">>;
        excecoes?: Array<Omit<PromocaoExcecao, "id" | "lote_id" | "criado_em">>;
      };

      if (body.dataReferencia && /^\d{4}-\d{2}-\d{2}$/.test(body.dataReferencia)) {
        dataReferencia = body.dataReferencia;
      }

      // Mode B: Commit staged & user-edited preview into database
      if (body.commit) {
        const stagedCad = Array.isArray(body.cadastradas)
          ? body.cadastradas
          : [];
        const stagedExc = Array.isArray(body.excecoes) ? body.excecoes : [];

        if (stagedCad.length === 0 && stagedExc.length === 0) {
          return NextResponse.json(
            { error: "Nenhuma promoção na prévia para confirmar." },
            { status: 400 }
          );
        }

        const fileName = body.nomeArquivo || "promocoes_semana.csv";
        const revisao = stagedExc.filter((e) => e.status === "REVISAO_HUMANA");
        const rejeitadas = stagedExc.filter((e) => e.status === "REJEITADA");
        const topRejeicoes = countByMotivo(rejeitadas);
        const topRevisoes = countByMotivo(revisao);
        const totalRecebidas = stagedCad.length + stagedExc.length;
        const totalNormalizadas = stagedCad.filter((c) => c.foi_normalizada).length;

        const resumoIa =
          body.resumoIa ||
          `Das ${totalRecebidas} promoções recebidas, ${stagedCad.length} foram cadastradas no ERP, ${revisao.length} aguardam revisão humana e ${rejeitadas.length} foram bloqueadas.`;

        const lote = await saveImportBatch({
          nomeArquivo: fileName,
          dataReferencia,
          resumoIa,
          cadastradas: stagedCad,
          excecoes: stagedExc,
        });

        return NextResponse.json({
          lote,
          totais: {
            recebidas: totalRecebidas,
            cadastradas: stagedCad.length,
            revisao: revisao.length,
            rejeitadas: rejeitadas.length,
            normalizadas: totalNormalizadas,
          },
          resumoIa,
          topRejeicoes,
          topRevisoes,
        });
      }

      isPreview = Boolean(body.preview);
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
    const worstFil =
      [...filAgg.values()]
        .filter((v) => v.total > 0)
        .map((v) => ({ nome: v.nome, taxa: Math.round((v.prob / v.total) * 100) }))
        .sort((a, b) => b.taxa - a.taxa)[0] ?? null;

    const topRejeicoes = countByMotivo(rejeitadas);
    const topRevisoes = countByMotivo(revisao);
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

    // Mode A: Dry-run preview (nothing written to DB yet)
    if (isPreview) {
      return NextResponse.json({
        preview: true,
        nomeArquivo,
        dataReferencia,
        resumoIa,
        totais: {
          recebidas: rawRows.length,
          cadastradas: engineRes.cadastradas.length,
          revisao: revisao.length,
          rejeitadas: rejeitadas.length,
          normalizadas: totalNormalizadas,
        },
        cadastradas: engineRes.cadastradas,
        excecoes: engineRes.excecoes,
        topRejeicoes,
        topRevisoes,
      });
    }

    // Mode C: Direct import fallback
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
