export type BucketStatus = "CADASTRADA" | "REVISAO_HUMANA" | "REJEITADA";

export interface Produto {
  cod_produto: string;
  descricao: string;
  categoria: string;
  preco_atual: number;
  custo: number;
}

export interface Filial {
  cod_filial: string;
  nome: string;
  cidade: string;
  uf: string;
  situacao: "ativa" | "inativa";
}

export interface RawPromoRow {
  id_linha: string;
  cod_produto: string;
  descricao_produto: string;
  filial: string;
  preco_promocional: string;
  data_inicio: string;
  data_fim: string;
  solicitante: string;
}

export interface NormalizationNote {
  campo: string;
  original: string;
  normalizado: string;
  origem: "regra_fixa" | "ia";
}

export interface RuleIssue {
  codigo: string;
  categoria: string;
  severidade: "REJEITADA" | "REVISAO_HUMANA";
  mensagem: string;
  detalhe?: string;
}

export interface LoteImportacao {
  id: string;
  nome_arquivo: string;
  data_referencia: string; // YYYY-MM-DD
  total_recebidas: number;
  total_cadastradas: number;
  total_revisao: number;
  total_rejeitadas: number;
  resumo_ia: string | null;
  criado_em: string;
}

export interface PromocaoCadastrada {
  id: string;
  lote_id: string;
  id_linha: string;
  cod_produto: string;
  descricao_produto: string;
  categoria: string;
  cod_filial: string;
  nome_filial: string;
  preco_atual: number;
  custo: number;
  preco_promocional: number;
  desconto_pct: number;
  margem_pct: number;
  data_inicio: string;
  data_fim: string;
  duracao_dias: number;
  solicitante: string;
  foi_normalizada: boolean;
  normalizacoes: NormalizationNote[];
  origem_aprovacao: "automatica" | "revisao_humana";
  motivo_aprovacao: string;
  criado_em: string;
}

export interface PromocaoExcecao {
  id: string;
  lote_id: string;
  id_linha: string;
  status: "REVISAO_HUMANA" | "REJEITADA";
  cod_produto: string | null;
  cod_produto_sugerido: string | null;
  descricao_produto: string;
  categoria: string | null;
  cod_filial: string | null;
  nome_filial: string | null;
  preco_atual: number | null;
  custo: number | null;
  preco_promocional: number | null;
  preco_raw: string;
  data_inicio: string | null;
  data_fim: string | null;
  data_inicio_raw: string;
  data_fim_raw: string;
  duracao_dias: number | null;
  solicitante: string;
  motivo_principal: string;
  motivo_codigo: string;
  todos_motivos: RuleIssue[];
  explicacao_ia: string;
  normalizacoes: NormalizationNote[];
  criado_em: string;
}

export interface DashboardFilters {
  loteId?: string;
  filial?: string;
  produto?: string;
  dataInicio?: string;
  dataFim?: string;
}

export interface DashboardMetrics {
  totais: {
    recebidas: number;
    cadastradas: number;
    revisao: number;
    rejeitadas: number;
    taxaAprovacao: number;
    descontoMedio: number;
  };
  rejeicoesPorMotivo: {
    motivo: string;
    quantidade: number;
  }[];
  filaRevisao: {
    motivo: string;
    subtitulo: string;
    quantidade: number;
  }[];
  descontoPorCategoria: {
    categoria: string;
    descontoMedio: number;
    quantidade: number;
  }[];
  errosPorFilial: {
    cod_filial: string;
    nome: string;
    recebidas: number;
    cadastradas: number;
    revisao: number;
    rejeitadas: number;
    taxaProblema: number;
  }[];
  lotes: LoteImportacao[];
  produtos: Produto[];
  filiais: Filial[];
  storageMode: "supabase" | "local";
}
