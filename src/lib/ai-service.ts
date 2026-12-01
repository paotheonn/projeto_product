import { GoogleGenAI } from "@google/genai";
import type { Filial, Produto, RawPromoRow } from "@/types/promo";
import type { AiRowFallback } from "./validation-engine";

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GoogleGenAI({ apiKey: key });
}

function getModelName(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

/**
 * AI Role 1: Fallback parser ONLY for rows that deterministic rules could not parse
 * (e.g., unexpected date formats like "10 de dez", price text like "doze reais",
 * city names instead of branch codes, or fuzzy product matching when cod_produto is missing).
 * Every AI-interpreted value is strictly flagged for Human Review (H07).
 */
export async function interpretUnparsedRowsWithAI(
  unparsed: { id_linha: string; raw: RawPromoRow; camposPendentes: string[] }[],
  produtos: Produto[],
  filiais: Filial[],
  dataReferencia: string
): Promise<Record<string, AiRowFallback>> {
  if (unparsed.length === 0) return {};
  const ai = getGeminiClient();
  if (!ai) return {};

  try {
    const catalogSummary = produtos
      .map((p) => `${p.cod_produto}:${p.descricao}`)
      .join(" | ");
    const filiaisSummary = filiais
      .map((f) => `${f.cod_filial}:${f.nome} (${f.cidade}/${f.uf})`)
      .join(" | ");

    const prompt = `Você é um assistente de normalização de planilhas comerciais de um atacadista.
Data de referência da planilha: ${dataReferencia}.
Catálogo de produtos (codigo:descricao): ${catalogSummary}
Filiais (codigo:nome): ${filiaisSummary}

Analise APENAS as linhas abaixo que tinham campos fora do padrão e devolva JSON válido no formato:
{
  "ID_LINHA": {
    "preco_promocional": number | null,
    "data_inicio": "YYYY-MM-DD" | null,
    "data_fim": "YYYY-MM-DD" | null,
    "cod_filial": "F01" | null,
    "cod_produto_sugerido": "1001" | null,
    "nota": "Explicação curta em português de até 120 caracteres do que foi interpretado."
  }
}

Regras:
- Nunca invente valores ausentes. Se estiver realmente vazio ou impossível de inferir, devolva null.
- Responda SOMENTE com o JSON puro, sem markdown.

Linhas pendentes:
${JSON.stringify(unparsed, null, 2)}`;

    const response = await ai.models.generateContent({
      model: getModelName(),
      contents: prompt,
      config: { responseMimeType: "application/json", temperature: 0.1 },
    });

    const text = response.text?.trim();
    if (!text) return {};
    const parsed = JSON.parse(text) as Record<string, AiRowFallback>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    console.warn("[AI Fallback] Falha ao interpretar linhas via Gemini:", err);
    return {};
  }
}

/**
 * AI Role 2: Generate a concise, director-friendly 2-sentence executive summary
 * of the processed batch in plain Portuguese (graceful deterministic fallback if no key).
 */
export async function generateBatchSummaryWithAI(stats: {
  nomeArquivo: string;
  recebidas: number;
  cadastradas: number;
  revisao: number;
  rejeitadas: number;
  topMotivosRejeicao: { motivo: string; quantidade: number }[];
  topMotivosRevisao: { motivo: string; quantidade: number }[];
  filialMaisErros: { nome: string; taxa: number } | null;
}): Promise<string> {
  const fallbackSummary = (() => {
    const pctOk = stats.recebidas
      ? Math.round((stats.cadastradas / stats.recebidas) * 100)
      : 0;
    const topRej = stats.topMotivosRejeicao[0];
    const topFil = stats.filialMaisErros;
    const parts = [
      `Das ${stats.recebidas} promoções recebidas, ${stats.cadastradas} (${pctOk}%) foram aprovadas automaticamente e ${stats.revisao} aguardam confirmação humana.`,
    ];
    if (topRej) {
      parts.push(
        `O principal motivo de bloqueio foi "${topRej.motivo}" (${topRej.quantidade} casos)${
          topFil ? `, com maior incidência em ${topFil.nome} (${topFil.taxa}%).` : "."
        }`
      );
    }
    return parts.join(" ");
  })();

  const ai = getGeminiClient();
  if (!ai) return fallbackSummary;

  try {
    const prompt = `Escreva um resumo executivo curto (máximo 2 frases, português claro, sem jargão técnico, sem markdown e sem travessões) para um diretor de atacado sobre o resultado da validação desta planilha semanal de promoções:
${JSON.stringify(stats)}`;

    const response = await ai.models.generateContent({
      model: getModelName(),
      contents: prompt,
      config: { temperature: 0.2 },
    });

    const text = response.text?.trim().replace(/\s+/g, " ");
    return text && text.length > 20 ? text : fallbackSummary;
  } catch (err) {
    console.warn("[AI Summary] Fallback determinístico usado:", err);
    return fallbackSummary;
  }
}
