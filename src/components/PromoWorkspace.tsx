"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CheckSquare,
  Menu,
  Tag,
  Upload,
  X,
} from "lucide-react";
import type {
  DashboardFilters,
  DashboardMetrics,
  PromocaoCadastrada,
  PromocaoExcecao,
} from "@/types/promo";
import type { ReviewEdits } from "@/lib/db";
import { DashboardView } from "./DashboardView";
import { ImportView } from "./ImportView";
import { TriagemView, type TriagemTab } from "./TriagemView";

type ActiveView = "dashboard" | "triagem" | "importar";

export function PromoWorkspace() {
  const [view, setView] = useState<ActiveView>("dashboard");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Dashboard state
  const [filters, setFilters] = useState<DashboardFilters>({});
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);

  // Triagem state
  const [triagemTab, setTriagemTab] = useState<TriagemTab>("revisao");
  const [motivoFilter, setMotivoFilter] = useState("ALL");
  const [cadastradas, setCadastradas] = useState<PromocaoCadastrada[]>([]);
  const [revisao, setRevisao] = useState<PromocaoExcecao[]>([]);
  const [rejeitadas, setRejeitadas] = useState<PromocaoExcecao[]>([]);

  // Feedback toast (transitions.dev 22-toast open/close asymmetry)
  const [toast, setToast] = useState<string | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    setToastOpen(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastOpen(false);
    }, 3200);
  };

  const fetchDashboard = useCallback(async (f: DashboardFilters) => {
    setLoadingDashboard(true);
    try {
      const qs = new URLSearchParams();
      if (f.loteId && f.loteId !== "ALL") qs.set("loteId", f.loteId);
      if (f.filial && f.filial !== "ALL") qs.set("filial", f.filial);
      if (f.produto && f.produto !== "ALL") qs.set("produto", f.produto);
      if (f.dataInicio) qs.set("dataInicio", f.dataInicio);
      if (f.dataFim) qs.set("dataFim", f.dataFim);
      const res = await fetch(`/api/dashboard?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as DashboardMetrics;
        setMetrics(data);
      }
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  const fetchTriagem = useCallback(async (loteId?: string) => {
    const qs = new URLSearchParams();
    if (loteId && loteId !== "ALL") qs.set("loteId", loteId);
    const res = await fetch(`/api/triagem?${qs.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      setCadastradas(data.cadastradas || []);
      setRevisao(data.revisao || []);
      setRejeitadas(data.rejeitadas || []);
    }
  }, []);

  useEffect(() => {
    void fetchDashboard(filters);
  }, [filters, fetchDashboard]);

  useEffect(() => {
    void fetchTriagem(filters.loteId);
  }, [filters.loteId, fetchTriagem]);

  const handleResolveReview = async (
    id: string,
    acao: "aprovar" | "rejeitar",
    edits?: ReviewEdits
  ) => {
    const res = await fetch(`/api/revisao/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao, edits }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Não foi possível salvar a decisão.");
      return;
    }
    showToast(
      acao === "aprovar"
        ? edits
          ? "Promoção corrigida e aprovada no ERP."
          : "Promoção aprovada e gravada no ERP."
        : "Promoção movida para rejeitadas."
    );
    await Promise.all([
      fetchDashboard(filters),
      fetchTriagem(filters.loteId),
    ]);
  };

  const handleDeleteLote = async (loteId: string) => {
    const res = await fetch(`/api/lotes/${loteId}`, { method: "DELETE" });
    if (!res.ok) {
      showToast("Não foi possível remover o envio.");
      return;
    }
    const nextFilters =
      filters.loteId === loteId ? { ...filters, loteId: undefined } : filters;
    setFilters(nextFilters);
    showToast("Envio removido do histórico.");
    await Promise.all([
      fetchDashboard(nextFilters),
      fetchTriagem(nextFilters.loteId),
    ]);
  };

  const handleExportExcel = (
    tab: "all" | TriagemTab = "all",
    explicitLoteId?: string
  ) => {
    const qs = new URLSearchParams({ tab });
    const targetLote = explicitLoteId ?? filters.loteId;
    if (targetLote && targetLote !== "ALL") {
      qs.set("loteId", targetLote);
    }
    window.location.href = `/api/exportar?${qs.toString()}`;
  };

  const handleOpenTriagem = (tab: TriagemTab, motivo?: string) => {
    setTriagemTab(tab);
    setMotivoFilter(motivo || "ALL");
    setView("triagem");
    setMobileNavOpen(false);
  };

  const handleImportSuccess = async () => {
    setFilters({});
    await Promise.all([fetchDashboard({}), fetchTriagem()]);
  };

  const handleSelectLoteAndOpen = (
    loteId: string,
    target: "dashboard" | "triagem",
    tab?: TriagemTab
  ) => {
    setFilters({ loteId });
    if (tab) {
      setTriagemTab(tab);
      setMotivoFilter("ALL");
    }
    setView(target);
  };

  const pendingReviewCount = revisao.length;

  const navItems: {
    id: ActiveView;
    label: string;
    icon: typeof BarChart3;
    badge?: number;
  }[] = [
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
    {
      id: "triagem",
      label: "Triagem",
      icon: CheckSquare,
      badge: pendingReviewCount > 0 ? pendingReviewCount : undefined,
    },
    { id: "importar", label: "Importar planilha", icon: Upload },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2.5 px-2 py-1">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary)]">
          <Tag className="h-[18px] w-[18px] stroke-[1.9] text-white" />
        </div>
        <span className="text-[16px] font-bold tracking-[-0.01em] text-[var(--text-primary)]">
          PromoValid
        </span>
      </div>

      <div className="flex flex-col gap-0.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5">
        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
          Atacado Distribuidor
        </span>
        <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
          60 produtos · 6 filiais ativas
        </span>
      </div>

      <nav aria-label="Navegação principal" className="flex flex-col gap-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                setMobileNavOpen(false);
              }}
              className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-[8px] px-2.5 py-2.5 text-left text-[14px] transition-[background-color,color] duration-150 ${
                isActive
                  ? "bg-[var(--brand-tint)] font-semibold text-[var(--brand-primary)]"
                  : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 stroke-[1.75] ${
                    isActive
                      ? "text-[var(--brand-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                />
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span className="rounded-full bg-[var(--status-warning-tint)] px-2 py-0.5 text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[var(--bg-canvas)]">
      <aside className="hidden w-[248px] shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto">
        {renderSidebarContent()}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/45"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 flex w-[260px] flex-col bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-popover)]">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setMobileNavOpen(false)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Abrir menu"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--border-default)] text-[var(--text-primary)]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-[16px] font-bold text-[var(--text-primary)]">
              PromoValid
            </span>
          </div>
          {pendingReviewCount > 0 && (
            <button
              type="button"
              onClick={() => handleOpenTriagem("revisao")}
              className="rounded-full bg-[var(--status-warning-tint)] px-3 py-1 text-[13px] font-semibold text-[var(--status-warning)] tabular-nums"
            >
              {pendingReviewCount} em revisão
            </button>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <div key={view} className="t-view-enter">
            {view === "dashboard" && (
              <DashboardView
                metrics={metrics}
                loading={loadingDashboard}
                filters={filters}
                onFiltersChange={setFilters}
                onOpenTriagem={handleOpenTriagem}
                onOpenImport={() => setView("importar")}
                onExportExcel={() => handleExportExcel("all")}
              />
            )}

            {view === "triagem" && (
              <TriagemView
                cadastradas={cadastradas}
                revisao={revisao}
                rejeitadas={rejeitadas}
                produtos={metrics?.produtos ?? []}
                activeTab={triagemTab}
                onTabChange={setTriagemTab}
                motivoFilter={motivoFilter}
                onMotivoFilterChange={setMotivoFilter}
                onResolveReview={handleResolveReview}
                onExportExcel={(tab) => handleExportExcel(tab)}
                onOpenImport={() => setView("importar")}
              />
            )}

            {view === "importar" && (
              <ImportView
                lotes={metrics?.lotes ?? []}
                cadastradas={cadastradas}
                revisao={revisao}
                rejeitadas={rejeitadas}
                produtos={metrics?.produtos ?? []}
                onImportSuccess={handleImportSuccess}
                onDeleteLote={handleDeleteLote}
                onSelectLoteAndOpen={handleSelectLoteAndOpen}
                onExportExcel={(loteId) => handleExportExcel("all", loteId)}
              />
            )}
          </div>
        </main>
      </div>

      <div
        role="status"
        aria-live="polite"
        className={`t-toast fixed right-5 bottom-5 z-50 rounded-[10px] bg-[#0F172A] px-4 py-3 text-[14px] font-medium text-white shadow-[var(--shadow-popover)] ${
          toastOpen ? "is-open" : ""
        }`}
      >
        {toast}
      </div>
    </div>
  );
}
