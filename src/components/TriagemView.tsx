"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type {
  Produto,
  PromocaoCadastrada,
  PromocaoExcecao,
} from "@/types/promo";
import type { ReviewEdits } from "@/lib/db";
import { formatBrl, formatPct, formatShortDateBr } from "@/lib/format";
import { SelectDropdown } from "./SelectDropdown";
import { DatePicker } from "./DatePicker";

export type TriagemTab = "cadastradas" | "revisao" | "rejeitadas";

interface TriagemViewProps {
  cadastradas: PromocaoCadastrada[];
  revisao: PromocaoExcecao[];
  rejeitadas: PromocaoExcecao[];
  produtos: Produto[];
  activeTab: TriagemTab;
  onTabChange: (tab: TriagemTab) => void;
  motivoFilter: string;
  onMotivoFilterChange: (motivo: string) => void;
  onResolveReview: (
    id: string,
    acao: "aprovar" | "rejeitar",
    edits?: ReviewEdits
  ) => Promise<void>;
  onExportExcel: (tab: TriagemTab) => void;
  onOpenImport: () => void;
}

const PAGE_SIZE = 10;

function calcDays(start: string, end: string): number | null {
  if (!start || !end) return null;
  const [y1, m1, d1] = start.split("-").map(Number);
  const [y2, m2, d2] = end.split("-").map(Number);
  if (!y1 || !y2) return null;
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function TriagemView({
  cadastradas,
  revisao,
  rejeitadas,
  produtos,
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

  // Edit modal state for Revisão humana (with transitions.dev 06-modal open/close)
  const [editingItem, setEditingItem] = useState<PromocaoExcecao | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalClosing, setModalClosing] = useState(false);
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editCodProduto, setEditCodProduto] = useState("");
  const [editPreco, setEditPreco] = useState("");
  const [editDataInicio, setEditDataInicio] = useState("");
  const [editDataFim, setEditDataFim] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);

  // Sliding tab underline (transitions.dev 16-tabs-sliding)
  const tabRefs = useRef<Record<TriagemTab, HTMLButtonElement | null>>({
    cadastradas: null,
    revisao: null,
    rejeitadas: null,
  });
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const hasMountedTabs = useRef(false);

  useEffect(() => {
    const syncIndicator = (animate: boolean) => {
      const btn = tabRefs.current[activeTab];
      const ind = indicatorRef.current;
      if (!btn || !ind) return;
      if (!animate) {
        const prev = ind.style.transition;
        ind.style.transition = "none";
        ind.style.transform = `translateX(${btn.offsetLeft}px)`;
        ind.style.width = `${btn.offsetWidth}px`;
        void ind.offsetWidth;
        ind.style.transition = prev;
      } else {
        ind.style.transform = `translateX(${btn.offsetLeft}px)`;
        ind.style.width = `${btn.offsetWidth}px`;
      }
    };
    const animate = hasMountedTabs.current;
    hasMountedTabs.current = true;
    requestAnimationFrame(() => syncIndicator(animate));
    const onResize = () => syncIndicator(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeTab, cadastradas.length, revisao.length, rejeitadas.length]);

  useEffect(() => {
    return () => {
      if (modalTimerRef.current) clearTimeout(modalTimerRef.current);
    };
  }, []);

  const triggerShake = () => {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 300);
    });
  };

  const openEditModal = (item: PromocaoExcecao) => {
    if (modalTimerRef.current) {
      clearTimeout(modalTimerRef.current);
      modalTimerRef.current = null;
    }
    setEditingItem(item);
    setModalClosing(false);
    setEditCodProduto(item.cod_produto || item.cod_produto_sugerido || "");
    setEditPreco(
      item.preco_promocional !== null ? item.preco_promocional.toFixed(2) : ""
    );
    setEditDataInicio(item.data_inicio || "");
    setEditDataFim(item.data_fim || "");
    setEditError(null);
    requestAnimationFrame(() => setModalOpen(true));
  };

  const closeEditModal = () => {
    if (!editingItem) return;
    setModalOpen(false);
    setModalClosing(true);
    if (modalTimerRef.current) clearTimeout(modalTimerRef.current);
    modalTimerRef.current = setTimeout(() => {
      setModalClosing(false);
      setEditingItem(null);
      modalTimerRef.current = null;
    }, 160);
  };

  const selectedEditProd = useMemo(
    () => produtos.find((p) => p.cod_produto === editCodProduto) ?? null,
    [produtos, editCodProduto]
  );

  const parsedEditPreco = useMemo(() => {
    const cleaned = editPreco.trim().replace(",", ".");
    const n = Number(cleaned);
    return cleaned !== "" && Number.isFinite(n) && n > 0 ? n : null;
  }, [editPreco]);

  const editDuration = useMemo(
    () => calcDays(editDataInicio, editDataFim),
    [editDataInicio, editDataFim]
  );

  const handleSaveEditAndApprove = async () => {
    if (!editingItem) return;
    if (!selectedEditProd) {
      setEditError("Selecione um produto válido do catálogo.");
      triggerShake();
      return;
    }
    if (parsedEditPreco === null) {
      setEditError("Informe um preço promocional válido maior que zero.");
      triggerShake();
      return;
    }
    if (!editDataInicio || !editDataFim || (editDuration !== null && editDuration < 0)) {
      setEditError("Informe um período válido (data fim maior ou igual ao início).");
      triggerShake();
      return;
    }

    setBusyId(editingItem.id);
    setEditError(null);
    try {
      await onResolveReview(editingItem.id, "aprovar", {
        cod_produto: selectedEditProd.cod_produto,
        preco_promocional: parsedEditPreco,
        data_inicio: editDataInicio,
        data_fim: editDataFim,
      });
      closeEditModal();
    } finally {
      setBusyId(null);
    }
  };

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
            Acompanhe ofertas aprovadas automaticamente, corrija ou decida itens em revisão humana e consulte os bloqueios.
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
        <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {/* Commerza Tabs with sliding underline (transitions.dev 16-tabs-sliding) */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-default)] px-5">
            <div className="relative flex items-center gap-6 overflow-x-auto">
              <span ref={indicatorRef} className="t-tabs-indicator" aria-hidden="true" />
              <button
                ref={(el) => {
                  tabRefs.current.cadastradas = el;
                }}
                type="button"
                onClick={() => {
                  onTabChange("cadastradas");
                  onMotivoFilterChange("ALL");
                  setPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 py-3.5 text-[14px] transition-colors duration-150 ${
                  activeTab === "cadastradas"
                    ? "font-semibold text-[var(--text-primary)]"
                    : "font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Cadastradas
                <span className="rounded-full bg-[var(--status-success-tint)] px-2 py-0.5 text-[13px] font-semibold text-[var(--status-success)] tabular-nums">
                  {cadastradas.length}
                </span>
              </button>

              <button
                ref={(el) => {
                  tabRefs.current.revisao = el;
                }}
                type="button"
                onClick={() => {
                  onTabChange("revisao");
                  onMotivoFilterChange("ALL");
                  setPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 py-3.5 text-[14px] transition-colors duration-150 ${
                  activeTab === "revisao"
                    ? "font-semibold text-[var(--text-primary)]"
                    : "font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Revisão humana
                <span className="rounded-full bg-[var(--status-warning-tint)] px-2 py-0.5 text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {revisao.length}
                </span>
              </button>

              <button
                ref={(el) => {
                  tabRefs.current.rejeitadas = el;
                }}
                type="button"
                onClick={() => {
                  onTabChange("rejeitadas");
                  onMotivoFilterChange("ALL");
                  setPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 py-3.5 text-[14px] transition-colors duration-150 ${
                  activeTab === "rejeitadas"
                    ? "font-semibold text-[var(--text-primary)]"
                    : "font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
                Você pode corrigir preço, produto ou data antes de aprovar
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
                <SelectDropdown
                  value={motivoFilter || "ALL"}
                  onChange={(val) => {
                    onMotivoFilterChange(val);
                    setPage(1);
                  }}
                  align="right"
                  triggerClassName="min-w-[200px] max-w-[260px]"
                  menuWidthClassName="min-w-[250px]"
                  options={[
                    { value: "ALL", label: "Todos os motivos" },
                    ...availableMotivos.map((m) => ({
                      value: m,
                      label: m,
                    })),
                  ]}
                />
              )}
            </div>
          </div>

          {/* Table Content */}
          <div className="overflow-x-auto">
            {activeTab === "cadastradas" ? (
              <div className="min-w-[860px]">
                <div className="flex items-center gap-4 border-y border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                  <div className="w-[240px] shrink-0">Produto / Linha</div>
                  <div className="w-[100px] shrink-0">Filial</div>
                  <div className="w-[144px] shrink-0">Preço / Desconto</div>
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
                        <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                          {c.descricao_produto}
                        </span>
                        <span className="truncate text-[13px] text-[var(--text-tertiary)] tabular-nums">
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

                      <div className="flex w-[144px] shrink-0 flex-col gap-0.5">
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

                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--status-success-tint)] px-2.5 py-0.5 text-[13px] font-medium text-[var(--status-success)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" />
                            {c.origem_aprovacao === "revisao_humana"
                              ? "Aprovada na revisão"
                              : "Cadastrada"}
                          </span>
                          {c.foi_normalizada && (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--status-info-tint)] px-2.5 py-0.5 text-[13px] font-medium text-[var(--status-info)]">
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
              <div className="min-w-[880px]">
                <div className="flex items-center gap-3 border-y border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                  <div className="w-[190px] shrink-0">Produto / Linha</div>
                  <div className="w-[74px] shrink-0">Filial</div>
                  <div className="w-[114px] shrink-0">Preço / Custo</div>
                  <div className="w-[112px] shrink-0">Vigência</div>
                  <div className="flex-1">Motivo e orientação</div>
                  {activeTab === "revisao" && (
                    <div className="w-[216px] shrink-0 text-right">Decisão</div>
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
                        className="flex min-h-[96px] items-start gap-3 border-b border-[var(--border-default)] px-5 py-3.5 transition-colors duration-100 last:border-b-0 hover:bg-[var(--bg-hover)]"
                      >
                        <div className="flex w-[190px] shrink-0 flex-col gap-0.5">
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

                        <div className="flex w-[74px] shrink-0 flex-col gap-0.5">
                          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                            {e.cod_filial || "Vazia"}
                          </span>
                          <span className="truncate text-[13px] text-[var(--text-tertiary)]">
                            {e.nome_filial
                              ? e.nome_filial.replace(/^Loja\s+/i, "")
                              : "Inexistente"}
                          </span>
                        </div>

                        <div className="flex w-[114px] shrink-0 flex-col gap-0.5">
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

                        <div className="flex w-[112px] shrink-0 flex-col gap-0.5">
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
                              {isSuggestion ||
                              e.motivo_principal ===
                                "Formato interpretado por IA" ||
                              e.normalizacoes.some((n) => n.origem === "ia") ? (
                                <Sparkles className="h-3 w-3 shrink-0 stroke-[2]" />
                              ) : (
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                    !isReview
                                      ? "bg-[var(--status-danger)]"
                                      : "bg-[var(--status-warning)]"
                                  }`}
                                />
                              )}
                              {e.motivo_principal}
                            </span>
                            {e.todos_motivos.length > 1 && (
                              <span className="whitespace-nowrap text-[13px] font-medium text-[var(--text-tertiary)]">
                                +{e.todos_motivos.length - 1} alerta(s)
                              </span>
                            )}
                          </div>
                          <p
                            title={e.explicacao_ia}
                            className="line-clamp-2 text-[13px] leading-[19px] text-[var(--text-secondary)]"
                          >
                            {e.explicacao_ia}
                          </p>
                        </div>

                        {isReview && (
                          <div className="flex w-[216px] shrink-0 items-center justify-end gap-1.5 pt-0.5">
                            <button
                              type="button"
                              title="Corrigir valor, produto ou data antes de aprovar"
                              disabled={busyId === e.id}
                              onClick={() => openEditModal(e)}
                              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                            >
                              <Pencil className="h-3.5 w-3.5 stroke-[1.8]" />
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
                            <button
                              type="button"
                              disabled={busyId === e.id}
                              onClick={() => handleAction(e.id, "aprovar")}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[6px] bg-[var(--brand-primary)] px-2.5 text-[13px] font-semibold text-white transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)] disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5 stroke-[2]" />
                              Aprovar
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
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-button)] transition-colors duration-150 hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-tertiary)] disabled:shadow-none"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Anterior
                </button>

                <div className="hidden items-center gap-1 sm:flex">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                    .filter(
                      (p) =>
                        totalPages <= 7 ||
                        p === 1 ||
                        p === totalPages ||
                        Math.abs(p - safePage) <= 1
                    )
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1];
                      const showEllipsis = prev && p - prev > 1;
                      const isCurrent = p === safePage;
                      return (
                        <span key={p} className="flex items-center gap-1">
                          {showEllipsis && (
                            <span className="px-1 text-[13px] text-[var(--text-tertiary)]">
                              ...
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPage(p)}
                            aria-current={isCurrent ? "page" : undefined}
                            className={`h-8 min-w-[32px] cursor-pointer rounded-[7px] px-2 text-[13px] tabular-nums transition-colors duration-150 ${
                              isCurrent
                                ? "border border-[var(--brand-primary)]/30 bg-[var(--brand-primary-tint)] font-semibold text-[var(--brand-primary)]"
                                : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {p}
                          </button>
                        </span>
                      );
                    })}
                </div>

                <span className="px-2 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums sm:hidden">
                  {safePage} / {totalPages}
                </span>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] bg-[var(--brand-primary)] px-3 text-[13px] font-semibold text-white shadow-[var(--shadow-button)] transition-colors duration-150 hover:bg-[var(--brand-primary-hover)] disabled:cursor-not-allowed disabled:border disabled:border-[var(--border-default)] disabled:bg-[var(--bg-subtle)] disabled:font-medium disabled:text-[var(--text-tertiary)] disabled:shadow-none"
                >
                  Próxima
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Corrigir e aprovar item de Revisão Humana (transitions.dev 06-modal) */}
      {editingItem &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className={`t-modal-backdrop fixed inset-0 bg-[#0F172A]/45 ${
              modalOpen ? "is-open" : modalClosing ? "is-closing" : ""
            }`}
            onClick={closeEditModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            className={`t-modal relative z-10 flex w-full max-w-[540px] flex-col rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)] ${
              modalOpen ? "is-open" : modalClosing ? "is-closing" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-default)] px-6 py-4">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[18px] leading-[24px] font-semibold text-[var(--text-primary)]">
                  Corrigir promoção ({editingItem.id_linha})
                </h2>
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Filial {editingItem.cod_filial} · Solicitado por{" "}
                  {editingItem.solicitante}
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={closeEditModal}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-4 px-6 py-5">
              {/* Alert context */}
              <div className="rounded-[8px] border border-[var(--status-warning)]/25 bg-[var(--status-warning-tint)] px-3.5 py-2.5 text-[13px] leading-[19px] text-[var(--status-warning)]">
                <strong>{editingItem.motivo_principal}:</strong>{" "}
                {editingItem.explicacao_ia}
              </div>

              {/* Produto */}
              <div className="flex flex-col gap-1.5 text-[13px]">
                <span className="font-medium text-[var(--text-primary)]">
                  Produto no catálogo
                </span>
                <SelectDropdown
                  value={editCodProduto}
                  onChange={setEditCodProduto}
                  placeholder="Selecione um produto..."
                  searchable
                  searchPlaceholder="Buscar código ou nome do produto..."
                  size="md"
                  fullWidth
                  options={produtos.map((p) => ({
                    value: p.cod_produto,
                    label: `${p.cod_produto} · ${p.descricao}`,
                    description: `Atual ${formatBrl(p.preco_atual)} · Custo ${formatBrl(p.custo)} · ${p.categoria}`,
                  }))}
                />
              </div>

              {/* Preço promocional + live margin simulation */}
              <div className="flex flex-col gap-1.5">
                <label className="flex flex-col gap-1.5 text-[13px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Preço promocional (R$)
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editPreco}
                    onChange={(e) => {
                      setEditPreco(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    placeholder="Ex.: 14.90"
                    className={`t-input h-10 rounded-[8px] border bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--text-primary)] outline-none tabular-nums focus:border-[var(--brand-primary)] ${
                      editError
                        ? "border-[var(--status-danger)]"
                        : "border-[var(--border-default)]"
                    } ${shaking ? "is-shaking" : ""}`}
                  />
                </label>

                {selectedEditProd && parsedEditPreco !== null && (
                  <div className="flex flex-wrap items-center gap-3 rounded-[8px] bg-[var(--bg-subtle)] px-3 py-2 text-[13px] tabular-nums">
                    <span className="text-[var(--text-secondary)]">
                      Atual: <strong>{formatBrl(selectedEditProd.preco_atual)}</strong>
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      Custo: <strong>{formatBrl(selectedEditProd.custo)}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        parsedEditPreco < selectedEditProd.custo ||
                        parsedEditPreco >= selectedEditProd.preco_atual
                          ? "text-[var(--status-danger)]"
                          : "text-[var(--status-success)]"
                      }`}
                    >
                      {parsedEditPreco >= selectedEditProd.preco_atual
                        ? "Sem desconto (acima do atual)"
                        : parsedEditPreco < selectedEditProd.custo
                          ? `Abaixo do custo (${formatBrl(parsedEditPreco - selectedEditProd.custo)})`
                          : `Desconto ${formatPct((1 - parsedEditPreco / selectedEditProd.preco_atual) * 100)} · Margem ${formatPct(((parsedEditPreco - selectedEditProd.custo) / parsedEditPreco) * 100)}`}
                    </span>
                  </div>
                )}
              </div>

              {/* Datas */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 text-[13px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Data de início
                  </span>
                  <DatePicker
                    value={editDataInicio}
                    onChange={setEditDataInicio}
                    clearable={false}
                    size="md"
                    fullWidth
                    placement="top"
                  />
                </div>

                <div className="flex flex-col gap-1.5 text-[13px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Data de fim{" "}
                    {editDuration !== null && editDuration >= 0 && (
                      <span className="font-normal text-[var(--text-tertiary)] tabular-nums">
                        ({editDuration} dias)
                      </span>
                    )}
                  </span>
                  <DatePicker
                    value={editDataFim}
                    onChange={setEditDataFim}
                    clearable={false}
                    size="md"
                    fullWidth
                    align="right"
                    placement="top"
                  />
                </div>
              </div>

              {editError && (
                <p className="text-[13px] font-medium text-[var(--status-danger)]">
                  {editError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-b-[12px] border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-6 py-3.5">
              <button
                type="button"
                disabled={busyId === editingItem.id}
                onClick={async () => {
                  await handleAction(editingItem.id, "rejeitar");
                  closeEditModal();
                }}
                className="cursor-pointer text-[13px] font-medium text-[var(--status-danger)] hover:underline"
              >
                Rejeitar promoção
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="h-9 cursor-pointer rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busyId === editingItem.id}
                  onClick={handleSaveEditAndApprove}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[13px] font-semibold text-white shadow-[var(--shadow-button)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)] disabled:opacity-50"
                >
                  <Check className="h-4 w-4 stroke-[2]" />
                  Salvar e aprovar
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
        )}
    </div>
  );
}
