"use client";

import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
} from "lucide-react";
import { parseSpreadsheetBuffer } from "@/lib/parser";
import type {
  LoteImportacao,
  PromocaoCadastrada,
  PromocaoExcecao,
  RawPromoRow,
} from "@/types/promo";
import { formatDateBr, formatPct } from "@/lib/format";

interface ImportSummaryData {
  loteId: string;
  nomeArquivo: string;
  dataReferencia: string;
  recebidas: number;
  cadastradas: number;
  revisao: number;
  rejeitadas: number;
  normalizadas: number;
  resumoIa: string | null;
  topRejeicoes: { motivo: string; quantidade: number }[];
  topRevisoes: { motivo: string; quantidade: number }[];
}

interface ImportViewProps {
  lotes: LoteImportacao[];
  cadastradas: PromocaoCadastrada[];
  revisao: PromocaoExcecao[];
  rejeitadas: PromocaoExcecao[];
  onImportSuccess: (loteId: string) => Promise<void>;
  onDeleteLote: (loteId: string) => Promise<void>;
  onSelectLoteAndOpen: (
    loteId: string,
    view: "dashboard" | "triagem",
    tab?: "cadastradas" | "revisao" | "rejeitadas"
  ) => void;
  onExportExcel: (loteId?: string) => void;
}

export function ImportView({
  lotes,
  cadastradas,
  revisao,
  rejeitadas,
  onImportSuccess,
  onDeleteLote,
  onSelectLoteAndOpen,
  onExportExcel,
}: ImportViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<RawPromoRow[]>([]);
  const [totalDetected, setTotalDetected] = useState(0);
  const [dataReferencia, setDataReferencia] = useState("2026-11-30");
  const [editingDateRef, setEditingDateRef] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummaryData | null>(null);

  const openSavedBatchSummary = (lote: LoteImportacao) => {
    const cadLote = cadastradas.filter((c) => c.lote_id === lote.id);
    const revLote = revisao.filter((r) => r.lote_id === lote.id);
    const rejLote = rejeitadas.filter((r) => r.lote_id === lote.id);

    const groupCount = (arr: PromocaoExcecao[]) => {
      const m = new Map<string, number>();
      for (const x of arr) {
        m.set(x.motivo_principal, (m.get(x.motivo_principal) || 0) + 1);
      }
      return [...m.entries()]
        .map(([motivo, quantidade]) => ({ motivo, quantidade }))
        .sort((a, b) => b.quantidade - a.quantidade);
    };

    setSummary({
      loteId: lote.id,
      nomeArquivo: lote.nome_arquivo,
      dataReferencia: lote.data_referencia,
      recebidas: cadLote.length + revLote.length + rejLote.length,
      cadastradas: cadLote.length,
      revisao: revLote.length,
      rejeitadas: rejLote.length,
      normalizadas: cadLote.filter((c) => c.foi_normalizada).length,
      resumoIa: lote.resumo_ia,
      topRejeicoes: groupCount(rejLote),
      topRevisoes: groupCount(revLote),
    });
  };

  const handleFilePicked = async (file: File) => {
    setErrorMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseSpreadsheetBuffer(buf, file.name);
      if (parsed.length === 0) {
        setErrorMsg(
          "Não encontramos linhas válidas neste arquivo. Verifique se há cabeçalho e dados."
        );
        setSelectedFile(null);
        setPreviewRows([]);
        setTotalDetected(0);
        return;
      }
      setSelectedFile(file);
      setTotalDetected(parsed.length);
      setPreviewRows(parsed.slice(0, 5));
    } catch {
      setErrorMsg(
        "Não foi possível ler este arquivo. Envie um Excel (.xlsx) ou CSV (.csv) válido."
      );
      setSelectedFile(null);
      setPreviewRows([]);
      setTotalDetected(0);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("dataReferencia", dataReferencia);

      const res = await fetch("/api/importar", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao processar a planilha.");
      }
      setSummary({
        loteId: data.lote.id,
        nomeArquivo: data.lote.nome_arquivo,
        dataReferencia: data.lote.data_referencia,
        recebidas: data.totais.recebidas,
        cadastradas: data.totais.cadastradas,
        revisao: data.totais.revisao,
        rejeitadas: data.totais.rejeitadas,
        normalizadas: data.totais.normalizadas ?? 0,
        resumoIa: data.resumoIa ?? data.lote.resumo_ia,
        topRejeicoes: data.topRejeicoes ?? [],
        topRevisoes: data.topRevisoes ?? [],
      });
      setSelectedFile(null);
      setPreviewRows([]);
      setTotalDetected(0);
      await onImportSuccess(data.lote.id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao importar planilha."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportSample = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useSample: true, dataReferencia }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao importar planilha de exemplo.");
      }
      setSummary({
        loteId: data.lote.id,
        nomeArquivo: data.lote.nome_arquivo,
        dataReferencia: data.lote.data_referencia,
        recebidas: data.totais.recebidas,
        cadastradas: data.totais.cadastradas,
        revisao: data.totais.revisao,
        rejeitadas: data.totais.rejeitadas,
        normalizadas: data.totais.normalizadas ?? 0,
        resumoIa: data.resumoIa ?? data.lote.resumo_ia,
        topRejeicoes: data.topRejeicoes ?? [],
        topRevisoes: data.topRevisoes ?? [],
      });
      await onImportSuccess(data.lote.id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao importar planilha."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Dedicated Import Summary Screen (shown right after upload or when inspecting a sent file)
  if (summary) {
    const pctCad =
      summary.recebidas > 0 ? (summary.cadastradas / summary.recebidas) * 100 : 0;
    const pctRev =
      summary.recebidas > 0 ? (summary.revisao / summary.recebidas) * 100 : 0;
    const pctRej =
      summary.recebidas > 0 ? (summary.rejeitadas / summary.recebidas) * 100 : 0;

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setSummary(null)}
              className="mb-1 inline-flex w-fit cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar para importar outra planilha
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <CheckCircle2 className="h-6 w-6 text-[var(--brand-primary)]" />
              <h1 className="text-[28px] leading-[36px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Resumo da importação
              </h1>
            </div>
            <p className="text-[14px] leading-[20px] text-[var(--text-secondary)] tabular-nums">
              {summary.nomeArquivo} · Referência {formatDateBr(summary.dataReferencia)} · {summary.recebidas} promoções analisadas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onExportExcel(summary.loteId)}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-button)] hover:bg-[var(--bg-hover)]"
            >
              <Download className="h-4 w-4" />
              Exportar Excel
            </button>
            <button
              type="button"
              onClick={() =>
                onSelectLoteAndOpen(summary.loteId, "triagem", "revisao")
              }
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-white shadow-[var(--shadow-button)] hover:bg-[var(--brand-primary-hover)]"
            >
              Resolver revisão ({summary.revisao})
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 4-column summary strip + proportion bar */}
        <div className="overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex h-2 w-full">
            <div
              className="bg-[var(--status-success)]"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col gap-1 border-b border-[var(--border-default)] p-5 sm:border-r xl:border-b-0">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Total analisadas
              </span>
              <span className="text-[28px] leading-[36px] font-semibold text-[var(--text-primary)] tabular-nums">
                {summary.recebidas}
              </span>
              <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                {summary.normalizadas} recuperadas por formatação
              </span>
            </div>

            <div className="flex flex-col gap-1 border-b border-[var(--border-default)] p-5 xl:border-r xl:border-b-0">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Cadastradas no ERP
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-success)] tabular-nums">
                  {summary.cadastradas}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-success)] tabular-nums">
                  {formatPct(pctCad)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectLoteAndOpen(summary.loteId, "triagem", "cadastradas")
                }
                className="w-fit cursor-pointer text-[13px] font-semibold text-[var(--brand-primary)] hover:underline"
              >
                Ver cadastradas
              </button>
            </div>

            <div className="flex flex-col gap-1 border-b border-[var(--border-default)] p-5 sm:border-r sm:border-b-0">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Revisão humana
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[28px] leading-[36px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {summary.revisao}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                  {formatPct(pctRev)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectLoteAndOpen(summary.loteId, "triagem", "revisao")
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
                  {summary.rejeitadas}
                </span>
                <span className="text-[13px] font-semibold text-[var(--status-danger)] tabular-nums">
                  {formatPct(pctRej)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectLoteAndOpen(summary.loteId, "triagem", "rejeitadas")
                }
                className="w-fit cursor-pointer text-[13px] font-semibold text-[var(--brand-primary)] hover:underline"
              >
                Ver bloqueios
              </button>
            </div>
          </div>
        </div>

        {/* Executive Summary */}
        {summary.resumoIa && (
          <div className="flex flex-col gap-1 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-4">
            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
              Diagnóstico rápido da planilha
            </span>
            <p className="max-w-[78ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
              {summary.resumoIa}
            </p>
          </div>
        )}

        {/* Side-by-side breakdown of Review & Rejection causes */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                Motivos em revisão humana
              </h2>
              <span className="text-[13px] font-semibold text-[var(--status-warning)] tabular-nums">
                {summary.revisao}
              </span>
            </div>
            {summary.topRevisoes.length === 0 ? (
              <p className="text-[13px] text-[var(--text-tertiary)]">
                Nenhum item pendente de revisão nesta planilha.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-[var(--border-default)]">
                {summary.topRevisoes.map((r) => (
                  <div
                    key={r.motivo}
                    className="flex items-center justify-between py-2.5 text-[14px]"
                  >
                    <span className="text-[var(--text-primary)]">{r.motivo}</span>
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
                {summary.rejeitadas}
              </span>
            </div>
            {summary.topRejeicoes.length === 0 ? (
              <p className="text-[13px] text-[var(--text-tertiary)]">
                Nenhuma linha bloqueada nesta planilha.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-[var(--border-default)]">
                {summary.topRejeicoes.map((r) => (
                  <div
                    key={r.motivo}
                    className="flex items-center justify-between py-2.5 text-[14px]"
                  >
                    <span className="text-[var(--text-primary)]">{r.motivo}</span>
                    <span className="font-semibold text-[var(--status-danger)] tabular-nums">
                      {r.quantidade}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onSelectLoteAndOpen(summary.loteId, "dashboard")}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Abrir no Dashboard
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[36px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          Importar planilha
        </h1>
        <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
          Envie a planilha semanal do comercial em Excel (.xlsx) ou CSV (.csv) para validação automática.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-[12px] border border-[var(--status-danger)] bg-[var(--status-danger-tint)] px-4 py-3 text-[14px] font-medium text-[var(--status-danger)]">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* Left: Clean Upload Dropzone + Instant Preview */}
        <div className="flex flex-1 flex-col gap-6">
          <div className="flex flex-col gap-4 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
            {/* Drag and drop zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFilePicked(f);
              }}
              className={`flex flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed px-6 py-12 text-center transition-[border-color,background-color] duration-150 ${
                isDragging
                  ? "border-[var(--brand-primary)] bg-[var(--brand-tint)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-subtle)]"
              }`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
                <Upload className="h-5 w-5 stroke-[1.75] text-[var(--brand-primary)]" />
              </div>

              <div className="flex flex-col gap-1">
                <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Arraste sua planilha Excel (.xlsx) ou CSV (.csv) aqui
                </p>
                <p className="text-[13px] text-[var(--text-tertiary)]">
                  Colunas aceitas: cod_produto, descricao_produto, filial, preco_promocional, data_inicio, data_fim e solicitante
                </p>
              </div>

              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFilePicked(f);
                  e.target.value = "";
                }}
                className="hidden"
              />

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-white shadow-[var(--shadow-button)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Selecionar arquivo
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleImportSample}
                  className="cursor-pointer px-2 text-[13px] font-medium text-[var(--brand-primary)] hover:text-[var(--brand-primary-hover)] disabled:opacity-50"
                >
                  {submitting
                    ? "Validando..."
                    : "Ou testar com a planilha da semana (150 linhas)"}
                </button>
              </div>
            </div>

            {/* Subtle reference date control (tucked quietly, editable only if needed) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-tertiary)]">
              <span>Formatos aceitos: Excel (.xlsx, .xls) e CSV (UTF-8)</span>
              {editingDateRef ? (
                <label className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Referência:</span>
                  <input
                    type="date"
                    value={dataReferencia}
                    onChange={(e) => setDataReferencia(e.target.value)}
                    onBlur={() => setEditingDateRef(false)}
                    className="rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 text-[13px] font-medium text-[var(--text-primary)] outline-none tabular-nums"
                  />
                </label>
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

            {/* Instant Preview when file selected */}
            {selectedFile && previewRows.length > 0 && (
              <div className="flex flex-col gap-4 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet className="h-5 w-5 text-[var(--brand-primary)]" />
                    <div className="flex flex-col">
                      <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                        {selectedFile.name}
                      </span>
                      <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                        {totalDetected} linhas detectadas · exibindo as 5 primeiras para conferência
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleUpload}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-[14px] font-semibold text-white shadow-[var(--shadow-button)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)] disabled:opacity-50"
                  >
                    {submitting
                      ? "Validando planilha..."
                      : "Validar e importar planilha"}
                  </button>
                </div>

                <div className="overflow-x-auto rounded-[8px] border border-[var(--border-default)]">
                  <div className="min-w-[640px] text-[13px]">
                    <div className="flex gap-3 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2 font-medium text-[var(--text-secondary)]">
                      <div className="w-[68px] shrink-0">Linha</div>
                      <div className="w-[74px] shrink-0">Código</div>
                      <div className="flex-1">Descrição</div>
                      <div className="w-[60px] shrink-0">Filial</div>
                      <div className="w-[88px] shrink-0 text-right">Preço</div>
                      <div className="w-[172px] shrink-0 text-right">Período</div>
                    </div>
                    {previewRows.map((row) => (
                      <div
                        key={row.id_linha}
                        className="flex gap-3 border-b border-[var(--border-default)] px-3.5 py-2 text-[var(--text-primary)] last:border-b-0 tabular-nums"
                      >
                        <div className="w-[68px] shrink-0 text-[var(--text-tertiary)]">
                          {row.id_linha}
                        </div>
                        <div className="w-[74px] shrink-0">
                          {row.cod_produto.trim() || "-"}
                        </div>
                        <div className="flex-1 truncate">
                          {row.descricao_produto || "-"}
                        </div>
                        <div className="w-[60px] shrink-0">
                          {row.filial.trim() || "-"}
                        </div>
                        <div className="w-[88px] shrink-0 text-right">
                          {row.preco_promocional || "-"}
                        </div>
                        <div className="w-[172px] shrink-0 text-right text-[var(--text-secondary)]">
                          {row.data_inicio || "?"} a {row.data_fim || "?"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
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
                        {l.total_cadastradas} cadastradas · {l.total_revisao} revisão · {l.total_rejeitadas} rejeitadas
                      </span>
                      <span className="text-[13px] font-medium text-[var(--brand-primary)]">
                        Ver resumo da importação
                      </span>
                    </button>
                    <button
                      type="button"
                      title="Remover este envio"
                      disabled={deletingId === l.id}
                      onClick={async () => {
                        setDeletingId(l.id);
                        try {
                          await onDeleteLote(l.id);
                        } finally {
                          setDeletingId(null);
                        }
                      }}
                      className="mt-0.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-tertiary)] hover:bg-[var(--status-danger-tint)] hover:text-[var(--status-danger)] disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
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
    </div>
  );
}
