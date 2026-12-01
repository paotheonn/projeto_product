"use client";

import { useMemo, useState } from "react";
import { Check, Download, Search, X } from "lucide-react";
import type { PromocaoCadastrada, PromocaoExcecao } from "@/types/promo";
import { formatBrl, formatPct, formatShortDateBr } from "@/lib/format";

export type TriagemTab = "cadastradas" | "revisao" | "rejeitadas";

interface TriagemViewProps {
  cadastradas: PromocaoCadastrada[];
  revisao: PromocaoExcecao[];
  rejeitadas: PromocaoExcecao[];
  activeTab: TriagemTab;
  onTabChange: (tab: TriagemTab) => void;
  motivoFilter: string;
  onMotivoFilterChange: (motivo: string) => void;
  onResolveReview: (id: string, acao: "aprovar" | "rejeitar") => Promise<void>;
  onExportExcel: (tab: TriagemTab) => void;
  onOpenImport: () => void;
}

const PAGE_SIZE = 10;

export function TriagemView({
  cadastradas,
  revisao,
  rejeitadas,
  activeTab,
  onTabChange,
  motivoFilter,
  onMotivoFilterChange,
  onResolveReview,
  onExportExcel,
  onOpenImport,
}: TriagemViewProps) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  const totalRecebidas = cadastradas.length + revisao.length + rejeitadas.length;

  const availableMotivos = useMemo(() => {
    const src =
      activeTab === "revisao"
        ? revisao
        : activeTab === "rejeitadas"
          ? rejeitadas
          : [];
    return [...new Set(src.map((x) => x.motivo_principal))].sort();
  }, [activeTab, revisao, rejeitadas]);

  const filteredCadastradas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cadastradas.filter((c) => {
      if (!q) return true;
      return (
        c.id_linha.toLowerCase().includes(q) ||
        c.cod_produto.toLowerCase().includes(q) ||
        c.descricao_produto.toLowerCase().includes(q) ||
        c.cod_filial.toLowerCase().includes(q) ||
        c.solicitante.toLowerCase().includes(q)
      );
    });
  }, [cadastradas, search]);

  const filteredExcecoes = useMemo(() => {
    const list = activeTab === "revisao" ? revisao : rejeitadas;
    const q = search.trim().toLowerCase();
    return list.filter((e) => {
      if (motivoFilter && motivoFilter !== "ALL" && e.motivo_principal !== motivoFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.id_linha.toLowerCase().includes(q) ||
        (e.cod_produto || "").toLowerCase().includes(q) ||
        e.descricao_produto.toLowerCase().includes(q) ||
        (e.cod_filial || "").toLowerCase().includes(q) ||
        e.solicitante.toLowerCase().includes(q) ||
        e.motivo_principal.toLowerCase().includes(q)
      );
    });
  }, [activeTab, revisao, rejeitadas, search, motivoFilter]);

  const activeListLength =
    activeTab === "cadastradas"
      ? filteredCadastradas.length
      : filteredExcecoes.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  const handleAction = async (id: string, acao: "aprovar" | "rejeitar") => {
    setBusyId(id);
    try {
      await onResolveReview(id, acao);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-[36px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            Triagem de promoções
          </h1>
          <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
            Acompanhe ofertas aprovadas automaticamente, decida itens em revisão humana e consulte os bloqueios.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onExportExcel(activeTab)}
          disabled={totalRecebidas === 0}
          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-button)] transition-[background-color] duration-150 hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-4 w-4 stroke-[1.75]" />
          Exportar Excel
        </button>
      </div>

      {totalRecebidas === 0 ? (
        <div className="flex flex-col items-start gap-4 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8">
          <p className="text-[14px] text-[var(--text-secondary)]">
            Nenhuma promoção validada ainda. Envie uma planilha para preencher as três listas.
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex h-10 cursor-pointer items-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-[var(--text-on-brand)] hover:bg-[var(--brand-primary-hover)]"
          >
            Importar planilha
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {/* Commerza Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-default)] px-5">
            <div className="flex items-center gap-6 overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  onTabChange("cadastradas");
                  onMotivoFilterChange("ALL");
                  setPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 border-b-2 py-3.5 text-[14px] transition-colors duration-150 ${
                  activeTab === "cadastradas"
                    ? "border-[var(--brand-primary)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Cadastradas
                <span className="rounded-full bg-[var(--status-success-tint)] px-2 py-0.5 text-[13px] font-semibold text-[var(--status-success)] tabular-nums">
                  {cadastradas.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onTabChange("revisao");
                  onMotivoFilterChange("ALL");
                  setPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 border-b-2 py-3.5 text-[14px] transition-colors duration-150 ${
                  activeTab === "revisao"
                    ? "border-[var(--brand-primary)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Revisão humana
                <span className="rounded-full bg-[var(--status-warning-tint)] px-2 py-0.5 text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {revisao.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onTabChange("rejeitadas");
                  onMotivoFilterChange("ALL");
                  setPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 border-b-2 py-3.5 text-[14px] transition-colors duration-150 ${
                  activeTab === "rejeitadas"
                    ? "border-[var(--brand-primary)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Rejeitadas
                <span className="rounded-full bg-[var(--status-danger-tint)] px-2 py-0.5 text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                  {rejeitadas.length}
                </span>
              </button>
            </div>

            {activeTab === "revisao" && (
              <span className="hidden text-[13px] text-[var(--text-tertiary)] lg:inline">
                Nenhuma oferta desta lista sobe ao ERP sem confirmação humana
              </span>
            )}
          </div>

          {/* Table Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex h-9 w-full max-w-[320px] items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar produto, filial, solicitante ou ID..."
                className="w-full bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              {activeTab !== "cadastradas" && availableMotivos.length > 0 && (
                <select
                  value={motivoFilter || "ALL"}
                  onChange={(e) => {
                    onMotivoFilterChange(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 cursor-pointer rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] outline-none"
                >
                  <option value="ALL">Todos os motivos</option>
                  {availableMotivos.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Table Content */}
          <div className="overflow-x-auto">
            {activeTab === "cadastradas" ? (
              <div className="min-w-[880px]">
                <div className="flex items-center gap-4 border-y border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                  <div className="w-[240px] shrink-0">Produto / Linha</div>
                  <div className="w-[100px] shrink-0">Filial</div>
                  <div className="w-[140px] shrink-0">Preço / Desconto</div>
                  <div className="w-[132px] shrink-0">Vigência</div>
                  <div className="flex-1">Status e observação</div>
                </div>

                {filteredCadastradas
                  .slice(startIdx, startIdx + PAGE_SIZE)
                  .map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-4 border-b border-[var(--border-default)] px-5 py-3.5 last:border-b-0"
                    >
                      <div className="flex w-[240px] shrink-0 flex-col gap-0.5">
                        <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {c.descricao_produto}
                        </span>
                        <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                          {c.id_linha} · Cód. {c.cod_produto} · {c.solicitante}
                        </span>
                      </div>

                      <div className="flex w-[100px] shrink-0 flex-col gap-0.5">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {c.cod_filial}
                        </span>
                        <span className="truncate text-[13px] text-[var(--text-tertiary)]">
                          {c.nome_filial.replace(/^Loja\s+/i, "")}
                        </span>
                      </div>

                      <div className="flex w-[140px] shrink-0 flex-col gap-0.5">
                        <span className="text-[14px] font-semibold text-[var(--text-primary)] tabular-nums">
                          {formatBrl(c.preco_promocional)}
                        </span>
                        <span className="text-[13px] text-[var(--status-success)] tabular-nums">
                          -{formatPct(c.desconto_pct)} (de {formatBrl(c.preco_atual)})
                        </span>
                      </div>

                      <div className="flex w-[132px] shrink-0 flex-col gap-0.5">
                        <span className="text-[13px] text-[var(--text-primary)] tabular-nums">
                          {formatShortDateBr(c.data_inicio)} a{" "}
                          {formatShortDateBr(c.data_fim)}
                        </span>
                        <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                          {c.duracao_dias} dias
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-tint)] px-2.5 py-0.5 text-[13px] font-medium text-[var(--status-success)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" />
                            {c.origem_aprovacao === "revisao_humana"
                              ? "Aprovada na revisão"
                              : "Cadastrada"}
                          </span>
                          {c.foi_normalizada && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-info-tint)] px-2.5 py-0.5 text-[13px] font-medium text-[var(--status-info)]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-info)]" />
                              Formato normalizado
                            </span>
                          )}
                        </div>
                        <span className="text-[13px] text-[var(--text-secondary)]">
                          {c.motivo_aprovacao}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="min-w-[840px]">
                <div className="flex items-center gap-3 border-y border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                  <div className="w-[196px] shrink-0">Produto / Linha</div>
                  <div className="w-[76px] shrink-0">Filial</div>
                  <div className="w-[116px] shrink-0">Preço / Custo</div>
                  <div className="w-[116px] shrink-0">Vigência</div>
                  <div className="flex-1">Motivo e orientação</div>
                  {activeTab === "revisao" && (
                    <div className="w-[172px] shrink-0 text-right">Decisão</div>
                  )}
                </div>

                {filteredExcecoes
                  .slice(startIdx, startIdx + PAGE_SIZE)
                  .map((e) => {
                    const isBelowCost =
                      e.preco_promocional !== null &&
                      e.custo !== null &&
                      e.preco_promocional < e.custo;
                    const isSuggestion = e.motivo_codigo === "H05";
                    const isReview = activeTab === "revisao";

                    return (
                      <div
                        key={e.id}
                        className="flex items-center gap-3 border-b border-[var(--border-default)] px-5 py-3.5 last:border-b-0"
                      >
                        <div className="flex w-[196px] shrink-0 flex-col gap-0.5">
                          <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                            {e.descricao_produto}
                          </span>
                          <span className="truncate text-[13px] text-[var(--text-tertiary)] tabular-nums">
                            {e.id_linha} ·{" "}
                            {e.cod_produto
                              ? `Cód. ${e.cod_produto}`
                              : e.cod_produto_sugerido
                                ? `Sug. ${e.cod_produto_sugerido}`
                                : "Sem código"}{" "}
                            · {e.solicitante}
                          </span>
                        </div>

                        <div className="flex w-[76px] shrink-0 flex-col gap-0.5">
                          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                            {e.cod_filial || "Vazia"}
                          </span>
                          <span className="truncate text-[13px] text-[var(--text-tertiary)]">
                            {e.nome_filial
                              ? e.nome_filial.replace(/^Loja\s+/i, "")
                              : "Inexistente"}
                          </span>
                        </div>

                        <div className="flex w-[116px] shrink-0 flex-col gap-0.5">
                          <span
                            className={`text-[14px] font-semibold tabular-nums ${
                              isBelowCost
                                ? "text-[var(--status-danger)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            {e.preco_promocional !== null
                              ? formatBrl(e.preco_promocional)
                              : e.preco_raw || "Vazio"}
                          </span>
                          <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                            {e.custo !== null
                              ? `Custo ${formatBrl(e.custo)}`
                              : "Sem ref."}
                          </span>
                        </div>

                        <div className="flex w-[116px] shrink-0 flex-col gap-0.5">
                          <span className="text-[13px] text-[var(--text-primary)] tabular-nums">
                            {e.data_inicio && e.data_fim
                              ? `${formatShortDateBr(e.data_inicio)} a ${formatShortDateBr(e.data_fim)}`
                              : `${e.data_inicio_raw || "?"} a ${e.data_fim_raw || "?"}`}
                          </span>
                          <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                            {e.duracao_dias !== null
                              ? `${e.duracao_dias} dias`
                              : "Incompleta"}
                          </span>
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-medium ${
                                !isReview
                                  ? "bg-[var(--status-danger-tint)] text-[var(--status-danger)]"
                                  : isSuggestion
                                    ? "bg-[var(--status-info-tint)] text-[var(--status-info)]"
                                    : "bg-[var(--status-warning-tint)] text-[var(--status-warning)]"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  !isReview
                                    ? "bg-[var(--status-danger)]"
                                    : isSuggestion
                                      ? "bg-[var(--status-info)]"
                                      : "bg-[var(--status-warning)]"
                                }`}
                              />
                              {e.motivo_principal}
                            </span>
                            {e.todos_motivos.length > 1 && (
                              <span className="whitespace-nowrap text-[13px] font-medium text-[var(--text-tertiary)]">
                                +{e.todos_motivos.length - 1} alerta(s)
                              </span>
                            )}
                          </div>
                          <p className="text-[13px] leading-[19px] text-[var(--text-secondary)]">
                            {e.explicacao_ia}
                          </p>
                        </div>

                        {isReview && (
                          <div className="flex w-[172px] shrink-0 items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === e.id}
                              onClick={() => handleAction(e.id, "aprovar")}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[6px] bg-[var(--brand-primary)] px-2.5 text-[13px] font-semibold text-white transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)] disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5 stroke-[2]" />
                              Aprovar
                            </button>
                            <button
                              type="button"
                              disabled={busyId === e.id}
                              onClick={() => handleAction(e.id, "rejeitar")}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--status-danger)] transition-[background-color] duration-150 hover:bg-[var(--status-danger-tint)] disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5 stroke-[2]" />
                              Rejeitar
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            {activeListLength === 0 && (
              <div className="px-5 py-10 text-center text-[14px] text-[var(--text-tertiary)]">
                Nenhum item encontrado com os filtros aplicados.
              </div>
            )}
          </div>

          {/* Pagination Footer */}
          {activeListLength > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] px-5 py-3.5">
              <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                Mostrando {startIdx + 1} a{" "}
                {Math.min(startIdx + PAGE_SIZE, activeListLength)} de{" "}
                {activeListLength} itens
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 cursor-pointer rounded-[6px] border border-[var(--border-default)] px-2.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Anterior
                </button>
                <span className="px-2 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 cursor-pointer rounded-[6px] border border-[var(--border-default)] px-2.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
