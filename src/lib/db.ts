import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  DashboardFilters,
  DashboardMetrics,
  Filial,
  LoteImportacao,
  Produto,
  PromocaoCadastrada,
  PromocaoExcecao,
} from "@/types/promo";
import { getSeedFiliais, getSeedProdutos } from "./reference-data";

interface LocalStore {
  produtos: Produto[];
  filiais: Filial[];
  lotes: LoteImportacao[];
  promocoes_cadastradas: PromocaoCadastrada[];
  promocoes_excecoes: PromocaoExcecao[];
}

const LOCAL_DB_PATH = path.join(process.cwd(), ".local-db", "store.json");

function getSupabaseKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    ""
  );
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && getSupabaseKey());
}

let cachedSupabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!cachedSupabase) {
    cachedSupabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
      getSupabaseKey(),
      { auth: { persistSession: false } }
    );
  }
  return cachedSupabase;
}

function readLocalStore(): LocalStore {
  if (!fs.existsSync(LOCAL_DB_PATH)) {
    const initial: LocalStore = {
      produtos: getSeedProdutos(),
      filiais: getSeedFiliais(),
      lotes: [],
      promocoes_cadastradas: [],
      promocoes_excecoes: [],
    };
    writeLocalStore(initial);
    return initial;
  }
  const raw = fs.readFileSync(LOCAL_DB_PATH, "utf-8");
  return JSON.parse(raw) as LocalStore;
}

function writeLocalStore(store: LocalStore): void {
  fs.mkdirSync(path.dirname(LOCAL_DB_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(store, null, 2), "utf-8");
}

async function ensureSupabaseReferenceData(sb: SupabaseClient): Promise<void> {
  const [{ count: prodCount }, { count: filCount }] = await Promise.all([
    sb.from("produtos").select("*", { count: "exact", head: true }),
    sb.from("filiais").select("*", { count: "exact", head: true }),
  ]);

  if (!prodCount || prodCount === 0) {
    const { error } = await sb
      .from("produtos")
      .upsert(getSeedProdutos(), { onConflict: "cod_produto" });
    if (error) throw new Error(`Erro ao popular produtos: ${error.message}`);
  }
  if (!filCount || filCount === 0) {
    const { error } = await sb
      .from("filiais")
      .upsert(getSeedFiliais(), { onConflict: "cod_filial" });
    if (error) throw new Error(`Erro ao popular filiais: ${error.message}`);
  }
}

export async function getReferenceData(): Promise<{
  produtos: Produto[];
  filiais: Filial[];
}> {
  if (!isSupabaseConfigured()) {
    const store = readLocalStore();
    return { produtos: store.produtos, filiais: store.filiais };
  }
  const sb = getSupabase();
  await ensureSupabaseReferenceData(sb);
  const [prodRes, filRes] = await Promise.all([
    sb.from("produtos").select("*").order("cod_produto"),
    sb.from("filiais").select("*").order("cod_filial"),
  ]);
  if (prodRes.error) throw new Error(prodRes.error.message);
  if (filRes.error) throw new Error(filRes.error.message);
  return {
    produtos: (prodRes.data || []).map((p) => ({
      ...p,
      preco_atual: Number(p.preco_atual),
      custo: Number(p.custo),
    })),
    filiais: filRes.data || [],
  };
}

export async function getAllData(): Promise<{
  produtos: Produto[];
  filiais: Filial[];
  lotes: LoteImportacao[];
  cadastradas: PromocaoCadastrada[];
  excecoes: PromocaoExcecao[];
  storageMode: "supabase" | "local";
}> {
  if (!isSupabaseConfigured()) {
    const store = readLocalStore();
    return {
      produtos: store.produtos,
      filiais: store.filiais,
      lotes: [...store.lotes].sort((a, b) =>
        b.criado_em.localeCompare(a.criado_em)
      ),
      cadastradas: store.promocoes_cadastradas,
      excecoes: store.promocoes_excecoes,
      storageMode: "local",
    };
  }

  const sb = getSupabase();
  await ensureSupabaseReferenceData(sb);
  const [prodRes, filRes, lotesRes, cadRes, excRes] = await Promise.all([
    sb.from("produtos").select("*").order("cod_produto"),
    sb.from("filiais").select("*").order("cod_filial"),
    sb.from("lotes").select("*").order("criado_em", { ascending: false }),
    sb
      .from("promocoes_cadastradas")
      .select("*")
      .order("id_linha", { ascending: true }),
    sb
      .from("promocoes_excecoes")
      .select("*")
      .order("id_linha", { ascending: true }),
  ]);

  for (const r of [prodRes, filRes, lotesRes, cadRes, excRes]) {
    if (r.error) throw new Error(r.error.message);
  }

  return {
    produtos: (prodRes.data || []).map((p) => ({
      ...p,
      preco_atual: Number(p.preco_atual),
      custo: Number(p.custo),
    })),
    filiais: filRes.data || [],
    lotes: lotesRes.data || [],
    cadastradas: (cadRes.data || []).map((c) => ({
      ...c,
      preco_atual: Number(c.preco_atual),
      custo: Number(c.custo),
      preco_promocional: Number(c.preco_promocional),
      desconto_pct: Number(c.desconto_pct),
      margem_pct: Number(c.margem_pct),
    })),
    excecoes: (excRes.data || []).map((e) => ({
      ...e,
      preco_atual: e.preco_atual !== null ? Number(e.preco_atual) : null,
      custo: e.custo !== null ? Number(e.custo) : null,
      preco_promocional:
        e.preco_promocional !== null ? Number(e.preco_promocional) : null,
    })),
    storageMode: "supabase",
  };
}

export async function saveImportBatch(params: {
  nomeArquivo: string;
  dataReferencia: string;
  resumoIa: string;
  cadastradas: Omit<PromocaoCadastrada, "id" | "lote_id" | "criado_em">[];
  excecoes: Omit<PromocaoExcecao, "id" | "lote_id" | "criado_em">[];
}): Promise<LoteImportacao> {
  const totalRevisao = params.excecoes.filter(
    (e) => e.status === "REVISAO_HUMANA"
  ).length;
  const totalRejeitadas = params.excecoes.filter(
    (e) => e.status === "REJEITADA"
  ).length;
  const totalRecebidas =
    params.cadastradas.length + totalRevisao + totalRejeitadas;

  if (!isSupabaseConfigured()) {
    const store = readLocalStore();
    const now = new Date().toISOString();
    const loteId = crypto.randomUUID();
    const lote: LoteImportacao = {
      id: loteId,
      nome_arquivo: params.nomeArquivo,
      data_referencia: params.dataReferencia,
      total_recebidas: totalRecebidas,
      total_cadastradas: params.cadastradas.length,
      total_revisao: totalRevisao,
      total_rejeitadas: totalRejeitadas,
      resumo_ia: params.resumoIa,
      criado_em: now,
    };

    store.lotes.unshift(lote);
    for (const c of params.cadastradas) {
      store.promocoes_cadastradas.push({
        ...c,
        id: crypto.randomUUID(),
        lote_id: loteId,
        criado_em: now,
      });
    }
    for (const e of params.excecoes) {
      store.promocoes_excecoes.push({
        ...e,
        id: crypto.randomUUID(),
        lote_id: loteId,
        criado_em: now,
      });
    }
    writeLocalStore(store);
    return lote;
  }

  const sb = getSupabase();
  await ensureSupabaseReferenceData(sb);

  const { data: lote, error: loteErr } = await sb
    .from("lotes")
    .insert({
      nome_arquivo: params.nomeArquivo,
      data_referencia: params.dataReferencia,
      total_recebidas: totalRecebidas,
      total_cadastradas: params.cadastradas.length,
      total_revisao: totalRevisao,
      total_rejeitadas: totalRejeitadas,
      resumo_ia: params.resumoIa,
    })
    .select("*")
    .single();

  if (loteErr || !lote) {
    throw new Error(loteErr?.message || "Erro ao salvar lote");
  }

  if (params.cadastradas.length > 0) {
    const { error: cadErr } = await sb.from("promocoes_cadastradas").insert(
      params.cadastradas.map((c) => ({ ...c, lote_id: lote.id }))
    );
    if (cadErr) throw new Error(cadErr.message);
  }

  if (params.excecoes.length > 0) {
    const { error: excErr } = await sb.from("promocoes_excecoes").insert(
      params.excecoes.map((e) => ({ ...e, lote_id: lote.id }))
    );
    if (excErr) throw new Error(excErr.message);
  }

  return lote as LoteImportacao;
}

export interface ReviewEdits {
  cod_produto?: string;
  preco_promocional?: number;
  data_inicio?: string;
  data_fim?: string;
}

function diffDaysIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map(Number);
  const [y2, m2, d2] = endIso.split("-").map(Number);
  const ms = Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1);
  return Math.round(ms / 86400000);
}

export async function deleteLote(loteId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    const store = readLocalStore();
    store.lotes = store.lotes.filter((l) => l.id !== loteId);
    store.promocoes_cadastradas = store.promocoes_cadastradas.filter(
      (c) => c.lote_id !== loteId
    );
    store.promocoes_excecoes = store.promocoes_excecoes.filter(
      (e) => e.lote_id !== loteId
    );
    writeLocalStore(store);
    return;
  }

  const sb = getSupabase();
  const { error } = await sb.from("lotes").delete().eq("id", loteId);
  if (error) throw new Error(error.message);
}

export async function resolveReviewItem(
  excecaoId: string,
  acao: "aprovar" | "rejeitar",
  edits?: ReviewEdits
): Promise<{ status: "CADASTRADA" | "REJEITADA" }> {
  if (!isSupabaseConfigured()) {
    const store = readLocalStore();
    const idx = store.promocoes_excecoes.findIndex((e) => e.id === excecaoId);
    if (idx === -1) throw new Error("Item de revisão não encontrado.");
    const item = store.promocoes_excecoes[idx];
    if (item.status !== "REVISAO_HUMANA") {
      throw new Error("Este item não está mais pendente de revisão.");
    }
    const lote = store.lotes.find((l) => l.id === item.lote_id);

    if (acao === "rejeitar") {
      item.status = "REJEITADA";
      item.explicacao_ia = `Rejeitada manualmente na revisão humana. ${item.explicacao_ia}`;
      if (lote) {
        lote.total_revisao = Math.max(0, lote.total_revisao - 1);
        lote.total_rejeitadas += 1;
      }
      writeLocalStore(store);
      return { status: "REJEITADA" };
    }

    const codFinal =
      edits?.cod_produto?.trim() || item.cod_produto || item.cod_produto_sugerido;
    const precoFinal =
      edits?.preco_promocional !== undefined && Number.isFinite(edits.preco_promocional)
        ? Math.round(edits.preco_promocional * 100) / 100
        : item.preco_promocional;
    const dataIniFinal = edits?.data_inicio?.trim() || item.data_inicio;
    const dataFimFinal = edits?.data_fim?.trim() || item.data_fim;

    const prod = store.produtos.find((p) => p.cod_produto === codFinal);
    const fil = store.filiais.find((f) => f.cod_filial === item.cod_filial);
    if (!prod || !fil || precoFinal === null || precoFinal <= 0 || !dataIniFinal || !dataFimFinal) {
      throw new Error(
        "Dados inválidos ou incompletos para aprovar esta promoção."
      );
    }
    const duracaoFinal = diffDaysIso(dataIniFinal, dataFimFinal);
    if (duracaoFinal < 0) {
      throw new Error("A data final não pode ser anterior à data de início.");
    }

    const wasEdited = Boolean(
      (edits?.cod_produto && edits.cod_produto !== item.cod_produto) ||
        (edits?.preco_promocional !== undefined &&
          edits.preco_promocional !== item.preco_promocional) ||
        (edits?.data_inicio && edits.data_inicio !== item.data_inicio) ||
        (edits?.data_fim && edits.data_fim !== item.data_fim)
    );

    const descontoPct =
      Math.round((1 - precoFinal / prod.preco_atual) * 1000) / 10;
    const margemPct =
      Math.round(((precoFinal - prod.custo) / precoFinal) * 1000) / 10;

    store.promocoes_cadastradas.push({
      id: crypto.randomUUID(),
      lote_id: item.lote_id,
      id_linha: item.id_linha,
      cod_produto: prod.cod_produto,
      descricao_produto: prod.descricao,
      categoria: prod.categoria,
      cod_filial: fil.cod_filial,
      nome_filial: fil.nome,
      preco_atual: prod.preco_atual,
      custo: prod.custo,
      preco_promocional: precoFinal,
      desconto_pct: descontoPct,
      margem_pct: margemPct,
      data_inicio: dataIniFinal,
      data_fim: dataFimFinal,
      duracao_dias: duracaoFinal,
      solicitante: item.solicitante,
      foi_normalizada: item.normalizacoes.length > 0,
      normalizacoes: item.normalizacoes,
      origem_aprovacao: "revisao_humana",
      motivo_aprovacao: wasEdited
        ? `Corrigida e aprovada na revisão (${item.motivo_principal}).`
        : `Aprovada manualmente na revisão (${item.motivo_principal}).`,
      criado_em: new Date().toISOString(),
    });

    store.promocoes_excecoes.splice(idx, 1);
    if (lote) {
      lote.total_revisao = Math.max(0, lote.total_revisao - 1);
      lote.total_cadastradas += 1;
    }
    writeLocalStore(store);
    return { status: "CADASTRADA" };
  }

  const sb = getSupabase();
  const { data: item, error: fetchErr } = await sb
    .from("promocoes_excecoes")
    .select("*")
    .eq("id", excecaoId)
    .single();
  if (fetchErr || !item) throw new Error("Item de revisão não encontrado.");
  if (item.status !== "REVISAO_HUMANA") {
    throw new Error("Este item não está mais pendente de revisão.");
  }

  const { data: lote } = await sb
    .from("lotes")
    .select("*")
    .eq("id", item.lote_id)
    .single();

  if (acao === "rejeitar") {
    const { error: updErr } = await sb
      .from("promocoes_excecoes")
      .update({
        status: "REJEITADA",
        explicacao_ia: `Rejeitada manualmente na revisão humana. ${item.explicacao_ia}`,
      })
      .eq("id", excecaoId);
    if (updErr) throw new Error(updErr.message);

    if (lote) {
      await sb
        .from("lotes")
        .update({
          total_revisao: Math.max(0, lote.total_revisao - 1),
          total_rejeitadas: lote.total_rejeitadas + 1,
        })
        .eq("id", lote.id);
    }
    return { status: "REJEITADA" };
  }

  const codFinal =
    edits?.cod_produto?.trim() || item.cod_produto || item.cod_produto_sugerido;
  const precoFinal =
    edits?.preco_promocional !== undefined && Number.isFinite(edits.preco_promocional)
      ? Math.round(edits.preco_promocional * 100) / 100
      : item.preco_promocional !== null
        ? Number(item.preco_promocional)
        : null;
  const dataIniFinal = edits?.data_inicio?.trim() || item.data_inicio;
  const dataFimFinal = edits?.data_fim?.trim() || item.data_fim;

  const [{ data: prod }, { data: fil }] = await Promise.all([
    sb.from("produtos").select("*").eq("cod_produto", codFinal).single(),
    sb.from("filiais").select("*").eq("cod_filial", item.cod_filial).single(),
  ]);
  if (!prod || !fil || precoFinal === null || precoFinal <= 0 || !dataIniFinal || !dataFimFinal) {
    throw new Error("Dados inválidos ou incompletos para aprovar esta promoção.");
  }

  const duracaoFinal = diffDaysIso(dataIniFinal, dataFimFinal);
  if (duracaoFinal < 0) {
    throw new Error("A data final não pode ser anterior à data de início.");
  }

  const wasEdited = Boolean(
    (edits?.cod_produto && edits.cod_produto !== item.cod_produto) ||
      (edits?.preco_promocional !== undefined &&
        edits.preco_promocional !== Number(item.preco_promocional)) ||
      (edits?.data_inicio && edits.data_inicio !== item.data_inicio) ||
      (edits?.data_fim && edits.data_fim !== item.data_fim)
  );

  const precoAtual = Number(prod.preco_atual);
  const custo = Number(prod.custo);
  const descontoPct = Math.round((1 - precoFinal / precoAtual) * 1000) / 10;
  const margemPct = Math.round(((precoFinal - custo) / precoFinal) * 1000) / 10;

  const { error: insErr } = await sb.from("promocoes_cadastradas").insert({
    lote_id: item.lote_id,
    id_linha: item.id_linha,
    cod_produto: prod.cod_produto,
    descricao_produto: prod.descricao,
    categoria: prod.categoria,
    cod_filial: fil.cod_filial,
    nome_filial: fil.nome,
    preco_atual: precoAtual,
    custo,
    preco_promocional: precoFinal,
    desconto_pct: descontoPct,
    margem_pct: margemPct,
    data_inicio: dataIniFinal,
    data_fim: dataFimFinal,
    duracao_dias: duracaoFinal,
    solicitante: item.solicitante,
    foi_normalizada: Array.isArray(item.normalizacoes) && item.normalizacoes.length > 0,
    normalizacoes: item.normalizacoes || [],
    origem_aprovacao: "revisao_humana",
    motivo_aprovacao: wasEdited
      ? `Corrigida e aprovada na revisão (${item.motivo_principal}).`
      : `Aprovada manualmente na revisão (${item.motivo_principal}).`,
  });
  if (insErr) throw new Error(insErr.message);

  await sb.from("promocoes_excecoes").delete().eq("id", excecaoId);
  if (lote) {
    await sb
      .from("lotes")
      .update({
        total_revisao: Math.max(0, lote.total_revisao - 1),
        total_cadastradas: lote.total_cadastradas + 1,
      })
      .eq("id", lote.id);
  }
  return { status: "CADASTRADA" };
}

export async function getDashboardMetrics(
  filters: DashboardFilters = {}
): Promise<DashboardMetrics> {
  const all = await getAllData();

  const matchesFilters = (
    row: {
      lote_id: string;
      cod_filial: string | null;
      cod_produto: string | null;
      data_inicio: string | null;
      data_fim: string | null;
    },
    ignoreFilial = false
  ) => {
    if (filters.loteId && filters.loteId !== "ALL" && row.lote_id !== filters.loteId) {
      return false;
    }
    if (
      !ignoreFilial &&
      filters.filial &&
      filters.filial !== "ALL" &&
      row.cod_filial !== filters.filial
    ) {
      return false;
    }
    if (filters.produto && filters.produto !== "ALL" && row.cod_produto !== filters.produto) {
      return false;
    }
    if (filters.dataInicio) {
      if (!row.data_fim || row.data_fim < filters.dataInicio) return false;
    }
    if (filters.dataFim) {
      if (!row.data_inicio || row.data_inicio > filters.dataFim) return false;
    }
    return true;
  };

  const cadastradas = all.cadastradas.filter((r) => matchesFilters(r));
  const excecoes = all.excecoes.filter((r) => matchesFilters(r));
  const revisao = excecoes.filter((e) => e.status === "REVISAO_HUMANA");
  const rejeitadas = excecoes.filter((e) => e.status === "REJEITADA");

  const cadastradasAllFiliais = all.cadastradas.filter((r) =>
    matchesFilters(r, true)
  );
  const excecoesAllFiliais = all.excecoes.filter((r) =>
    matchesFilters(r, true)
  );

  const recebidas = cadastradas.length + revisao.length + rejeitadas.length;
  const taxaAprovacao =
    recebidas > 0 ? Math.round((cadastradas.length / recebidas) * 1000) / 10 : 0;
  const descontoMedio =
    cadastradas.length > 0
      ? Math.round(
          (cadastradas.reduce((acc, c) => acc + c.desconto_pct, 0) /
            cadastradas.length) *
            10
        ) / 10
      : 0;

  // Rejeições por motivo principal
  const rejMap = new Map<string, number>();
  for (const r of rejeitadas) {
    rejMap.set(r.motivo_principal, (rejMap.get(r.motivo_principal) || 0) + 1);
  }
  const rejeicoesPorMotivo = [...rejMap.entries()]
    .map(([motivo, quantidade]) => ({ motivo, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade);

  // Fila de revisão agrupada
  const revSubtitles: Record<string, string> = {
    "Sobreposição de vigência": "Ofertas conflitantes na mesma loja",
    "Preço abaixo do custo": "Exige confirmação de margem negativa",
    "Divergência código e descrição": "Conferir produto correto no catálogo",
    "Duração acima de 30 dias": "Confirmar se a data final está correta",
    "Código vazio com sugestão": "Confirmar vínculo sugerido pelo catálogo",
    "Início retroativo": "Oferta começou antes da data de referência",
    "Formato interpretado por IA": "Validar leitura fora do padrão",
  };
  const revMap = new Map<string, number>();
  for (const r of revisao) {
    revMap.set(r.motivo_principal, (revMap.get(r.motivo_principal) || 0) + 1);
  }
  const filaRevisao = [...revMap.entries()]
    .map(([motivo, quantidade]) => ({
      motivo,
      subtitulo: revSubtitles[motivo] || "Aguardando decisão humana",
      quantidade,
    }))
    .sort((a, b) => b.quantidade - a.quantidade);

  // Desconto médio por categoria
  const catMap = new Map<string, { sum: number; count: number }>();
  for (const c of cadastradas) {
    const cur = catMap.get(c.categoria) || { sum: 0, count: 0 };
    cur.sum += c.desconto_pct;
    cur.count += 1;
    catMap.set(c.categoria, cur);
  }
  const descontoPorCategoria = [...catMap.entries()]
    .map(([categoria, v]) => ({
      categoria,
      descontoMedio: Math.round((v.sum / v.count) * 10) / 10,
      quantidade: v.count,
    }))
    .sort((a, b) => b.descontoMedio - a.descontoMedio);

  // Erros por filial (filiais conhecidas ativas + agregadas)
  const filByCode = new Map(all.filiais.map((f) => [f.cod_filial, f]));
  const filStats = new Map<
    string,
    { nome: string; cad: number; rev: number; rej: number }
  >();

  const bump = (
    cod: string | null,
    nome: string | null,
    bucket: "cad" | "rev" | "rej"
  ) => {
    const key = cod || "SEM_FILIAL";
    const info = filByCode.get(key);
    const label = info
      ? `${info.cod_filial} · ${info.nome}`
      : nome || (cod ? `${cod} (não cadastrada)` : "Filial não informada");
    const cur = filStats.get(key) || { nome: label, cad: 0, rev: 0, rej: 0 };
    cur[bucket] += 1;
    filStats.set(key, cur);
  };

  for (const c of cadastradasAllFiliais) bump(c.cod_filial, c.nome_filial, "cad");
  for (const e of excecoesAllFiliais) {
    if (e.status === "REVISAO_HUMANA") bump(e.cod_filial, e.nome_filial, "rev");
    else if (e.status === "REJEITADA") bump(e.cod_filial, e.nome_filial, "rej");
  }

  const errosPorFilial = [...filStats.entries()]
    .filter(([cod]) => filByCode.get(cod)?.situacao === "ativa")
    .map(([cod_filial, s]) => {
      const total = s.cad + s.rev + s.rej;
      return {
        cod_filial,
        nome: s.nome,
        recebidas: total,
        cadastradas: s.cad,
        revisao: s.rev,
        rejeitadas: s.rej,
        taxaProblema:
          total > 0 ? Math.round(((s.rev + s.rej) / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.taxaProblema - a.taxaProblema);

  return {
    totais: {
      recebidas,
      cadastradas: cadastradas.length,
      revisao: revisao.length,
      rejeitadas: rejeitadas.length,
      taxaAprovacao,
      descontoMedio,
    },
    rejeicoesPorMotivo,
    filaRevisao,
    descontoPorCategoria,
    errosPorFilial,
    lotes: all.lotes,
    produtos: all.produtos,
    filiais: all.filiais,
    storageMode: all.storageMode,
  };
}
