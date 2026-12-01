"use client";

import {
  ArrowRight,
  ChevronRight,
  Download,
  Upload,
} from "lucide-react";
import type { DashboardFilters, DashboardMetrics } from "@/types/promo";
import { formatDateBr, formatPct } from "@/lib/format";
import { SelectDropdown } from "./SelectDropdown";

interface DashboardViewProps {
  metrics: DashboardMetrics | null;
  loading: boolean;
  filters: DashboardFilters;
  onFiltersChange: (next: DashboardFilters) => void;
  onOpenTriagem: (tab: "cadastradas" | "revisao" | "rejeitadas", motivo?: string) => void;
  onOpenImport: () => void;
  onExportExcel: () => void;
}

export function DashboardView({
  metrics,
  loading,
  filters,
  onFiltersChange,
  onOpenTriagem,
  onOpenImport,
  onExportExcel,
}: DashboardViewProps) {
  const totais = metrics?.totais ?? {
    recebidas: 0,
    cadastradas: 0,
    revisao: 0,
    rejeitadas: 0,
    taxaAprovacao: 0,
    descontoMedio: 0,
  };

  const hasData = (metrics?.lotes.length ?? 0) > 0;
  const activeLote =
    filters.loteId && filters.loteId !== "ALL"
      ? metrics?.lotes.find((l) => l.id === filters.loteId)
      : metrics?.lotes[0];

  const maxRej = Math.max(
    ...(metrics?.rejeicoesPorMotivo.map((r) => r.quantidade) ?? [1]),
    1
  );
  const maxDisc = Math.max(
    ...(metrics?.descontoPorCategoria.map((c) => c.descontoMedio) ?? [25]),
    20
  );

  const pctRev =
    totais.recebidas > 0
      ? Math.round((totais.revisao / totais.recebidas) * 1000) / 10
      : 0;
  const pctRej =
    totais.recebidas > 0
      ? Math.round((totais.rejeitadas / totais.recebidas) * 1000) / 10
      : 0;

  const hasActiveFilters = Boolean(
    (filters.filial && filters.filial !== "ALL") ||
      (filters.produto && filters.produto !== "ALL") ||
      (filters.loteId && filters.loteId !== "ALL") ||
      filters.dataInicio ||
      filters.dataFim
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-[36px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            Dashboard
          </h1>
          <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
            {activeLote
              ? `Resumo das promoções validadas com referência em ${formatDateBr(activeLote.data_referencia)}.`
              : "Envie a primeira planilha comercial para acompanhar aprovações, revisões e erros por filial."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasData && (
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-button)] transition-[background-color,border-color] duration-150 hover:bg-[var(--bg-hover)]"
            >
              <Download className="h-4 w-4 stroke-[1.75]" />
              Exportar Excel
            </button>
          )}
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-[var(--text-on-brand)] shadow-[var(--shadow-button)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
          >
            <Upload className="h-4 w-4 stroke-[1.75]" />
            Enviar planilha
          </button>
        </div>
      </div>

      {/* Empty state if no spreadsheet uploaded yet */}
      {!loading && !hasData ? (
        <div className="flex flex-col items-start gap-5 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8">
          <div className="flex flex-col gap-1.5 max-w-xl">
            <h2 className="text-[20px] leading-[28px] font-semibold text-[var(--text-primary)]">
              Nenhuma planilha importada ainda
            </h2>
            <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
              Envie o arquivo Excel (.xlsx) ou CSV (.csv) com as promoções da semana para validar preços, margens, vigências e filiais automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-[var(--text-on-brand)] shadow-[var(--shadow-button)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
          >
            Ir para Importar planilha
            <ArrowRight className="h-4 w-4 stroke-[1.75]" />
          </button>
        </div>
      ) : (
        <>
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <SelectDropdown
              prefix="Filial"
              value={filters.filial || "ALL"}
              onChange={(val) => onFiltersChange({ ...filters, filial: val })}
              triggerClassName="max-w-[230px]"
              menuWidthClassName="min-w-[260px]"
              options={[
                { value: "ALL", label: "Todas" },
                ...(metrics?.filiais ?? []).map((f) => ({
                  value: f.cod_filial,
                  label: `${f.cod_filial} · ${f.cidade}`,
                  description: `${f.nome} (${f.situacao === "ativa" ? "Ativa" : "Encerrada"})`,
                })),
              ]}
            />

            <SelectDropdown
              prefix="Produto"
              value={filters.produto || "ALL"}
              onChange={(val) => onFiltersChange({ ...filters, produto: val })}
              searchable
              searchPlaceholder="Buscar código ou nome do produto..."
              triggerClassName="max-w-[250px]"
              menuWidthClassName="min-w-[300px]"
              options={[
                { value: "ALL", label: "Todos" },
                ...(metrics?.produtos ?? []).map((p) => ({
                  value: p.cod_produto,
                  label: `${p.cod_produto} · ${p.descricao}`,
                  description: p.categoria,
                })),
              ]}
            />

            <label className="flex h-9 items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[13px] transition-[border-color,background-color] duration-150 hover:border-[#CFD7D3] hover:bg-[var(--bg-hover)]">
              <span className="text-[var(--text-tertiary)]">De</span>
              <input
                type="date"
                value={filters.dataInicio || ""}
                onChange={(e) =>
                  onFiltersChange({ ...filters, dataInicio: e.target.value })
                }
                className="cursor-pointer bg-transparent font-medium text-[var(--text-primary)] outline-none tabular-nums"
              />
            </label>

            <label className="flex h-9 items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[13px] transition-[border-color,background-color] duration-150 hover:border-[#CFD7D3] hover:bg-[var(--bg-hover)]">
              <span className="text-[var(--text-tertiary)]">Até</span>
              <input
                type="date"
                value={filters.dataFim || ""}
                onChange={(e) =>
                  onFiltersChange({ ...filters, dataFim: e.target.value })
                }
                className="cursor-pointer bg-transparent font-medium text-[var(--text-primary)] outline-none tabular-nums"
              />
            </label>

            {(metrics?.lotes.length ?? 0) > 1 && (
              <SelectDropdown
                prefix="Planilha"
                value={filters.loteId || "ALL"}
                onChange={(val) => onFiltersChange({ ...filters, loteId: val })}
                align="right"
                triggerClassName="max-w-[270px]"
                menuWidthClassName="min-w-[300px]"
                options={[
                  {
                    value: "ALL",
                    label: `Todas (${metrics?.lotes.length})`,
                    description: "Consolidado de todas as planilhas enviadas",
                  },
                  ...(metrics?.lotes ?? []).map((l) => ({
                    value: l.id,
                    label: `${l.nome_arquivo} (${formatDateBr(l.data_referencia)})`,
                    description: `${l.total_cadastradas} cadastradas · ${l.total_revisao} revisão · ${l.total_rejeitadas} rejeitadas`,
                  })),
                ]}
              />
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => onFiltersChange({})}
                className="h-9 cursor-pointer px-2.5 text-[13px] font-medium text-[var(--brand-primary)] transition-colors duration-150 hover:text-[var(--brand-primary-hover)]"
              >
                Limpar filtros
              </button>
            )}
          </div>

          {/* 4-Column Unified Commerza KPI Strip */}
          <div className="grid grid-cols-1 overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] sm:grid-cols-2 xl:grid-cols-4">
            {/* Total */}
            <div className="flex flex-col border-b border-[var(--border-default)] sm:border-r xl:border-b-0">
              <div className="flex flex-col gap-1.5 px-5 py-5">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Total recebidas
                </span>
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {totais.recebidas}
                </span>
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px]">
                <span className="text-[var(--text-tertiary)]">
                  {metrics?.lotes.length === 1
                    ? "1 planilha enviada"
                    : `${metrics?.lotes.length ?? 0} planilhas enviadas`}
                </span>
                <span className="font-medium text-[var(--text-secondary)]">
                  100% conferido
                </span>
              </div>
            </div>

            {/* Cadastradas */}
            <div className="flex flex-col border-b border-[var(--border-default)] xl:border-r xl:border-b-0">
              <div className="flex flex-col gap-1.5 px-5 py-5">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Cadastradas no ERP
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-[28px] leading-[36px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {totais.cadastradas}
                  </span>
                  <span className="text-[13px] font-semibold text-[var(--status-success)] tabular-nums">
                    {formatPct(totais.taxaAprovacao)}
                  </span>
                </div>
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px]">
                <span className="text-[var(--text-tertiary)] tabular-nums">
                  Desconto médio: {formatPct(totais.descontoMedio)}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenTriagem("cadastradas")}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--brand-primary)] transition-colors duration-150 hover:text-[var(--brand-primary-hover)]"
                >
                  Ver
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Revisão Humana */}
            <div className="flex flex-col border-b border-[var(--border-default)] sm:border-r sm:border-b-0">
              <div className="flex flex-col gap-1.5 px-5 py-5">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Em revisão humana
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-[28px] leading-[36px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {totais.revisao}
                  </span>
                  <span className="text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                    {formatPct(pctRev)}
                  </span>
                </div>
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px]">
                <span className="text-[var(--text-tertiary)]">
                  Aguardando confirmação
                </span>
                <button
                  type="button"
                  onClick={() => onOpenTriagem("revisao")}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--brand-primary)] transition-colors duration-150 hover:text-[var(--brand-primary-hover)]"
                >
                  Revisar
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Rejeitadas */}
            <div className="flex flex-col">
              <div className="flex flex-col gap-1.5 px-5 py-5">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Rejeitadas
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-[28px] leading-[36px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {totais.rejeitadas}
                  </span>
                  <span className="text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                    {formatPct(pctRej)}
                  </span>
                </div>
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px]">
                <span className="truncate text-[var(--text-tertiary)]">
                  {metrics?.errosPorFilial[0]
                    ? `Maior foco: ${metrics.errosPorFilial[0].cod_filial} (${metrics.errosPorFilial[0].taxaProblema}%)`
                    : "Bloqueios automáticos"}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenTriagem("rejeitadas")}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-semibold text-[var(--brand-primary)] transition-colors duration-150 hover:text-[var(--brand-primary-hover)]"
                >
                  Motivos
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Executive Summary from AI (plain business Portuguese) */}
          {activeLote?.resumo_ia && (
            <div className="flex flex-col gap-1 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-4">
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                Resumo da análise
              </span>
              <p className="max-w-[78ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
                {activeLote.resumo_ia}
              </p>
            </div>
          )}

          {/* Main 2-column stage: Left Charts + Right Action Queue */}
          <div className="flex flex-col gap-6 xl:flex-row xl:items-stretch">
            {/* Left: Rejeições por motivo + Desconto médio por categoria */}
            <div className="flex flex-1 flex-col justify-between gap-6 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
              <div className="flex flex-col gap-4">
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex flex-col gap-0.5">
                    <h2 className="text-[16px] leading-[24px] font-semibold text-[var(--text-primary)]">
                      Rejeições por motivo
                    </h2>
                    <p className="text-[13px] leading-[18px] text-[var(--text-tertiary)]">
                      Promoções bloqueadas automaticamente antes do cadastro
                    </p>
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                    Total: {totais.rejeitadas}
                  </span>
                </div>

                {metrics && metrics.rejeicoesPorMotivo.length > 0 ? (
                  <div className="flex flex-col gap-3">
                    {metrics.rejeicoesPorMotivo.map((item) => {
                      const pct = Math.max((item.quantidade / maxRej) * 100, 6);
                      return (
                        <button
                          key={item.motivo}
                          type="button"
                          onClick={() => onOpenTriagem("rejeitadas", item.motivo)}
                          className="group flex cursor-pointer items-center gap-3 text-left"
                        >
                          <span className="w-[190px] shrink-0 truncate text-[13px] text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] sm:w-[210px]">
                            {item.motivo}
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--chart-grid)]">
                            <div
                              className="h-2 rounded-full bg-[var(--status-danger)] transition-[width] duration-200"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-8 shrink-0 text-right text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                            {item.quantidade}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-4 text-[14px] text-[var(--text-tertiary)]">
                    Nenhuma rejeição para os filtros selecionados.
                  </p>
                )}
              </div>

              {/* Desconto médio por categoria */}
              <div className="flex flex-col gap-4 border-t border-[var(--border-default)] pt-5">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]">
                    Desconto médio por categoria ({totais.cadastradas} cadastradas)
                  </h3>
                </div>
                {metrics && metrics.descontoPorCategoria.length > 0 ? (
                  <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                    {metrics.descontoPorCategoria.map((cat) => {
                      const pct = Math.min((cat.descontoMedio / maxDisc) * 100, 100);
                      return (
                        <div key={cat.categoria} className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between text-[13px]">
                            <span className="truncate text-[var(--text-secondary)]">
                              {cat.categoria}
                            </span>
                            <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                              {formatPct(cat.descontoMedio)}
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--chart-grid)]">
                            <div
                              className="h-1.5 rounded-full bg-[var(--brand-primary)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--text-tertiary)]">
                    Sem promoções cadastradas para este recorte.
                  </p>
                )}
              </div>
            </div>

            {/* Right: Commerza Emerald Action Queue Panel */}
            <aside className="flex w-full shrink-0 flex-col justify-between gap-5 rounded-[12px] bg-[var(--hero-bg)] p-6 text-[var(--hero-text)] xl:w-[344px]">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[16px] leading-[24px] font-semibold">
                    Fila de revisão
                  </h2>
                  <span className="rounded-full border border-[var(--hero-border)] bg-[var(--hero-raised)] px-2.5 py-0.5 text-[13px] font-semibold text-[var(--hero-text-muted)] tabular-nums">
                    {totais.revisao} abertos
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <div className="text-[32px] leading-[40px] font-semibold tabular-nums">
                    {totais.revisao} {totais.revisao === 1 ? "item" : "itens"}
                  </div>
                  <p className="text-[13px] leading-[18px] text-[var(--hero-text-muted)]">
                    {totais.revisao > 0
                      ? "Bloqueados até confirmação humana"
                      : "Nenhuma pendência aguardando decisão"}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  {(metrics?.filaRevisao ?? []).map((item) => (
                    <button
                      key={item.motivo}
                      type="button"
                      onClick={() => onOpenTriagem("revisao", item.motivo)}
                      className="flex cursor-pointer items-center justify-between rounded-[8px] border border-[var(--hero-border)] bg-[var(--hero-raised)] px-3 py-2.5 text-left transition-[background-color] duration-150 hover:bg-[#0d6e55]"
                    >
                      <div className="flex flex-col gap-0.5 pr-2">
                        <span className="text-[13px] leading-[18px] font-semibold text-white tabular-nums">
                          {item.quantidade} {item.motivo.toLowerCase()}
                        </span>
                        <span className="text-[13px] leading-[18px] text-[var(--hero-text-muted)]">
                          {item.subtitulo}
                        </span>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hero-text-muted)]" />
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenTriagem("revisao")}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] bg-white text-[14px] font-semibold text-[var(--hero-bg)] transition-[opacity] duration-150 hover:opacity-95"
              >
                Abrir fila de revisão
                <ArrowRight className="h-4 w-4" />
              </button>
            </aside>
          </div>

          {/* Bottom Business Insight: Taxa de problemas por filial */}
          <div className="overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <div className="flex flex-col gap-2 border-b border-[var(--border-default)] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[16px] leading-[24px] font-semibold text-[var(--text-primary)]">
                  Filiais com maior taxa de problemas
                </h2>
                <p className="text-[13px] leading-[18px] text-[var(--text-tertiary)]">
                  Clique em uma loja para filtrar os indicadores acima por unidade
                </p>
              </div>
              {filters.filial && filters.filial !== "ALL" && (
                <button
                  type="button"
                  onClick={() => onFiltersChange({ ...filters, filial: "ALL" })}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] sm:self-auto"
                >
                  Mostrar todas as filiais
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                <div className="flex items-center gap-4 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-6 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                  <div className="w-[260px] shrink-0">Filial</div>
                  <div className="w-[90px] shrink-0 text-right">Recebidas</div>
                  <div className="w-[100px] shrink-0 text-right">Cadastradas</div>
                  <div className="w-[88px] shrink-0 text-right">Revisão</div>
                  <div className="w-[92px] shrink-0 text-right">Rejeitadas</div>
                  <div className="flex-1 pl-4">Taxa de problema</div>
                </div>

                {(metrics?.errosPorFilial ?? []).map((f) => {
                  const isSelected = filters.filial === f.cod_filial;
                  const barColor =
                    f.taxaProblema >= 60
                      ? "bg-[var(--status-danger)]"
                      : f.taxaProblema >= 45
                        ? "bg-[var(--status-warning)]"
                        : "bg-[var(--brand-primary)]";
                  const textColor =
                    f.taxaProblema >= 60
                      ? "text-[var(--status-danger)]"
                      : f.taxaProblema >= 45
                        ? "text-[var(--status-warning)]"
                        : "text-[var(--brand-primary)]";
                  return (
                    <button
                      key={f.cod_filial}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (!isSelected) {
                          onFiltersChange({ ...filters, filial: f.cod_filial });
                        }
                      }}
                      className={`flex w-full cursor-pointer items-center gap-4 border-b border-[var(--border-default)] px-6 py-3 text-left transition-[background-color] duration-150 last:border-b-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand-primary)] ${
                        isSelected
                          ? "bg-[var(--brand-primary-tint)]"
                          : "hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <div className="flex w-[260px] shrink-0 items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                        <span className="truncate">{f.nome}</span>
                        {isSelected && (
                          <span className="shrink-0 rounded-full bg-[var(--brand-primary)] px-2 py-0.5 text-[11px] font-semibold text-white">
                            Filtrada
                          </span>
                        )}
                      </div>
                      <div className="w-[90px] shrink-0 text-right text-[14px] text-[var(--text-primary)] tabular-nums">
                        {f.recebidas}
                      </div>
                      <div className="w-[100px] shrink-0 text-right text-[14px] font-medium text-[var(--status-success)] tabular-nums">
                        {f.cadastradas}
                      </div>
                      <div className="w-[88px] shrink-0 text-right text-[14px] font-medium text-[var(--status-warning)] tabular-nums">
                        {f.revisao}
                      </div>
                      <div className="w-[92px] shrink-0 text-right text-[14px] font-medium text-[var(--status-danger)] tabular-nums">
                        {f.rejeitadas}
                      </div>
                      <div className="flex flex-1 items-center gap-3 pl-4">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--chart-grid)]">
                          <div
                            className={`h-2 rounded-full ${barColor}`}
                            style={{ width: `${f.taxaProblema}%` }}
                          />
                        </div>
                        <span
                          className={`w-10 shrink-0 text-right text-[13px] font-semibold tabular-nums ${textColor}`}
                        >
                          {f.taxaProblema}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
