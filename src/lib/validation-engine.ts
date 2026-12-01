import type {
  Filial,
  NormalizationNote,
  Produto,
  PromocaoCadastrada,
  PromocaoExcecao,
  RawPromoRow,
  RuleIssue,
} from "@/types/promo";

export const MAX_PROMO_DURATION_DAYS = 30;

export interface AiRowFallback {
  preco_promocional?: number | null;
  data_inicio?: string | null;
  data_fim?: string | null;
  cod_filial?: string | null;
  cod_produto_sugerido?: string | null;
  nota?: string;
}

export interface ExistingPromoKey {
  cod_produto: string;
  cod_filial: string;
  preco_promocional: number;
  data_inicio: string;
  data_fim: string;
  id_linha: string;
}

export interface EngineOutput {
  cadastradas: Omit<PromocaoCadastrada, "id" | "lote_id" | "criado_em">[];
  excecoes: Omit<PromocaoExcecao, "id" | "lote_id" | "criado_em">[];
  unparsedForAi: {
    id_linha: string;
    raw: RawPromoRow;
    camposPendentes: string[];
  }[];
}

function parseIsoDateUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function diffDays(startIso: string, endIso: string): number {
  const ms =
    parseIsoDateUtc(endIso).getTime() - parseIsoDateUtc(startIso).getTime();
  return Math.round(ms / 86400000);
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizePrice(
  raw: string
): { value: number | null; note: NormalizationNote | null; unparseable: boolean } {
  if (!raw || !raw.trim()) {
    return { value: null, note: null, unparseable: false };
  }
  const trimmed = raw.trim();
  let cleaned = trimmed;
  let changed = trimmed !== raw;

  if (/R\$/i.test(cleaned)) {
    cleaned = cleaned.replace(/R\$/gi, "").trim();
    changed = true;
  }
  if (cleaned.includes(",")) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    changed = true;
  }

  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { value: null, note: null, unparseable: true };
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { value: null, note: null, unparseable: true };
  }

  const rounded = Math.round(num * 100) / 100;
  return {
    value: rounded,
    note: changed
      ? {
          campo: "preco_promocional",
          original: raw,
          normalizado: rounded.toFixed(2),
          origem: "regra_fixa",
        }
      : null,
    unparseable: false,
  };
}

export function normalizeDate(
  raw: string,
  campo: "data_inicio" | "data_fim"
): { value: string | null; note: NormalizationNote | null; unparseable: boolean } {
  if (!raw || !raw.trim()) {
    return { value: null, note: null, unparseable: false };
  }
  const s = raw.trim();

  // ISO: YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    if (!isValidCalendarDate(Number(y), Number(m), Number(d))) {
      return { value: null, note: null, unparseable: true };
    }
    return {
      value: s,
      note:
        s !== raw
          ? { campo, original: raw, normalizado: s, origem: "regra_fixa" }
          : null,
      unparseable: false,
    };
  }

  // BR: DD/MM/YYYY
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (brMatch) {
    const [, d, m, y] = brMatch;
    if (!isValidCalendarDate(Number(y), Number(m), Number(d))) {
      return { value: null, note: null, unparseable: true };
    }
    const iso = `${y}-${m}-${d}`;
    return {
      value: iso,
      note: { campo, original: raw, normalizado: iso, origem: "regra_fixa" },
      unparseable: false,
    };
  }

  return { value: null, note: null, unparseable: true };
}

function normalizeTextForMatch(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function formatBrl(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDateBr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function buildDeterministicExplanation(
  issues: RuleIssue[],
  row: {
    cod_produto: string | null;
    cod_produto_sugerido: string | null;
    descricao_produto: string;
    cod_filial: string | null;
    preco_promocional: number | null;
    custo: number | null;
    preco_atual: number | null;
    duracao_dias: number | null;
  }
): string {
  if (issues.length === 0) return "";
  const primary = issues[0];
  if (issues.length === 1) {
    return primary.detalhe || primary.mensagem;
  }
  const extra = issues
    .slice(1)
    .map((i) => i.categoria.toLowerCase())
    .join(", ");
  const base = primary.detalhe || primary.mensagem;
  return `${base} Também identificado: ${extra}.`;
}

/**
 * Pure deterministic validation engine.
 * Implements all agreed business rules:
 * - Auto-normalization of format dirt (spaces, lowercase branch, R$, comma, dd/mm/yyyy)
 * - Hard rejections (R01..R09)
 * - Human review ("tem certeza?") for ANY below-cost price, >30d duration,
 *   code/description mismatch, overlapping periods, empty code with catalog match,
 *   started-in-past still active, or AI-inferred fallback values.
 */
export function runValidationEngine(
  rawRows: RawPromoRow[],
  produtos: Produto[],
  filiais: Filial[],
  dataReferencia: string,
  existingPromos: ExistingPromoKey[] = [],
  aiFallbacks: Record<string, AiRowFallback> = {}
): EngineOutput {
  const prodByCode = new Map(produtos.map((p) => [p.cod_produto.trim(), p]));
  const prodByNormDesc = new Map(
    produtos.map((p) => [normalizeTextForMatch(p.descricao), p])
  );
  const filialByCode = new Map(
    filiais.map((f) => [f.cod_filial.trim().toUpperCase(), f])
  );

  interface WorkingRow {
    raw: RawPromoRow;
    cod: string;
    codSugerido: string | null;
    desc: string;
    filial: string;
    price: number | null;
    dIni: string | null;
    dFim: string | null;
    duracao: number | null;
    normNotes: NormalizationNote[];
    issues: RuleIssue[];
    prod: Produto | null;
    filObj: Filial | null;
    usedAiFallback: boolean;
  }

  const unparsedForAi: EngineOutput["unparsedForAi"] = [];
  const working: WorkingRow[] = [];

  // Pass 1: Normalize & row-level checks
  for (const raw of rawRows) {
    const normNotes: NormalizationNote[] = [];
    const issues: RuleIssue[] = [];
    const camposPendentes: string[] = [];
    const aiFb = aiFallbacks[raw.id_linha];
    let usedAiFallback = false;

    // 1. cod_produto
    let cod = raw.cod_produto.trim();
    if (cod && raw.cod_produto !== cod) {
      normNotes.push({
        campo: "cod_produto",
        original: raw.cod_produto,
        normalizado: cod,
        origem: "regra_fixa",
      });
    }

    // 2. descricao
    const desc = raw.descricao_produto.trim();

    // 3. filial
    let filial = raw.filial.trim().toUpperCase();
    if (filial && raw.filial !== filial) {
      normNotes.push({
        campo: "filial",
        original: raw.filial,
        normalizado: filial,
        origem: "regra_fixa",
      });
    }
    if (filial && !filialByCode.has(filial)) {
      if (aiFb?.cod_filial) {
        const fbFil = aiFb.cod_filial.trim().toUpperCase();
        if (filialByCode.has(fbFil)) {
          normNotes.push({
            campo: "filial",
            original: raw.filial,
            normalizado: fbFil,
            origem: "ia",
          });
          filial = fbFil;
          usedAiFallback = true;
        }
      } else if (!/^F[0-9A-Z]{1,2}$/i.test(filial)) {
        camposPendentes.push("filial");
      }
    }

    // 4. preco_promocional
    const pRes = normalizePrice(raw.preco_promocional);
    let price = pRes.value;
    if (pRes.note) normNotes.push(pRes.note);
    if (pRes.unparseable) {
      if (aiFb?.preco_promocional !== undefined && aiFb.preco_promocional !== null) {
        price = Math.round(aiFb.preco_promocional * 100) / 100;
        normNotes.push({
          campo: "preco_promocional",
          original: raw.preco_promocional,
          normalizado: price.toFixed(2),
          origem: "ia",
        });
        usedAiFallback = true;
      } else {
        camposPendentes.push("preco_promocional");
      }
    }

    // 5. datas
    const diRes = normalizeDate(raw.data_inicio, "data_inicio");
    let dIni = diRes.value;
    if (diRes.note) normNotes.push(diRes.note);
    if (diRes.unparseable) {
      if (aiFb?.data_inicio) {
        dIni = aiFb.data_inicio;
        normNotes.push({
          campo: "data_inicio",
          original: raw.data_inicio,
          normalizado: dIni,
          origem: "ia",
        });
        usedAiFallback = true;
      } else {
        camposPendentes.push("data_inicio");
      }
    }

    const dfRes = normalizeDate(raw.data_fim, "data_fim");
    let dFim = dfRes.value;
    if (dfRes.note) normNotes.push(dfRes.note);
    if (dfRes.unparseable) {
      if (aiFb?.data_fim) {
        dFim = aiFb.data_fim;
        normNotes.push({
          campo: "data_fim",
          original: raw.data_fim,
          normalizado: dFim,
          origem: "ia",
        });
        usedAiFallback = true;
      } else {
        camposPendentes.push("data_fim");
      }
    }

    // Track if AI fallback could assist empty cod_produto with non-exact description
    let codSugerido: string | null = null;
    if (!cod) {
      const exactMatch = desc
        ? prodByNormDesc.get(normalizeTextForMatch(desc))
        : undefined;
      if (exactMatch) {
        codSugerido = exactMatch.cod_produto;
        issues.push({
          codigo: "H05",
          categoria: "Código vazio com sugestão",
          severidade: "REVISAO_HUMANA",
          mensagem: `Código vazio, sugestão: ${exactMatch.cod_produto}`,
          detalhe: `O código do produto veio vazio, mas a descrição "${desc}" corresponde ao item ${exactMatch.cod_produto} (${exactMatch.descricao}). Confirmar vínculo antes de cadastrar?`,
        });
      } else if (aiFb?.cod_produto_sugerido && prodByCode.has(aiFb.cod_produto_sugerido)) {
        const aiProd = prodByCode.get(aiFb.cod_produto_sugerido)!;
        codSugerido = aiProd.cod_produto;
        usedAiFallback = true;
        issues.push({
          codigo: "H05",
          categoria: "Código vazio com sugestão",
          severidade: "REVISAO_HUMANA",
          mensagem: `Código vazio, sugestão IA: ${aiProd.cod_produto}`,
          detalhe: `Código ausente. A IA sugeriu o item ${aiProd.cod_produto} (${aiProd.descricao}) a partir da descrição "${desc}". Confirmar?`,
        });
      } else {
        if (desc) camposPendentes.push("cod_produto");
        issues.push({
          codigo: "R01",
          categoria: "Campos obrigatórios vazios",
          severidade: "REJEITADA",
          mensagem: "Código do produto ausente",
          detalhe: "A linha foi enviada sem código de produto e sem correspondência no catálogo.",
        });
      }
    }

    if (camposPendentes.length > 0) {
      unparsedForAi.push({ id_linha: raw.id_linha, raw, camposPendentes });
    }

    // Missing required fields (R01)
    if (!filial) {
      issues.push({
        codigo: "R01",
        categoria: "Campos obrigatórios vazios",
        severidade: "REJEITADA",
        mensagem: "Filial não informada",
        detalhe: "A filial é obrigatória para definir em qual loja a promoção será ativada.",
      });
    }
    if (price === null) {
      issues.push({
        codigo: "R01",
        categoria: "Campos obrigatórios vazios",
        severidade: "REJEITADA",
        mensagem: pRes.unparseable
          ? `Preço em formato inválido ("${raw.preco_promocional}")`
          : "Preço promocional não informado",
        detalhe: pRes.unparseable
          ? `Não foi possível interpretar o valor "${raw.preco_promocional}" como preço.`
          : "O preço promocional veio em branco na planilha.",
      });
    }
    if (!dIni) {
      issues.push({
        codigo: "R01",
        categoria: "Campos obrigatórios vazios",
        severidade: "REJEITADA",
        mensagem: diRes.unparseable
          ? `Data de início inválida ("${raw.data_inicio}")`
          : "Data de início não informada",
        detalhe: diRes.unparseable
          ? `A data de início "${raw.data_inicio}" está em formato não reconhecido.`
          : "A data de início da promoção veio em branco.",
      });
    }
    if (!dFim) {
      issues.push({
        codigo: "R01",
        categoria: "Campos obrigatórios vazios",
        severidade: "REJEITADA",
        mensagem: dfRes.unparseable
          ? `Data de fim inválida ("${raw.data_fim}")`
          : "Data de fim não informada",
        detalhe: dfRes.unparseable
          ? `A data final "${raw.data_fim}" está em formato não reconhecido.`
          : "A data final da promoção veio em branco.",
      });
    }

    // Product lookup (R02 / H02)
    const prod = cod
      ? prodByCode.get(cod) ?? null
      : codSugerido
        ? prodByCode.get(codSugerido) ?? null
        : null;

    if (cod && !prod) {
      issues.push({
        codigo: "R02",
        categoria: "Produto não cadastrado",
        severidade: "REJEITADA",
        mensagem: `Produto ${cod} não existe no cadastro`,
        detalhe: `O código ${cod} ("${desc || "sem descrição"}") não está cadastrado no ERP.`,
      });
    } else if (cod && prod && desc && normalizeTextForMatch(desc) !== normalizeTextForMatch(prod.descricao)) {
      issues.push({
        codigo: "H02",
        categoria: "Divergência código e descrição",
        severidade: "REVISAO_HUMANA",
        mensagem: `Código ${cod} é "${prod.descricao}", mas veio "${desc}"`,
        detalhe: `No cadastro, o código ${cod} pertence a "${prod.descricao}", mas a planilha trouxe "${desc}". Confirme qual produto deve entrar em oferta.`,
      });
    }

    // Branch lookup (R03 / R04)
    const filObj = filial ? filialByCode.get(filial) ?? null : null;
    if (filial && !filObj) {
      issues.push({
        codigo: "R03",
        categoria: "Filial inexistente",
        severidade: "REJEITADA",
        mensagem: `Filial "${filial}" não existe`,
        detalhe: `O código de filial "${filial}" não corresponde a nenhuma unidade da rede.`,
      });
    } else if (filObj && filObj.situacao !== "ativa") {
      issues.push({
        codigo: "R04",
        categoria: "Filial encerrada",
        severidade: "REJEITADA",
        mensagem: `Filial ${filObj.cod_filial} está inativa`,
        detalhe: `A unidade ${filObj.cod_filial} (${filObj.nome}) encontra-se encerrada e não aceita promoções.`,
      });
    }

    // Price checks (R05 / H04)
    if (price !== null) {
      if (price <= 0) {
        issues.push({
          codigo: "R05",
          categoria: "Preço igual ou acima do atual",
          severidade: "REJEITADA",
          mensagem: "Preço promocional deve ser maior que zero",
          detalhe: `O preço informado (${formatBrl(price)}) não é válido.`,
        });
      } else if (prod) {
        if (price >= prod.preco_atual) {
          issues.push({
            codigo: "R05",
            categoria: "Preço igual ou acima do atual",
            severidade: "REJEITADA",
            mensagem: `Preço ${formatBrl(price)} é maior ou igual ao atual (${formatBrl(prod.preco_atual)})`,
            detalhe: `O preço promocional (${formatBrl(price)}) não oferece desconto sobre o preço atual de ${formatBrl(prod.preco_atual)}.`,
          });
        } else if (price < prod.custo) {
          const discPct = ((1 - price / prod.preco_atual) * 100);
          const diffCusto = prod.custo - price;
          const isExtreme = discPct >= 50;
          issues.push({
            codigo: "H04",
            categoria: "Preço abaixo do custo",
            severidade: "REVISAO_HUMANA",
            mensagem: isExtreme
              ? `Preço ${formatBrl(price)} está ${discPct.toFixed(0)}% abaixo do atual (custo ${formatBrl(prod.custo)})`
              : `Preço ${formatBrl(price)} está ${formatBrl(diffCusto)} abaixo do custo (${formatBrl(prod.custo)})`,
            detalhe: isExtreme
              ? `Queda brusca para ${formatBrl(price)} frente ao custo de ${formatBrl(prod.custo)} (${discPct.toFixed(1)}% de desconto). Provável erro de digitação. Tem certeza?`
              : `O preço de ${formatBrl(price)} gera margem negativa de ${formatBrl(diffCusto)} por unidade frente ao custo de ${formatBrl(prod.custo)}. Confirmar venda abaixo do custo?`,
          });
        }
      }
    }

    // Date checks (R07 / R08 / H03 / H06)
    let duracao: number | null = null;
    if (dIni && dFim) {
      duracao = diffDays(dIni, dFim);
      if (duracao < 0) {
        issues.push({
          codigo: "R07",
          categoria: "Data final anterior à inicial",
          severidade: "REJEITADA",
          mensagem: `Data fim (${formatDateBr(dFim)}) anterior ao início (${formatDateBr(dIni)})`,
          detalhe: `O período está invertido: inicia em ${formatDateBr(dIni)} e termina em ${formatDateBr(dFim)}.`,
        });
      } else if (dFim < dataReferencia) {
        issues.push({
          codigo: "R08",
          categoria: "Promoção já vencida",
          severidade: "REJEITADA",
          mensagem: `Oferta encerrada em ${formatDateBr(dFim)}`,
          detalhe: `A promoção terminou em ${formatDateBr(dFim)}, antes da data de referência (${formatDateBr(dataReferencia)}).`,
        });
      } else {
        if (dIni < dataReferencia) {
          issues.push({
            codigo: "H06",
            categoria: "Início retroativo",
            severidade: "REVISAO_HUMANA",
            mensagem: `Iniciou em ${formatDateBr(dIni)}, antes de ${formatDateBr(dataReferencia)}`,
            detalhe: `A data de início (${formatDateBr(dIni)}) já passou, mas a promoção segue vigente até ${formatDateBr(dFim)}. Confirmar ativação?`,
          });
        }
        if (duracao > MAX_PROMO_DURATION_DAYS) {
          issues.push({
            codigo: "H03",
            categoria: "Duração acima de 30 dias",
            severidade: "REVISAO_HUMANA",
            mensagem: `Vigência longa de ${duracao} dias`,
            detalhe: `A promoção dura ${duracao} dias (${formatDateBr(dIni)} a ${formatDateBr(dFim)}), acima do limite padrão de ${MAX_PROMO_DURATION_DAYS} dias. Confirmar se a data final está correta?`,
          });
        }
      }
    }

    if (usedAiFallback) {
      issues.push({
        codigo: "H07",
        categoria: "Formato interpretado por IA",
        severidade: "REVISAO_HUMANA",
        mensagem: "Campo fora do padrão interpretado por IA",
        detalhe:
          aiFb?.nota ||
          "Um ou mais campos vieram em formato fora do padrão e foram interpretados pela IA. Confirme antes de enviar ao ERP.",
      });
    }

    working.push({
      raw,
      cod,
      codSugerido,
      desc,
      filial,
      price,
      dIni,
      dFim,
      duracao,
      normNotes,
      issues,
      prod,
      filObj,
      usedAiFallback,
    });
  }

  // Pass 2: Exact duplicates (R09) — both inside batch AND against existing ERP promos
  const seenExact = new Map<string, string>();
  for (const ex of existingPromos) {
    const key = `${ex.cod_produto}|${ex.cod_filial}|${ex.preco_promocional.toFixed(2)}|${ex.data_inicio}|${ex.data_fim}`;
    seenExact.set(key, `${ex.id_linha} (já no ERP)`);
  }

  for (const w of working) {
    const hasHard = w.issues.some((i) => i.severidade === "REJEITADA");
    const effectiveCod = w.cod || w.codSugerido;
    if (!hasHard && effectiveCod && w.filial && w.price !== null && w.dIni && w.dFim) {
      const key = `${effectiveCod}|${w.filial}|${w.price.toFixed(2)}|${w.dIni}|${w.dFim}`;
      const existingRef = seenExact.get(key);
      if (existingRef) {
        w.issues.push({
          codigo: "R09",
          categoria: "Duplicata exata",
          severidade: "REJEITADA",
          mensagem: `Duplicata exata de ${existingRef}`,
          detalhe: `Mesmo produto, filial, preço (${formatBrl(w.price)}) e vigência já presentes em ${existingRef}. Cópia descartada automaticamente.`,
        });
      } else {
        seenExact.set(key, w.raw.id_linha);
      }
    }
  }

  // Pass 3: Overlapping periods with different price/dates (H01)
  const nonRejected = working.filter(
    (w) =>
      !w.issues.some((i) => i.severidade === "REJEITADA") &&
      (w.cod || w.codSugerido) &&
      w.filial &&
      w.price !== null &&
      w.dIni &&
      w.dFim
  );

  // 3a: Overlaps within the current upload
  const byProdFil = new Map<string, WorkingRow[]>();
  for (const w of nonRejected) {
    const k = `${w.cod || w.codSugerido}|${w.filial}`;
    const list = byProdFil.get(k) ?? [];
    list.push(w);
    byProdFil.set(k, list);
  }

  for (const group of byProdFil.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        if (a.dIni! <= b.dFim! && b.dIni! <= a.dFim!) {
          a.issues.push({
            codigo: "H01",
            categoria: "Sobreposição de vigência",
            severidade: "REVISAO_HUMANA",
            mensagem: `Conflito de período com ${b.raw.id_linha}`,
            detalhe: `Conflita com ${b.raw.id_linha} (${formatBrl(b.price!)} de ${formatDateBr(b.dIni!)} a ${formatDateBr(b.dFim!)}) na filial ${a.filial}. Escolha qual preço deve valer.`,
          });
          b.issues.push({
            codigo: "H01",
            categoria: "Sobreposição de vigência",
            severidade: "REVISAO_HUMANA",
            mensagem: `Conflito de período com ${a.raw.id_linha}`,
            detalhe: `Conflita com ${a.raw.id_linha} (${formatBrl(a.price!)} de ${formatDateBr(a.dIni!)} a ${formatDateBr(a.dFim!)}) na filial ${b.filial}. Escolha qual preço deve valer.`,
          });
        }
      }
    }
  }

  // 3b: Overlaps against already-registered ERP promos
  for (const w of nonRejected) {
    const effCod = w.cod || w.codSugerido!;
    for (const ex of existingPromos) {
      if (
        ex.cod_produto === effCod &&
        ex.cod_filial === w.filial &&
        w.dIni! <= ex.data_fim &&
        ex.data_inicio <= w.dFim!
      ) {
        w.issues.push({
          codigo: "H01",
          categoria: "Sobreposição de vigência",
          severidade: "REVISAO_HUMANA",
          mensagem: `Conflito com oferta ativa ${ex.id_linha}`,
          detalhe: `Sobrepõe a promoção já cadastrada ${ex.id_linha} (${formatBrl(ex.preco_promocional)} de ${formatDateBr(ex.data_inicio)} a ${formatDateBr(ex.data_fim)}) na filial ${w.filial}.`,
        });
        break;
      }
    }
  }

  // Pass 4: Final bucket classification with strict precedence (REJEITADA > REVISAO_HUMANA > CADASTRADA)
  const cadastradas: EngineOutput["cadastradas"] = [];
  const excecoes: EngineOutput["excecoes"] = [];

  for (const w of working) {
    const hardIssues = w.issues.filter((i) => i.severidade === "REJEITADA");
    const reviewIssues = w.issues.filter((i) => i.severidade === "REVISAO_HUMANA");

    if (hardIssues.length > 0 || reviewIssues.length > 0) {
      const status: "REJEITADA" | "REVISAO_HUMANA" =
        hardIssues.length > 0 ? "REJEITADA" : "REVISAO_HUMANA";
      const ordered = [...hardIssues, ...reviewIssues];
      const primary = ordered[0];

      excecoes.push({
        id_linha: w.raw.id_linha,
        status,
        cod_produto: w.cod || null,
        cod_produto_sugerido: w.codSugerido,
        descricao_produto: w.desc || w.prod?.descricao || "Sem descrição",
        categoria: w.prod?.categoria ?? null,
        cod_filial: w.filial || null,
        nome_filial: w.filObj?.nome ?? null,
        preco_atual: w.prod?.preco_atual ?? null,
        custo: w.prod?.custo ?? null,
        preco_promocional: w.price,
        preco_raw: w.raw.preco_promocional,
        data_inicio: w.dIni,
        data_fim: w.dFim,
        data_inicio_raw: w.raw.data_inicio,
        data_fim_raw: w.raw.data_fim,
        duracao_dias: w.duracao,
        solicitante: w.raw.solicitante || "Não informado",
        motivo_principal: primary.categoria,
        motivo_codigo: primary.codigo,
        todos_motivos: ordered,
        explicacao_ia: buildDeterministicExplanation(ordered, {
          cod_produto: w.cod || null,
          cod_produto_sugerido: w.codSugerido,
          descricao_produto: w.desc,
          cod_filial: w.filial || null,
          preco_promocional: w.price,
          custo: w.prod?.custo ?? null,
          preco_atual: w.prod?.preco_atual ?? null,
          duracao_dias: w.duracao,
        }),
        normalizacoes: w.normNotes,
      });
    } else {
      const prod = w.prod!;
      const filObj = w.filObj!;
      const price = w.price!;
      const descontoPct =
        Math.round((1 - price / prod.preco_atual) * 1000) / 10;
      const margemPct =
        Math.round(((price - prod.custo) / price) * 1000) / 10;

      cadastradas.push({
        id_linha: w.raw.id_linha,
        cod_produto: prod.cod_produto,
        descricao_produto: prod.descricao,
        categoria: prod.categoria,
        cod_filial: filObj.cod_filial,
        nome_filial: filObj.nome,
        preco_atual: prod.preco_atual,
        custo: prod.custo,
        preco_promocional: price,
        desconto_pct: descontoPct,
        margem_pct: margemPct,
        data_inicio: w.dIni!,
        data_fim: w.dFim!,
        duracao_dias: w.duracao!,
        solicitante: w.raw.solicitante || "Não informado",
        foi_normalizada: w.normNotes.length > 0,
        normalizacoes: w.normNotes,
        origem_aprovacao: "automatica",
        motivo_aprovacao:
          w.normNotes.length > 0
            ? `Aprovada automaticamente após normalizar ${w.normNotes.map((n) => n.campo).join(", ")}.`
            : "Aprovada automaticamente sem pendências.",
      });
    }
  }

  return { cadastradas, excecoes, unparsedForAi };
}
