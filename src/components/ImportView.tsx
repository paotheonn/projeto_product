"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { parseSpreadsheetBuffer } from "@/lib/parser";
import type {
  LoteImportacao,
  Produto,
  PromocaoCadastrada,
  PromocaoExcecao,
  RawPromoRow,
} from "@/types/promo";
import {
  formatBrl,
  formatDateBr,
  formatPct,
  formatShortDateBr,
} from "@/lib/format";
import { DatePicker } from "./DatePicker";
import { SelectDropdown } from "./SelectDropdown";

type StagedCadastrada = Omit<PromocaoCadastrada, "id" | "lote_id" | "criado_em"> & {
  _tempId: string;
  _editedInPreview?: boolean;
};

type StagedExcecao = Omit<PromocaoExcecao, "id" | "lote_id" | "criado_em"> & {
  _tempId: string;
};

interface StagedImportPreview {
  nomeArquivo: string;
  dataReferencia: string;
  resumoIa: string;
  cadastradas: StagedCadastrada[];
  excecoes: StagedExcecao[];
}

interface SavedImportSummary {
  loteId: string;
  nomeArquivo: string;
  dataReferencia: string;
  recebidas: number;
  cadastradas: number;
  revisao: number;
  rejeitadas: number;
  normalizadas: number;
  resumoIa: string;
  topRejeicoes: Array<{ motivo: string; quantidade: number }>;
  topRevisoes: Array<{ motivo: string; quantidade: number }>;
}

interface ImportViewProps {
  lotes: LoteImportacao[];
  cadastradas: PromocaoCadastrada[];
  revisao: PromocaoExcecao[];
  rejeitadas: PromocaoExcecao[];
  produtos: Produto[];
  onImportSuccess: (loteId: string) => Promise<void>;
  onDeleteLote: (loteId: string) => Promise<void>;
  onSelectLoteAndOpen: (
    loteId: string,
    target: "dashboard" | "triagem",
    tab?: "cadastradas" | "revisao" | "rejeitadas"
  ) => void;
  onExportExcel: (loteId?: string) => void;
}

const PREVIEW_PAGE_SIZE = 10;

function diffDaysIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map(Number);
  const [y2, m2, d2] = endIso.split("-").map(Number);
  if (!y1 || !y2) return 0;
  return Math.round(
    (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000
  );
}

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

export function ImportView({
  lotes,
  cadastradas,
  revisao,
  rejeitadas,
  produtos,
  onImportSuccess,
  onDeleteLote,
  onSelectLoteAndOpen,
  onExportExcel,
}: ImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<RawPromoRow[]>([]);
  const [totalPreviewCount, setTotalPreviewCount] = useState(0);
  const [preAiHintCount, setPreAiHintCount] = useState(0);
  const [preModalOpen, setPreModalOpen] = useState(false);
  const [preModalClosing, setPreModalClosing] = useState(false);
  const preModalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dataReferencia, setDataReferencia] = useState("2026-11-30");
  const [editingDateRef, setEditingDateRef] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Two distinct summary states:
  // 1) staged: dry-run preview before saving to DB (editable!)
  // 2) savedSummary: already persisted import summary
  const [staged, setStaged] = useState<StagedImportPreview | null>(null);
  const [stagedTab, setStagedTab] = useState<
    "revisao" | "cadastradas" | "rejeitadas" | "resumo"
  >("revisao");
  const [stagedSearch, setStagedSearch] = useState("");
  const [stagedPage, setStagedPage] = useState(1);

  const [savedSummary, setSavedSummary] = useState<SavedImportSummary | null>(
    null
  );

  // Inline edit modal for staged review items (transitions.dev 06-modal + 12-error-state-shake)
  const [editingStaged, setEditingStaged] = useState<StagedExcecao | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalClosing, setModalClosing] = useState(false);
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shaking, setShaking] = useState(false);
  const [editCodProduto, setEditCodProduto] = useState("");
  const [editPreco, setEditPreco] = useState("");
  const [editDataInicio, setEditDataInicio] = useState("");
  const [editDataFim, setEditDataFim] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (modalTimerRef.current) clearTimeout(modalTimerRef.current);
      if (preModalTimerRef.current) clearTimeout(preModalTimerRef.current);
    };
  }, []);

  const closePreAnalysisModal = () => {
    if (analyzing) return;
    setPreModalOpen(false);
    setPreModalClosing(true);
    if (preModalTimerRef.current) clearTimeout(preModalTimerRef.current);
    preModalTimerRef.current = setTimeout(() => {
      setPreModalClosing(false);
      setSelectedFile(null);
      setPreviewRows([]);
      setTotalPreviewCount(0);
      setPreAiHintCount(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
      preModalTimerRef.current = null;
    }, 160);
  };

  const triggerShake = () => {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 300);
    });
  };

  const closeEditStagedModal = () => {
    if (!editingStaged) return;
    setModalOpen(false);
    setModalClosing(true);
    if (modalTimerRef.current) clearTimeout(modalTimerRef.current);
    modalTimerRef.current = setTimeout(() => {
      setModalClosing(false);
      setEditingStaged(null);
      modalTimerRef.current = null;
    }, 160);
  };

  const produtoMap = useMemo(
    () => new Map(produtos.map((p) => [p.cod_produto, p])),
    [produtos]
  );

  const openSavedBatchSummary = (lote: LoteImportacao) => {
    const cadLote = cadastradas.filter((c) => c.lote_id === lote.id);
    const revLote = revisao.filter((r) => r.lote_id === lote.id);
    const rejLote = rejeitadas.filter((r) => r.lote_id === lote.id);

    setStaged(null);
    setConfirmDeleteId(null);
    setSavedSummary({
      loteId: lote.id,
      nomeArquivo: lote.nome_arquivo,
      dataReferencia: lote.data_referencia,
      recebidas: cadLote.length + revLote.length + rejLote.length,
      cadastradas: cadLote.length,
      revisao: revLote.length,
      rejeitadas: rejLote.length,
      normalizadas: cadLote.filter((c) => c.foi_normalizada).length,
      resumoIa: lote.resumo_ia ?? "",
      topRejeicoes: countByMotivo(rejLote),
      topRevisoes: countByMotivo(revLote),
    });
  };

  const handleFilePicked = async (file: File) => {
    setErrorMsg(null);
    setSavedSummary(null);
    setStaged(null);
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith(".xlsx") &&
      !lower.endsWith(".xls") &&
      !lower.endsWith(".csv")
    ) {
      setErrorMsg("Formato não suportado. Envie um arquivo .xlsx ou .csv.");
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const rows = parseSpreadsheetBuffer(buf, file.name);
      if (rows.length === 0) {
        setErrorMsg(
          "Não encontramos linhas de promoções neste arquivo. Verifique as colunas."
        );
        return;
      }

      // Quick client pre-scan to flag rows that likely need AI interpretation
      const aiLikely = rows.filter((r) => {
        const codEmptyWithDesc = !r.cod_produto.trim() && Boolean(r.descricao_produto.trim());
        const fil = r.filial.trim();
        const nonCodeFil = Boolean(fil) && !/^F[0-9A-Z]{1,2}$/i.test(fil);
        const p = r.preco_promocional.trim();
        const nonNumPrice = Boolean(p) && !/^(R\$\s*)?-?[\d.,]+$/i.test(p);
        const d1 = r.data_inicio.trim();
        const d2 = r.data_fim.trim();
        const isStdDate = (d: string) =>
          !d || /^\d{4}-\d{2}-\d{2}$/.test(d) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(d) || /^\d{5}$/.test(d);
        return codEmptyWithDesc || nonCodeFil || nonNumPrice || !isStdDate(d1) || !isStdDate(d2);
      }).length;

      if (preModalTimerRef.current) {
        clearTimeout(preModalTimerRef.current);
        preModalTimerRef.current = null;
      }
      setPreModalClosing(false);
      setSelectedFile(file);
      setTotalPreviewCount(rows.length);
      setPreAiHintCount(aiLikely);
      setPreviewRows(rows.slice(0, 8));
      requestAnimationFrame(() => setPreModalOpen(true));
    } catch {
      setErrorMsg(
        "Não foi possível ler o arquivo selecionado. Confira se é um Excel ou CSV válido."
      );
    }
  };

  const openStagedFromResponse = (data: {
    nomeArquivo: string;
    dataReferencia: string;
    resumoIa: string;
    cadastradas: Array<Omit<PromocaoCadastrada, "id" | "lote_id" | "criado_em">>;
    excecoes: Array<Omit<PromocaoExcecao, "id" | "lote_id" | "criado_em">>;
  }) => {
    const stagedCad: StagedCadastrada[] = (data.cadastradas ?? []).map(
      (c, idx) => ({
        ...c,
        _tempId: `cad-${idx}-${c.id_linha}`,
      })
    );
    const stagedExc: StagedExcecao[] = (data.excecoes ?? []).map((e, idx) => ({
      ...e,
      _tempId: `exc-${idx}-${e.id_linha}`,
    }));

    const hasReview = stagedExc.some((e) => e.status === "REVISAO_HUMANA");
    setStaged({
      nomeArquivo: data.nomeArquivo,
      dataReferencia: data.dataReferencia,
      resumoIa: data.resumoIa,
      cadastradas: stagedCad,
      excecoes: stagedExc,
    });
    setStagedTab(hasReview ? "revisao" : "resumo");
    setStagedSearch("");
    setStagedPage(1);
    setSavedSummary(null);
  };

  const handleAnalyzeFile = async () => {
    if (!selectedFile) return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append("file", selectedFile);
      form.append("dataReferencia", dataReferencia);
      form.append("preview", "true");

      const res = await fetch("/api/importar", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao analisar planilha.");
      }
      setPreModalOpen(false);
      setPreModalClosing(false);
      setSelectedFile(null);
      setPreviewRows([]);
      setTotalPreviewCount(0);
      setPreAiHintCount(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
      openStagedFromResponse(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao analisar planilha."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeSample = async () => {
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          useSample: true,
          preview: true,
          dataReferencia,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao analisar planilha de exemplo.");
      }
      openStagedFromResponse(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao analisar planilha."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCommitStaged = async () => {
    if (!staged) return;
    setCommitting(true);
    setErrorMsg(null);
    try {
      const cleanCad = staged.cadastradas.map(
        ({ _tempId: _t, _editedInPreview: _e, ...rest }) => rest
      );
      const cleanExc = staged.excecoes.map(({ _tempId: _t, ...rest }) => rest);

      const res = await fetch("/api/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commit: true,
          nomeArquivo: staged.nomeArquivo,
          dataReferencia: staged.dataReferencia,
          resumoIa: staged.resumoIa,
          cadastradas: cleanCad,
          excecoes: cleanExc,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao confirmar importação.");
      }

      setSelectedFile(null);
      setPreviewRows([]);
      setTotalPreviewCount(0);
      setStaged(null);
      setSavedSummary({
        loteId: data.lote.id,
        nomeArquivo: data.lote.nome_arquivo,
        dataReferencia: data.lote.data_referencia,
        recebidas: data.totais.recebidas,
        cadastradas: data.totais.cadastradas,
        revisao: data.totais.revisao,
        rejeitadas: data.totais.rejeitadas,
        normalizadas: data.totais.normalizadas ?? 0,
        resumoIa: data.resumoIa ?? data.lote.resumo_ia ?? "",
        topRejeicoes: data.topRejeicoes ?? [],
        topRevisoes: data.topRevisoes ?? [],
      });
      await onImportSuccess(data.lote.id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao confirmar importação."
      );
    } finally {
      setCommitting(false);
    }
  };

  // Inline staged decision helpers
  const approveStagedItem = (
    item: StagedExcecao,
    edits?: {
      cod_produto?: string;
      preco_promocional?: number;
      data_inicio?: string;
      data_fim?: string;
    }
  ) => {
    if (!staged) return;
    const finalCod =
      (edits?.cod_produto ?? item.cod_produto ?? item.cod_produto_sugerido ?? "").trim() ||
      "SEM_COD";
    const prod = produtoMap.get(finalCod);
    const finalPreco =
      edits?.preco_promocional !== undefined
        ? edits.preco_promocional
        : item.preco_promocional ?? 0;
    const finalInicio = edits?.data_inicio ?? item.data_inicio ?? staged.dataReferencia;
    const finalFim = edits?.data_fim ?? item.data_fim ?? staged.dataReferencia;
    const precoAtual = prod?.preco_atual ?? item.preco_atual ?? finalPreco;
    const custo = prod?.custo ?? item.custo ?? 0;
    const descontoPct =
      precoAtual > 0
        ? Math.round((1 - finalPreco / precoAtual) * 1000) / 10
        : 0;
    const margemPos =
      finalPreco > 0
        ? Math.round(((finalPreco - custo) / finalPreco) * 1000) / 10
        : 0;

    const newCad: StagedCadastrada = {
      _tempId: `cad-from-${item._tempId}`,
      _editedInPreview: true,
      id_linha: item.id_linha,
      cod_produto: finalCod,
      descricao_produto: prod?.descricao ?? item.descricao_produto,
      categoria: prod?.categoria ?? "Outros",
      cod_filial: item.cod_filial ?? "F01",
      nome_filial: item.nome_filial ?? item.cod_filial ?? "Filial",
      preco_promocional: finalPreco,
      preco_atual: precoAtual,
      custo,
      desconto_pct: descontoPct,
      margem_pct: margemPos,
      data_inicio: finalInicio,
      data_fim: finalFim,
      duracao_dias: diffDaysIso(finalInicio, finalFim),
      solicitante: item.solicitante,
      foi_normalizada: Boolean(edits) || item.normalizacoes.length > 0,
      normalizacoes: item.normalizacoes,
      origem_aprovacao: "revisao_humana",
      motivo_aprovacao: edits
        ? `Corrigida e aprovada na prévia da importação (${item.motivo_principal}).`
        : `Aprovada manualmente na prévia da importação (${item.motivo_principal}).`,
    };

    setStaged({
      ...staged,
      cadastradas: [newCad, ...staged.cadastradas],
      excecoes: staged.excecoes.filter((e) => e._tempId !== item._tempId),
    });
  };

  const rejectStagedItem = (item: StagedExcecao) => {
    if (!staged) return;
    setStaged({
      ...staged,
      excecoes: staged.excecoes.map((e) =>
        e._tempId === item._tempId
          ? {
              ...e,
              status: "REJEITADA" as const,
              explicacao_ia: `Rejeitada manualmente antes da importação. ${e.explicacao_ia}`,
            }
          : e
      ),
    });
  };

  const openEditStagedModal = (item: StagedExcecao) => {
    if (modalTimerRef.current) {
      clearTimeout(modalTimerRef.current);
      modalTimerRef.current = null;
    }
    setEditingStaged(item);
    setModalClosing(false);
    setEditCodProduto(item.cod_produto || item.cod_produto_sugerido || "");
    setEditPreco(
      item.preco_promocional !== null ? String(item.preco_promocional) : ""
    );
    setEditDataInicio(item.data_inicio || "");
    setEditDataFim(item.data_fim || "");
    setEditError(null);
    requestAnimationFrame(() => setModalOpen(true));
  };

  const parsedEditPreco = useMemo(() => {
    const cleaned = editPreco.trim().replace(",", ".");
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }, [editPreco]);

  const selectedEditProd = useMemo(
    () => (editCodProduto ? produtoMap.get(editCodProduto) ?? null : null),
    [editCodProduto, produtoMap]
  );

  const editDuration = useMemo(() => {
    if (!editDataInicio || !editDataFim) return null;
    return diffDaysIso(editDataInicio, editDataFim);
  }, [editDataInicio, editDataFim]);

  const handleSaveEditStaged = () => {
    if (!editingStaged) return;
    if (!editCodProduto) {
      setEditError("Selecione um produto válido do catálogo.");
      triggerShake();
      return;
    }
    if (parsedEditPreco === null || parsedEditPreco <= 0) {
      setEditError("Informe um preço promocional válido maior que zero.");
      triggerShake();
      return;
    }
    if (selectedEditProd && parsedEditPreco >= selectedEditProd.preco_atual) {
      setEditError(
        `O preço promocional deve ser menor que o preço atual (${formatBrl(selectedEditProd.preco_atual)}).`
      );
      triggerShake();
      return;
    }
    if (!editDataInicio || !editDataFim) {
      setEditError("Informe as datas de início e fim da promoção.");
      triggerShake();
      return;
    }
    if (editDataFim < editDataInicio) {
      setEditError("A data final não pode ser anterior à data inicial.");
      triggerShake();
      return;
    }

    approveStagedItem(editingStaged, {
      cod_produto: editCodProduto,
      preco_promocional: Math.round(parsedEditPreco * 100) / 100,
      data_inicio: editDataInicio,
      data_fim: editDataFim,
    });
    closeEditStagedModal();
  };

  const handleDeleteBatch = async (loteId: string) => {
    setDeletingId(loteId);
    try {
      await onDeleteLote(loteId);
      setConfirmDeleteId(null);
      if (savedSummary?.loteId === loteId) {
        setSavedSummary(null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  // =========================================================================
  // VIEW 1: STAGED DRY-RUN PREVIEW (Before committing to DB!)
  // =========================================================================
  if (staged) {
    const stagedRevisao = staged.excecoes.filter(
      (e) => e.status === "REVISAO_HUMANA"
    );
    const stagedRejeitadas = staged.excecoes.filter(
      (e) => e.status === "REJEITADA"
    );
    const total =
      staged.cadastradas.length +
      stagedRevisao.length +
      stagedRejeitadas.length;
    const normalizadas = staged.cadastradas.filter(
      (c) => c.foi_normalizada
    ).length;
    const pctCad =
      total > 0 ? Math.round((staged.cadastradas.length / total) * 1000) / 10 : 0;
    const pctRev =
      total > 0 ? Math.round((stagedRevisao.length / total) * 1000) / 10 : 0;
    const pctRej =
      total > 0 ? Math.round((stagedRejeitadas.length / total) * 1000) / 10 : 0;

    const topRevisoes = countByMotivo(stagedRevisao);
    const topRejeicoes = countByMotivo(stagedRejeitadas);
    const dupCount =
      topRejeicoes.find((r) => r.motivo === "Duplicata exata")?.quantidade ?? 0;

    const q = stagedSearch.trim().toLowerCase();
    const filteredRev = stagedRevisao.filter(
      (e) =>
        !q ||
        e.id_linha.toLowerCase().includes(q) ||
        (e.cod_produto || "").toLowerCase().includes(q) ||
        e.descricao_produto.toLowerCase().includes(q) ||
        (e.cod_filial || "").toLowerCase().includes(q) ||
        e.motivo_principal.toLowerCase().includes(q)
    );
    const filteredCad = staged.cadastradas.filter(
      (c) =>
        !q ||
        c.id_linha.toLowerCase().includes(q) ||
        c.cod_produto.toLowerCase().includes(q) ||
        c.descricao_produto.toLowerCase().includes(q) ||
        c.cod_filial.toLowerCase().includes(q)
    );
    const filteredRej = stagedRejeitadas.filter(
      (e) =>
        !q ||
        e.id_linha.toLowerCase().includes(q) ||
        (e.cod_produto || "").toLowerCase().includes(q) ||
        e.descricao_produto.toLowerCase().includes(q) ||
        (e.cod_filial || "").toLowerCase().includes(q) ||
        e.motivo_principal.toLowerCase().includes(q)
    );

    const activeCount =
      stagedTab === "revisao"
        ? filteredRev.length
        : stagedTab === "cadastradas"
          ? filteredCad.length
          : stagedTab === "rejeitadas"
            ? filteredRej.length
            : 0;
    const totalPages = Math.max(1, Math.ceil(activeCount / PREVIEW_PAGE_SIZE));
    const safePage = Math.min(stagedPage, totalPages);
    const startIdx = (safePage - 1) * PREVIEW_PAGE_SIZE;

    return (
      <div key="staged-preview" className="t-view-enter flex flex-col gap-6">
        {/* Staging Top Bar */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-warning-tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--status-warning)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-warning)]" />
                Prévia da importação · nada foi gravado ainda
              </span>
            </div>
            <h1 className="text-[28px] leading-[36px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Revisar antes de importar
            </h1>
            <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
              {staged.nomeArquivo} · Referência{" "}
              {formatDateBr(staged.dataReferencia)} · {total} promoções
              analisadas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={committing}
              onClick={() => {
                setStaged(null);
                setErrorMsg(null);
              }}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-[14px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-button)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <X className="h-4 w-4" />
              Descartar
            </button>

            <button
              type="button"
              disabled={committing}
              onClick={handleCommitStaged}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-[var(--text-on-brand)] shadow-[var(--shadow-button)] transition-colors hover:bg-[var(--brand-primary-hover)] disabled:opacity-90"
            >
              <Check className="h-4 w-4 stroke-[2.25]" />
              {committing ? (
                <span className="t-shimmer" data-text="Gravando importação...">
                  Gravando importação...
                </span>
              ) : (
                `Confirmar importação (${staged.cadastradas.length} no ERP)`
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-[12px] border border-[var(--status-danger)] bg-[var(--status-danger-tint)] px-4 py-3 text-[14px] font-medium text-[var(--status-danger)]">
            {errorMsg}
          </div>
        )}

        {/* Duplicate Warning Banner */}
        {dupCount > 0 && staged.cadastradas.length === 0 && (
          <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--status-warning)]/40 bg-[var(--status-warning-tint)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warning)]" />
              <div className="flex flex-col gap-0.5 text-[14px]">
                <span className="font-semibold text-[var(--status-warning)]">
                  Esta planilha parece já ter sido importada anteriormente
                </span>
                <span className="text-[13px] text-[var(--status-warning)]/90">
                  Foram detectadas {dupCount} duplicatas exatas que já existem no ERP e nenhuma linha nova entraria automaticamente. Você pode descartar esta prévia sem gravar nada.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStaged(null)}
              className="shrink-0 cursor-pointer rounded-[8px] border border-[var(--status-warning)]/40 bg-white px-3.5 py-2 text-[13px] font-semibold text-[var(--status-warning)] hover:bg-[var(--bg-hover)]"
            >
              Descartar prévia
            </button>
          </div>
        )}

        {/* Live 4-Column KPI Strip */}
        <div className="overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex h-2 w-full overflow-hidden bg-[var(--chart-grid)]">
            <div
              className="bg-[var(--brand-primary)] transition-all duration-300"
              style={{ width: `${pctCad}%` }}
            />
            <div
              className="bg-[var(--status-warning)] transition-all duration-300"
              style={{ width: `${pctRev}%` }}
            />
            <div
              className="bg-[var(--status-danger)] transition-all duration-300"
              style={{ width: `${pctRej}%` }}
            />
          </div>

          <div className="grid grid-cols-1 divide-y divide-[var(--border-default)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Total analisadas
              </span>
              <span className="text-[28px] leading-[36px] font-semibold text-[var(--text-primary)] tabular-nums">
                {total}
              </span>
              <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                {normalizadas}{" "}
                {normalizadas === 1
                  ? "recuperada por formatação"
                  : "recuperadas por formatação"}
              </span>
            </div>

            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Prontas para o ERP
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-success)] tabular-nums">
                  {staged.cadastradas.length}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-success)] tabular-nums">
                  {formatPct(pctCad)}
                </span>
              </div>
              <span className="text-[13px] text-[var(--text-tertiary)]">
                Sobem ao confirmar importação
              </span>
            </div>

            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Revisão humana
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {stagedRevisao.length}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {formatPct(pctRev)}
                </span>
              </div>
              <span className="text-[13px] text-[var(--text-tertiary)]">
                Edite aqui ou deixe para a triagem
              </span>
            </div>

            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Rejeitadas
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-danger)] tabular-nums">
                  {stagedRejeitadas.length}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                  {formatPct(pctRej)}
                </span>
              </div>
              <span className="text-[13px] text-[var(--text-tertiary)]">
                Bloqueadas automaticamente
              </span>
            </div>
          </div>
        </div>

        {/* Interactive Staging Panel */}
        <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {/* Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-default)] px-5">
            <div className="flex items-center gap-6 overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setStagedTab("revisao");
                  setStagedPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 border-b-2 py-3.5 text-[14px] whitespace-nowrap transition-colors ${
                  stagedTab === "revisao"
                    ? "border-[var(--brand-primary)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Revisão humana
                <span className="rounded-full bg-[var(--status-warning-tint)] px-2 py-0.5 text-[12px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {stagedRevisao.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStagedTab("cadastradas");
                  setStagedPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 border-b-2 py-3.5 text-[14px] whitespace-nowrap transition-colors ${
                  stagedTab === "cadastradas"
                    ? "border-[var(--brand-primary)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Prontas para o ERP
                <span className="rounded-full bg-[var(--status-success-tint)] px-2 py-0.5 text-[12px] font-semibold text-[var(--status-success)] tabular-nums">
                  {staged.cadastradas.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStagedTab("rejeitadas");
                  setStagedPage(1);
                }}
                className={`flex cursor-pointer items-center gap-2 border-b-2 py-3.5 text-[14px] whitespace-nowrap transition-colors ${
                  stagedTab === "rejeitadas"
                    ? "border-[var(--brand-primary)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Rejeitadas
                <span className="rounded-full bg-[var(--status-danger-tint)] px-2 py-0.5 text-[12px] font-semibold text-[var(--status-danger)] tabular-nums">
                  {stagedRejeitadas.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStagedTab("resumo")}
                className={`flex cursor-pointer items-center gap-2 border-b-2 py-3.5 text-[14px] whitespace-nowrap transition-colors ${
                  stagedTab === "resumo"
                    ? "border-[var(--brand-primary)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Motivos e resumo
              </button>
            </div>

            {stagedTab === "revisao" && stagedRevisao.length > 0 && (
              <span className="hidden text-[13px] text-[var(--text-tertiary)] lg:inline">
                Corrija valores aqui antes de confirmar ou deixe para a fila de Triagem
              </span>
            )}
          </div>

          {stagedTab === "resumo" ? (
            <div className="flex flex-col gap-5 p-5">
              {staged.resumoIa && (
                <div className="flex flex-col gap-1.5 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-3.5">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 stroke-[2] text-[var(--brand-primary)]" />
                    <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                      Diagnóstico rápido da planilha
                    </span>
                    <span className="inline-flex items-center rounded-full border border-[var(--brand-primary)]/20 bg-[var(--brand-primary-tint)] px-1.5 py-px text-[11px] leading-[16px] font-semibold text-[var(--brand-primary)]">
                      IA
                    </span>
                  </div>
                  <p className="max-w-[78ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
                    {staged.resumoIa}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="flex flex-col gap-3 rounded-[10px] border border-[var(--border-default)] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      Motivos em revisão humana
                    </h3>
                    <span className="text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                      {stagedRevisao.length}
                    </span>
                  </div>
                  {topRevisoes.length === 0 ? (
                    <p className="text-[13px] text-[var(--text-tertiary)]">
                      Todos os itens de revisão já foram resolvidos nesta prévia.
                    </p>
                  ) : (
                    <div className="flex flex-col divide-y divide-[var(--border-default)]">
                      {topRevisoes.map((r) => (
                        <div
                          key={r.motivo}
                          className="flex items-center justify-between py-2 text-[14px]"
                        >
                          <span className="text-[var(--text-primary)]">
                            {r.motivo}
                          </span>
                          <span className="font-semibold text-[var(--status-warning)] tabular-nums">
                            {r.quantidade}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3 rounded-[10px] border border-[var(--border-default)] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      Motivos de bloqueio automático
                    </h3>
                    <span className="text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                      {stagedRejeitadas.length}
                    </span>
                  </div>
                  {topRejeicoes.length === 0 ? (
                    <p className="text-[13px] text-[var(--text-tertiary)]">
                      Nenhuma linha bloqueada nesta planilha.
                    </p>
                  ) : (
                    <div className="flex flex-col divide-y divide-[var(--border-default)]">
                      {topRejeicoes.map((r) => (
                        <div
                          key={r.motivo}
                          className="flex items-center justify-between py-2 text-[14px]"
                        >
                          <span className="text-[var(--text-primary)]">
                            {r.motivo}
                          </span>
                          <span className="font-semibold text-[var(--status-danger)] tabular-nums">
                            {r.quantidade}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Search bar */}
              <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex h-9 w-full max-w-[340px] items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3">
                  <Search className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
                  <input
                    type="text"
                    value={stagedSearch}
                    onChange={(e) => {
                      setStagedSearch(e.target.value);
                      setStagedPage(1);
                    }}
                    placeholder="Buscar produto, filial, motivo ou ID..."
                    className="w-full bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none"
                  />
                </div>
              </div>

              {/* Staged Table */}
              <div className="overflow-x-auto">
                {stagedTab === "revisao" && (
                  <div className="min-w-[860px]">
                    <div className="flex items-center gap-4 border-y border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                      <div className="w-[210px] shrink-0">Produto / Linha</div>
                      <div className="w-[82px] shrink-0">Filial</div>
                      <div className="w-[116px] shrink-0">Preço / Custo</div>
                      <div className="w-[104px] shrink-0">Vigência</div>
                      <div className="flex-1">Motivo e orientação</div>
                      <div className="w-[228px] shrink-0 text-right">
                        Editar ou decidir
                      </div>
                    </div>

                    {filteredRev
                      .slice(startIdx, startIdx + PREVIEW_PAGE_SIZE)
                      .map((item) => {
                        const abaixoCusto =
                          item.preco_promocional !== null &&
                          item.custo !== null &&
                          item.preco_promocional < item.custo;
                        return (
                          <div
                            key={item._tempId}
                            className="flex min-h-[96px] items-start gap-4 border-b border-[var(--border-default)] px-5 py-3.5 transition-colors duration-100 last:border-b-0 hover:bg-[var(--bg-hover)]"
                          >
                            <div className="flex w-[210px] shrink-0 flex-col gap-0.5">
                              <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                                {item.descricao_produto || "Sem descrição"}
                              </span>
                              <span className="truncate text-[12px] text-[var(--text-tertiary)] tabular-nums">
                                {item.id_linha} · Cód.{" "}
                                {item.cod_produto || "vazio"} ·{" "}
                                {item.solicitante}
                              </span>
                            </div>

                            <div className="flex w-[82px] shrink-0 flex-col gap-0.5">
                              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                                {item.cod_filial || "-"}
                              </span>
                              <span className="truncate text-[12px] text-[var(--text-tertiary)]">
                                {item.nome_filial?.replace(/^Loja\s+/i, "") ||
                                  ""}
                              </span>
                            </div>

                            <div className="flex w-[116px] shrink-0 flex-col gap-0.5 tabular-nums">
                              <span
                                className={`text-[14px] font-semibold ${
                                  abaixoCusto
                                    ? "text-[var(--status-danger)]"
                                    : "text-[var(--text-primary)]"
                                }`}
                              >
                                {formatBrl(item.preco_promocional)}
                              </span>
                              <span className="text-[12px] text-[var(--text-tertiary)]">
                                Custo {formatBrl(item.custo)}
                              </span>
                            </div>

                            <div className="flex w-[104px] shrink-0 flex-col gap-0.5 tabular-nums">
                              <span className="text-[13px] font-medium text-[var(--text-primary)]">
                                {formatShortDateBr(item.data_inicio)} a{" "}
                                {formatShortDateBr(item.data_fim)}
                              </span>
                              <span className="text-[12px] text-[var(--text-tertiary)]">
                                {item.duracao_dias !== null
                                  ? `${item.duracao_dias} dias`
                                  : "-"}
                              </span>
                            </div>

                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                              {(() => {
                                const isAiItem =
                                  item.motivo_principal ===
                                    "Formato interpretado por IA" ||
                                  item.motivo_principal ===
                                    "Código vazio com sugestão" ||
                                  item.normalizacoes.some(
                                    (n) => n.origem === "ia"
                                  );
                                return (
                                  <span
                                    className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${
                                      isAiItem
                                        ? "bg-[var(--status-info-tint)] text-[var(--status-info)]"
                                        : "bg-[var(--status-warning-tint)] text-[var(--status-warning)]"
                                    }`}
                                  >
                                    {isAiItem ? (
                                      <Sparkles className="h-3 w-3 shrink-0 stroke-[2]" />
                                    ) : (
                                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-warning)]" />
                                    )}
                                    {item.motivo_principal}
                                  </span>
                                );
                              })()}
                              <p
                                title={item.explicacao_ia}
                                className="line-clamp-2 text-[13px] leading-[18px] text-[var(--text-secondary)]"
                              >
                                {item.explicacao_ia}
                              </p>
                            </div>

                            <div className="flex w-[228px] shrink-0 items-center justify-end gap-1.5 pt-0.5">
                              <button
                                type="button"
                                title="Corrigir preço, produto ou data"
                                onClick={() => openEditStagedModal(item)}
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-primary-tint)] hover:text-[var(--brand-primary)]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => rejectStagedItem(item)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-tint)]"
                              >
                                <X className="h-3.5 w-3.5 stroke-[2.25]" />
                                Rejeitar
                              </button>
                              <button
                                type="button"
                                onClick={() => approveStagedItem(item)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] bg-[var(--brand-primary)] px-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
                              >
                                <Check className="h-3.5 w-3.5 stroke-[2.25]" />
                                Aprovar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {stagedTab === "cadastradas" && (
                  <div className="min-w-[820px]">
                    <div className="flex items-center gap-4 border-y border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                      <div className="w-[240px] shrink-0">Produto / Linha</div>
                      <div className="w-[100px] shrink-0">Filial</div>
                      <div className="w-[130px] shrink-0">Preço promo</div>
                      <div className="w-[120px] shrink-0">Desconto / Margem</div>
                      <div className="w-[120px] shrink-0">Vigência</div>
                      <div className="flex-1 text-right">Origem</div>
                    </div>

                    {filteredCad
                      .slice(startIdx, startIdx + PREVIEW_PAGE_SIZE)
                      .map((c) => (
                        <div
                          key={c._tempId}
                          className="flex items-center gap-4 border-b border-[var(--border-default)] px-5 py-3 last:border-b-0 hover:bg-[var(--bg-hover)]"
                        >
                          <div className="flex w-[240px] shrink-0 flex-col gap-0.5">
                            <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                              {c.descricao_produto}
                            </span>
                            <span className="truncate text-[12px] text-[var(--text-tertiary)] tabular-nums">
                              {c.id_linha} · Cód. {c.cod_produto} ·{" "}
                              {c.solicitante}
                            </span>
                          </div>
                          <div className="w-[100px] shrink-0 text-[13px] font-semibold text-[var(--text-primary)]">
                            {c.cod_filial}
                          </div>
                          <div className="flex w-[130px] shrink-0 flex-col tabular-nums">
                            <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                              {formatBrl(c.preco_promocional)}
                            </span>
                            <span className="text-[12px] text-[var(--text-tertiary)]">
                              De {formatBrl(c.preco_atual)}
                            </span>
                          </div>
                          <div className="flex w-[120px] shrink-0 flex-col tabular-nums">
                            <span className="text-[13px] font-semibold text-[var(--status-success)]">
                              -{formatPct(c.desconto_pct)}
                            </span>
                            <span className="text-[12px] text-[var(--text-tertiary)]">
                              Margem {formatPct(c.margem_pct)}
                            </span>
                          </div>
                          <div className="flex w-[120px] shrink-0 flex-col tabular-nums">
                            <span className="text-[13px] font-medium text-[var(--text-primary)]">
                              {formatShortDateBr(c.data_inicio)} a{" "}
                              {formatShortDateBr(c.data_fim)}
                            </span>
                            <span className="text-[12px] text-[var(--text-tertiary)]">
                              {c.duracao_dias} dias
                            </span>
                          </div>
                          <div className="flex flex-1 justify-end">
                            {c._editedInPreview ? (
                              <span className="rounded-full bg-[var(--status-info-tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--status-info)]">
                                Aprovada na prévia
                              </span>
                            ) : c.foi_normalizada ? (
                              <span className="rounded-full bg-[var(--status-info-tint)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--status-info)]">
                                Normalizada
                              </span>
                            ) : (
                              <span className="rounded-full bg-[var(--status-success-tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--status-success)]">
                                Automática
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}

                {stagedTab === "rejeitadas" && (
                  <div className="min-w-[820px]">
                    <div className="flex items-center gap-4 border-y border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
                      <div className="w-[220px] shrink-0">Produto / Linha</div>
                      <div className="w-[90px] shrink-0">Filial</div>
                      <div className="w-[120px] shrink-0">Preço</div>
                      <div className="w-[104px] shrink-0">Vigência</div>
                      <div className="flex-1">Motivo do bloqueio</div>
                    </div>

                    {filteredRej
                      .slice(startIdx, startIdx + PREVIEW_PAGE_SIZE)
                      .map((item) => (
                        <div
                          key={item._tempId}
                          className="flex min-h-[92px] items-start gap-4 border-b border-[var(--border-default)] px-5 py-3.5 transition-colors duration-100 last:border-b-0 hover:bg-[var(--bg-hover)]"
                        >
                          <div className="flex w-[220px] shrink-0 flex-col gap-0.5">
                            <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                              {item.descricao_produto || "Sem descrição"}
                            </span>
                            <span className="truncate text-[12px] text-[var(--text-tertiary)] tabular-nums">
                              {item.id_linha} · Cód.{" "}
                              {item.cod_produto || "vazio"}
                            </span>
                          </div>
                          <div className="w-[90px] shrink-0 text-[13px] font-semibold text-[var(--text-primary)]">
                            {item.cod_filial || "-"}
                          </div>
                          <div className="w-[120px] shrink-0 text-[14px] font-semibold text-[var(--text-primary)] tabular-nums">
                            {formatBrl(item.preco_promocional)}
                          </div>
                          <div className="w-[104px] shrink-0 text-[13px] text-[var(--text-secondary)] tabular-nums">
                            {formatShortDateBr(item.data_inicio)} a{" "}
                            {formatShortDateBr(item.data_fim)}
                          </div>
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--status-danger-tint)] px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap text-[var(--status-danger)]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-danger)]" />
                              {item.motivo_principal}
                            </span>
                            <p
                              title={item.explicacao_ia}
                              className="line-clamp-2 text-[13px] leading-[18px] text-[var(--text-secondary)]"
                            >
                              {item.explicacao_ia}
                            </p>
                          </div>
                        </div>
                      ))}
                  </div>
                )}

                {activeCount === 0 && (
                  <div className="px-5 py-10 text-center text-[14px] text-[var(--text-tertiary)]">
                    Nenhum item nesta lista.
                  </div>
                )}
              </div>

              {/* Pagination */}
              {activeCount > PREVIEW_PAGE_SIZE && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] px-5 py-3.5">
                  <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                    Mostrando {startIdx + 1} a{" "}
                    {Math.min(startIdx + PREVIEW_PAGE_SIZE, activeCount)} de{" "}
                    {activeCount} itens
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setStagedPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-tertiary)]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Anterior
                    </button>
                    <span className="px-2 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setStagedPage((p) => Math.min(totalPages, p + 1))
                      }
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] bg-[var(--brand-primary)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--brand-primary-hover)] disabled:cursor-not-allowed disabled:border disabled:border-[var(--border-default)] disabled:bg-[var(--bg-subtle)] disabled:font-medium disabled:text-[var(--text-tertiary)]"
                    >
                      Próxima
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Edit Modal inside Staging Preview (transitions.dev 06-modal) */}
        {editingStaged && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className={`t-modal-backdrop fixed inset-0 bg-[#0F172A]/45 ${
                modalOpen ? "is-open" : modalClosing ? "is-closing" : ""
              }`}
              onClick={closeEditStagedModal}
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
                    Corrigir promoção ({editingStaged.id_linha})
                  </h2>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Filial {editingStaged.cod_filial} · Solicitado por{" "}
                    {editingStaged.solicitante}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Fechar"
                  onClick={closeEditStagedModal}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-4 px-6 py-5">
                <div className="rounded-[8px] border border-[var(--status-warning)]/25 bg-[var(--status-warning-tint)] px-3.5 py-2.5 text-[13px] leading-[19px] text-[var(--status-warning)]">
                  <strong>{editingStaged.motivo_principal}:</strong>{" "}
                  {editingStaged.explicacao_ia}
                </div>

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
                        Atual:{" "}
                        <strong>{formatBrl(selectedEditProd.preco_atual)}</strong>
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
                  onClick={() => {
                    rejectStagedItem(editingStaged);
                    closeEditStagedModal();
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-tint)]"
                >
                  Rejeitar promoção
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeEditStagedModal}
                    className="inline-flex h-9 cursor-pointer items-center rounded-[8px] px-3.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEditStaged}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--brand-primary-hover)]"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.25]" />
                    Salvar e aprovar
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: SAVED IMPORT SUMMARY SCREEN (After commit or from history)
  // =========================================================================
  if (savedSummary) {
    const pctCad =
      savedSummary.recebidas > 0
        ? Math.round((savedSummary.cadastradas / savedSummary.recebidas) * 1000) /
          10
        : 0;
    const pctRev =
      savedSummary.recebidas > 0
        ? Math.round((savedSummary.revisao / savedSummary.recebidas) * 1000) / 10
        : 0;
    const pctRej =
      savedSummary.recebidas > 0
        ? Math.round((savedSummary.rejeitadas / savedSummary.recebidas) * 1000) /
          10
        : 0;

    return (
      <div key="saved-summary" className="t-view-enter flex flex-col gap-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setSavedSummary(null)}
              className="mb-1 inline-flex w-fit cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar para importar outra planilha
            </button>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-[var(--status-success)]" />
              <h1 className="text-[28px] leading-[36px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Resumo da importação
              </h1>
            </div>
            <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
              {savedSummary.nomeArquivo} · Referência{" "}
              {formatDateBr(savedSummary.dataReferencia)} ·{" "}
              {savedSummary.recebidas} promoções analisadas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onExportExcel(savedSummary.loteId)}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-button)] hover:bg-[var(--bg-hover)]"
            >
              <Download className="h-4 w-4 stroke-[1.75]" />
              Exportar Excel
            </button>
            <button
              type="button"
              onClick={() =>
                onSelectLoteAndOpen(
                  savedSummary.loteId,
                  "triagem",
                  savedSummary.revisao > 0 ? "revisao" : "cadastradas"
                )
              }
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-[var(--text-on-brand)] shadow-[var(--shadow-button)] hover:bg-[var(--brand-primary-hover)]"
            >
              {savedSummary.revisao > 0
                ? `Resolver revisão (${savedSummary.revisao})`
                : "Abrir na Triagem"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 4-column summary strip */}
        <div className="overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex h-2 w-full overflow-hidden bg-[var(--chart-grid)]">
            <div
              className="bg-[var(--brand-primary)]"
              style={{ width: `${pctCad}%` }}
            />
            <div
              className="bg-[var(--status-warning)]"
              style={{ width: `${pctRev}%` }}
            />
            <div
              className="bg-[var(--status-danger)]"
              style={{ width: `${pctRej}%` }}
            />
          </div>

          <div className="grid grid-cols-1 divide-y divide-[var(--border-default)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Total analisadas
              </span>
              <span className="text-[28px] leading-[36px] font-semibold text-[var(--text-primary)] tabular-nums">
                {savedSummary.recebidas}
              </span>
              <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                {savedSummary.normalizadas}{" "}
                {savedSummary.normalizadas === 1
                  ? "recuperada por formatação"
                  : "recuperadas por formatação"}
              </span>
            </div>

            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Cadastradas no ERP
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-success)] tabular-nums">
                  {savedSummary.cadastradas}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-success)] tabular-nums">
                  {formatPct(pctCad)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectLoteAndOpen(
                    savedSummary.loteId,
                    "triagem",
                    "cadastradas"
                  )
                }
                className="w-fit cursor-pointer text-[13px] font-semibold text-[var(--brand-primary)] hover:underline"
              >
                Ver cadastradas
              </button>
            </div>

            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Revisão humana
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {savedSummary.revisao}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {formatPct(pctRev)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectLoteAndOpen(savedSummary.loteId, "triagem", "revisao")
                }
                className="w-fit cursor-pointer text-[13px] font-semibold text-[var(--brand-primary)] hover:underline"
              >
                Corrigir ou aprovar
              </button>
            </div>

            <div className="flex flex-col gap-1 p-5">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Rejeitadas
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-danger)] tabular-nums">
                  {savedSummary.rejeitadas}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                  {formatPct(pctRej)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectLoteAndOpen(
                    savedSummary.loteId,
                    "triagem",
                    "rejeitadas"
                  )
                }
                className="w-fit cursor-pointer text-[13px] font-semibold text-[var(--brand-primary)] hover:underline"
              >
                Ver bloqueios
              </button>
            </div>
          </div>
        </div>

        {/* Executive Summary */}
        {savedSummary.resumoIa && (
          <div className="flex flex-col gap-1.5 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-4">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 stroke-[2] text-[var(--brand-primary)]" />
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                Diagnóstico rápido da planilha
              </span>
              <span className="inline-flex items-center rounded-full border border-[var(--brand-primary)]/20 bg-[var(--brand-primary-tint)] px-1.5 py-px text-[11px] leading-[16px] font-semibold text-[var(--brand-primary)]">
                IA
              </span>
            </div>
            <p className="max-w-[78ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
              {savedSummary.resumoIa}
            </p>
          </div>
        )}

        {/* Side-by-side breakdown */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                Motivos em revisão humana
              </h2>
              <span className="text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                {savedSummary.revisao}
              </span>
            </div>
            {savedSummary.topRevisoes.length === 0 ? (
              <p className="text-[13px] text-[var(--text-tertiary)]">
                Nenhum item pendente de revisão nesta planilha.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-[var(--border-default)]">
                {savedSummary.topRevisoes.map((r) => (
                  <div
                    key={r.motivo}
                    className="flex items-center justify-between py-2.5 text-[14px]"
                  >
                    <span className="text-[var(--text-primary)]">
                      {r.motivo}
                    </span>
                    <span className="font-semibold text-[var(--status-warning)] tabular-nums">
                      {r.quantidade}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                Motivos de bloqueio automático
              </h2>
              <span className="text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                {savedSummary.rejeitadas}
              </span>
            </div>
            {savedSummary.topRejeicoes.length === 0 ? (
              <p className="text-[13px] text-[var(--text-tertiary)]">
                Nenhuma linha bloqueada nesta planilha.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-[var(--border-default)]">
                {savedSummary.topRejeicoes.map((r) => (
                  <div
                    key={r.motivo}
                    className="flex items-center justify-between py-2.5 text-[14px]"
                  >
                    <span className="text-[var(--text-primary)]">
                      {r.motivo}
                    </span>
                    <span className="font-semibold text-[var(--status-danger)] tabular-nums">
                      {r.quantidade}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer actions: Dashboard + Delete */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              onSelectLoteAndOpen(savedSummary.loteId, "dashboard")
            }
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Abrir no Dashboard
            <ArrowRight className="h-4 w-4" />
          </button>

          {confirmDeleteId === savedSummary.loteId ? (
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-[var(--status-danger)]">
                Remover esta importação do banco?
              </span>
              <button
                type="button"
                disabled={deletingId === savedSummary.loteId}
                onClick={() => handleDeleteBatch(savedSummary.loteId)}
                className="inline-flex h-9 cursor-pointer items-center rounded-[8px] bg-[var(--status-danger)] px-3.5 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {deletingId === savedSummary.loteId
                  ? "Excluindo..."
                  : "Sim, excluir"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="inline-flex h-9 cursor-pointer items-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(savedSummary.loteId)}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-tint)]"
            >
              <Trash2 className="h-4 w-4" />
              Excluir importação
            </button>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: DEFAULT UPLOAD SCREEN
  // =========================================================================
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[36px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          Importar planilha
        </h1>
        <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
          Envie a planilha semanal em Excel (.xlsx) ou CSV (.csv) para gerar uma prévia editável antes de gravar no sistema.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-[12px] border border-[var(--status-danger)] bg-[var(--status-danger-tint)] px-4 py-3 text-[14px] font-medium text-[var(--status-danger)]">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-col gap-6 xl:flex-row">
        {/* Left: Upload + Instant File Preview */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex flex-col gap-4 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFilePicked(f);
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFilePicked(f);
              }}
              className={`flex flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed px-6 py-10 text-center transition-colors duration-150 ${
                dragActive
                  ? "border-[var(--brand-primary)] bg-[var(--brand-primary-tint)]"
                  : "border-[#CBD5D0] bg-[var(--bg-subtle)]"
              }`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--brand-primary)]">
                <Upload className="h-5 w-5 stroke-[1.75]" />
              </div>

              <div className="flex flex-col gap-1">
                <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Arraste sua planilha Excel (.xlsx) ou CSV (.csv) aqui
                </p>
                <p className="text-[13px] text-[var(--text-tertiary)]">
                  Você verá a prévia completa e poderá corrigir alertas antes de confirmar a importação
                </p>
              </div>

              <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-button)] hover:bg-[var(--bg-hover)]"
                >
                  <FileSpreadsheet className="h-4 w-4 text-[var(--brand-primary)]" />
                  Selecionar arquivo
                </button>

                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleAnalyzeSample}
                  className="cursor-pointer px-2 text-[13px] font-medium text-[var(--brand-primary)] hover:text-[var(--brand-primary-hover)] disabled:cursor-wait"
                >
                  {analyzing ? (
                    <span
                      className="t-shimmer t-shimmer-brand"
                      data-text="Analisando com IA..."
                    >
                      Analisando com IA...
                    </span>
                  ) : (
                    "Ou testar com a planilha da semana (150 linhas)"
                  )}
                </button>
              </div>
            </div>

            {/* Subtle reference date control */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-tertiary)]">
              <span>Formatos aceitos: Excel (.xlsx, .xls) e CSV (UTF-8)</span>
              {editingDateRef ? (
                <div className="flex items-center gap-2">
                  <DatePicker
                    prefix="Data base"
                    value={dataReferencia}
                    onChange={(val) => {
                      if (val) setDataReferencia(val);
                      setEditingDateRef(false);
                    }}
                    clearable={false}
                    align="right"
                    placement="top"
                    defaultMonthIso="2026-11-30"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingDateRef(true)}
                  className="cursor-pointer text-[13px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] tabular-nums"
                >
                  Data base: {formatDateBr(dataReferencia)} · alterar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: History + Rules Summary */}
        <aside className="flex w-full shrink-0 flex-col gap-6 xl:w-[344px]">
          <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-[16px] leading-[24px] font-semibold text-[var(--text-primary)]">
              Planilhas enviadas
            </h2>

            {lotes.length === 0 ? (
              <p className="text-[13px] leading-[19px] text-[var(--text-tertiary)]">
                O histórico de cada envio aparecerá aqui. Clique em qualquer item para abrir o resumo detalhado.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-[var(--border-default)]">
                {lotes.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-start justify-between gap-2 py-3 first:pt-1 last:pb-1"
                  >
                    <button
                      type="button"
                      onClick={() => openSavedBatchSummary(l)}
                      className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 text-left hover:opacity-80"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                          {l.nome_arquivo}
                        </span>
                        <span className="shrink-0 text-[13px] text-[var(--text-tertiary)] tabular-nums">
                          {formatDateBr(l.data_referencia)}
                        </span>
                      </div>
                      <span className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                        {l.total_cadastradas} cadastradas · {l.total_revisao}{" "}
                        revisão · {l.total_rejeitadas} rejeitadas
                      </span>
                      <span className="text-[13px] font-medium text-[var(--brand-primary)]">
                        Ver resumo da importação
                      </span>
                    </button>

                    {confirmDeleteId === l.id ? (
                      <div className="mt-0.5 flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingId === l.id}
                          onClick={() => handleDeleteBatch(l.id)}
                          className="h-7 cursor-pointer rounded-[6px] bg-[var(--status-danger)] px-2 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {deletingId === l.id ? "..." : "Excluir"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        title="Remover este envio"
                        onClick={() => setConfirmDeleteId(l.id)}
                        className="mt-0.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-tertiary)] hover:bg-[var(--status-danger-tint)] hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3.5 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-5">
            <h2 className="text-[15px] leading-[22px] font-semibold text-[var(--text-primary)]">
              Como funciona a validação
            </h2>
            <div className="flex flex-col gap-3 text-[13px] leading-[19px] text-[var(--text-secondary)]">
              <div>
                <span className="font-semibold text-[var(--status-success)]">
                  Cadastro automático:
                </span>{" "}
                produto e filial ativos, margem positiva, prazo de até 30 dias e formatos normalizados automaticamente.
              </div>
              <div>
                <span className="font-semibold text-[var(--status-warning)]">
                  Revisão humana:
                </span>{" "}
                qualquer preço abaixo do custo, sobreposição na mesma loja, código divergente da descrição, prazo acima de 30 dias ou sugestão da IA.
              </div>
              <div>
                <span className="font-semibold text-[var(--status-danger)]">
                  Bloqueio automático:
                </span>{" "}
                campos obrigatórios vazios, produto ou filial inexistentes, loja encerrada, preço maior que o atual, datas invertidas, oferta vencida ou duplicata exata.
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Modal: Pré-análise da planilha antes de rodar a IA (transitions.dev 06-modal) */}
      {selectedFile && previewRows.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className={`t-modal-backdrop fixed inset-0 bg-[#0F172A]/45 ${
              preModalOpen ? "is-open" : preModalClosing ? "is-closing" : ""
            }`}
            onClick={closePreAnalysisModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            className={`t-modal relative z-10 flex w-full max-w-[840px] flex-col rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)] ${
              preModalOpen ? "is-open" : preModalClosing ? "is-closing" : ""
            }`}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-default)] px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-tint)] text-[var(--brand-primary)]">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-[18px] leading-[24px] font-semibold text-[var(--text-primary)]">
                    Pré-análise da planilha
                  </h2>
                  <p className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                    {selectedFile.name} · {totalPreviewCount}{" "}
                    {totalPreviewCount === 1
                      ? "linha detectada"
                      : "linhas detectadas"}{" "}
                    · Referência {formatDateBr(dataReferencia)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Fechar"
                disabled={analyzing}
                onClick={closePreAnalysisModal}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex flex-col gap-4 px-6 py-5">
              {preAiHintCount > 0 && (
                <div className="flex items-center gap-2 rounded-[8px] border border-[var(--brand-primary)]/20 bg-[var(--brand-primary-tint)] px-3.5 py-2.5 text-[13px] text-[var(--brand-primary)]">
                  <Sparkles className="h-4 w-4 shrink-0 stroke-[2]" />
                  <span>
                    Detectamos{" "}
                    <strong>
                      {preAiHintCount}{" "}
                      {preAiHintCount === 1 ? "linha" : "linhas"}
                    </strong>{" "}
                    com formato fora do padrão ou código ausente que serão interpretadas pela IA durante a análise.
                  </span>
                </div>
              )}

              <div className="max-h-[340px] overflow-auto rounded-[8px] border border-[var(--border-default)]">
                <div className="min-w-[680px]">
                  <div className="sticky top-0 flex items-center gap-3 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-2.5 text-[12px] font-medium text-[var(--text-secondary)]">
                    <div className="w-[68px] shrink-0">Código</div>
                    <div className="flex-1">Descrição</div>
                    <div className="w-[120px] shrink-0">Filial</div>
                    <div className="w-[144px] shrink-0 text-right">Preço</div>
                    <div className="w-[196px] shrink-0 text-right">
                      Vigência
                    </div>
                  </div>
                  {previewRows.map((row, idx) => (
                    <div
                      key={`${row.id_linha}-${idx}`}
                      className="flex items-center gap-3 border-b border-[var(--border-default)] px-4 py-2.5 text-[13px] text-[var(--text-primary)] last:border-b-0 tabular-nums"
                    >
                      <div className="w-[68px] shrink-0 truncate font-medium">
                        {row.cod_produto.trim() || "-"}
                      </div>
                      <div className="flex-1 truncate">
                        {row.descricao_produto || "-"}
                      </div>
                      <div className="w-[120px] shrink-0 truncate">
                        {row.filial.trim() || "-"}
                      </div>
                      <div className="w-[144px] shrink-0 truncate text-right">
                        {row.preco_promocional || "-"}
                      </div>
                      <div className="w-[196px] shrink-0 truncate text-right text-[var(--text-secondary)]">
                        {row.data_inicio || "?"} a {row.data_fim || "?"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {totalPreviewCount > previewRows.length && (
                <p className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
                  Mostrando as primeiras {previewRows.length} de{" "}
                  {totalPreviewCount} linhas. Nada foi gravado no banco ainda.
                </p>
              )}

              {analyzing && (
                <div className="flex items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[13px]">
                  <Sparkles className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                  <span
                    className="t-shimmer t-shimmer-brand font-medium"
                    data-text="Validando regras e interpretando campos fora do padrão com IA..."
                  >
                    Validando regras e interpretando campos fora do padrão com IA...
                  </span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-[12px] border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-6 py-3.5">
              <button
                type="button"
                disabled={analyzing}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                Trocar arquivo
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={closePreAnalysisModal}
                  className="h-9 cursor-pointer rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleAnalyzeFile}
                  className="t-learn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[13px] font-semibold text-white shadow-[var(--shadow-button)] hover:bg-[var(--brand-primary-hover)] disabled:cursor-wait disabled:opacity-95"
                >
                  <Sparkles className="h-3.5 w-3.5 stroke-[2]" />
                  {analyzing ? (
                    <span
                      className="t-shimmer"
                      data-text="Analisando com IA..."
                    >
                      Analisando com IA...
                    </span>
                  ) : (
                    <>
                      Analisar com IA
                      <ArrowRight className="t-learn-arrow h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
