import * as XLSX from "xlsx";
import type { RawPromoRow } from "@/types/promo";

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_");
}

function excelSerialToIso(serial: number): string {
  // Excel epoch starts at 1899-12-30
  const utcDays = Math.floor(serial - 25569);
  const date = new Date(utcDays * 86400 * 1000);
  if (Number.isNaN(date.getTime())) return String(serial);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function cellToString(val: unknown, isDateCol = false): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const d = String(val.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (isDateCol && typeof val === "number" && val > 30000 && val < 80000) {
    return excelSerialToIso(val);
  }
  return String(val);
}

/**
 * Parses CSV (UTF-8, ';' or ',') preserving leading/trailing whitespace in values
 * so the validation engine can explicitly track and report format normalizations.
 */
export function parseCsvText(text: string): RawPromoRow[] {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const semiCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const delimiter = semiCount >= commaCount ? ";" : ",";

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    out.push(current);
    return out;
  };

  const headers = splitLine(headerLine).map(normalizeHeader);
  const rows: RawPromoRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = cols[idx] ?? "";
    });
    rows.push(mapRecordToRawRow(rec, i));
  }

  return rows;
}

function mapRecordToRawRow(
  rec: Record<string, unknown>,
  rowIndex: number
): RawPromoRow {
  const get = (...keys: string[]) => {
    for (const k of keys) {
      if (k in rec && rec[k] !== undefined && rec[k] !== null) {
        return rec[k];
      }
    }
    return "";
  };

  return {
    id_linha:
      cellToString(get("id_linha", "id", "linha")).trim() ||
      `L-${String(rowIndex).padStart(3, "0")}`,
    cod_produto: cellToString(
      get("cod_produto", "codigo_produto", "codigo", "sku", "produto_id")
    ),
    descricao_produto: cellToString(
      get("descricao_produto", "descricao", "produto", "nome_produto")
    ),
    filial: cellToString(get("filial", "cod_filial", "loja")),
    preco_promocional: cellToString(
      get("preco_promocional", "preco_promo", "preco", "valor_promocional")
    ),
    data_inicio: cellToString(
      get("data_inicio", "inicio", "dt_inicio", "vigencia_inicio"),
      true
    ),
    data_fim: cellToString(
      get("data_fim", "fim", "dt_fim", "vigencia_fim"),
      true
    ),
    solicitante: cellToString(
      get("solicitante", "responsavel", "vendedor", "usuario")
    ).trim(),
  };
}

/**
 * Parses uploaded .xlsx / .xls or .csv file buffer into RawPromoRow[].
 */
export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string
): RawPromoRow[] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = new TextDecoder("utf-8").decode(buffer);
    return parseCsvText(text);
  }

  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    raw: true,
  });

  return rawJson.map((obj, idx) => {
    const normalizedObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      normalizedObj[normalizeHeader(k)] = v;
    }
    return mapRecordToRawRow(normalizedObj, idx + 1);
  });
}
