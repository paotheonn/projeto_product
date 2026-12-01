"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";

interface DatePickerProps {
  value: string; // YYYY-MM-DD or ""
  onChange: (value: string) => void;
  prefix?: string;
  placeholder?: string;
  clearable?: boolean;
  align?: "left" | "right";
  placement?: "bottom" | "top";
  size?: "sm" | "md";
  fullWidth?: boolean;
  defaultMonthIso?: string; // YYYY-MM-DD used to initialize month view when empty
}

const MONTHS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const WEEKDAYS_PT = ["D", "S", "T", "Q", "Q", "S", "S"];

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return { year: y, month: m - 1, day: d };
}

function toIso(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function formatBr(iso: string): string {
  const parts = parseIsoParts(iso);
  if (!parts) return "";
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month + 1).padStart(2, "0")}/${parts.year}`;
}

export function DatePicker({
  value,
  onChange,
  prefix,
  placeholder = "dd/mm/aaaa",
  clearable = true,
  align = "left",
  placement = "bottom",
  size = "sm",
  fullWidth = false,
  defaultMonthIso = "2026-12-01",
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openPicker = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setClosing(false);
    setRendered(true);
    requestAnimationFrame(() => setOpen(true));
  };

  const closePicker = () => {
    if (!rendered) return;
    setOpen(false);
    setClosing(true);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setClosing(false);
      setRendered(false);
      closeTimerRef.current = null;
    }, 160);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const initialParts = parseIsoParts(value) ?? parseIsoParts(defaultMonthIso) ?? {
    year: 2026,
    month: 11,
    day: 1,
  };

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  useEffect(() => {
    const p = parseIsoParts(value);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        closePicker();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closePicker();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{ iso: string; day: number; inCurrentMonth: boolean }> = [];

    // Leading days from previous month
    const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
    const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    for (let i = firstWeekday - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      cells.push({
        iso: toIso(prevYear, prevMonth, d),
        day: d,
        inCurrentMonth: false,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toIso(viewYear, viewMonth, d),
        day: d,
        inCurrentMonth: true,
      });
    }

    // Trailing days from next month to fill 42 cells (6 rows)
    const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    let nextDay = 1;
    while (cells.length < 42) {
      cells.push({
        iso: toIso(nextYear, nextMonth, nextDay),
        day: nextDay,
        inCurrentMonth: false,
      });
      nextDay++;
    }

    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const heightClass = size === "md" ? "h-10 text-[14px]" : "h-9 text-[13px]";
  const formatted = formatBr(value);

  return (
    <div
      ref={containerRef}
      className={`relative ${fullWidth ? "w-full" : "inline-block"}`}
    >
      <div
        className={`flex items-center justify-between gap-2 rounded-[8px] border bg-[var(--bg-surface)] px-3 transition-[border-color,background-color,box-shadow] duration-150 ${heightClass} ${
          fullWidth ? "w-full" : ""
        } ${
          open
            ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary-tint)]"
            : "border-[var(--border-default)] hover:border-[#CFD7D3] hover:bg-[var(--bg-hover)]"
        }`}
      >
        <button
          type="button"
          onClick={() => (open ? closePicker() : openPicker())}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left outline-none"
        >
          {prefix && (
            <span className="shrink-0 font-normal text-[var(--text-tertiary)]">
              {prefix}
            </span>
          )}
          <span
            className={`truncate tabular-nums ${
              formatted
                ? "font-medium text-[var(--text-primary)]"
                : "font-normal text-[var(--text-tertiary)]"
            }`}
          >
            {formatted || placeholder}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {clearable && value && (
            <button
              type="button"
              aria-label="Limpar data"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Abrir calendário"
            onClick={() => (open ? closePicker() : openPicker())}
            className="flex cursor-pointer items-center justify-center text-[var(--text-tertiary)] transition-colors hover:text-[var(--brand-primary)]"
          >
            <Calendar
              className={`h-4 w-4 stroke-[1.75] ${
                open ? "text-[var(--brand-primary)]" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {rendered && (
        <div
          data-origin={`${placement === "top" ? "bottom" : "top"}-${align}`}
          className={`t-dropdown absolute z-50 w-[288px] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 shadow-[0_14px_30px_-8px_rgba(15,23,42,0.14),0_4px_10px_-4px_rgba(15,23,42,0.06)] ${
            open ? "is-open" : closing ? "is-closing" : ""
          } ${
            align === "right" ? "right-0" : "left-0"
          } ${
            placement === "top"
              ? "bottom-[calc(100%+6px)]"
              : "top-[calc(100%+6px)]"
          }`}
        >
          {/* Month Header */}
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={goPrevMonth}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <span className="text-[14px] font-semibold text-[var(--text-primary)] tabular-nums">
              {MONTHS_PT[viewMonth]} {viewYear}
            </span>

            <button
              type="button"
              aria-label="Próximo mês"
              onClick={goNextMonth}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday labels */}
          <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS_PT.map((day, idx) => (
              <span
                key={`${day}-${idx}`}
                className="py-1 text-[12px] font-medium text-[var(--text-tertiary)]"
              >
                {day}
              </span>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {calendarDays.map((cell) => {
              const isSelected = cell.iso === value;
              const isRefDay = cell.iso === "2026-11-30";
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    onChange(cell.iso);
                    closePicker();
                  }}
                  className={`flex h-8 w-full cursor-pointer items-center justify-center rounded-[7px] text-[13px] tabular-nums transition-colors duration-100 ${
                    isSelected
                      ? "bg-[var(--brand-primary)] font-semibold text-white"
                      : isRefDay
                        ? "border border-[var(--brand-primary)]/40 bg-[var(--brand-primary-tint)] font-semibold text-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white"
                        : cell.inCurrentMonth
                          ? "font-medium text-[var(--text-primary)] hover:bg-[var(--brand-primary-tint)] hover:text-[var(--brand-primary)]"
                          : "font-normal text-[var(--text-tertiary)]/55 hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer shortcuts */}
          <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5 text-[12px]">
            {clearable ? (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  closePicker();
                }}
                className="cursor-pointer font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                Limpar
              </button>
            ) : (
              <span className="text-[var(--text-tertiary)]">
                Ref. da semana
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                onChange("2026-11-30");
                closePicker();
              }}
              className="cursor-pointer font-semibold text-[var(--brand-primary)] transition-colors hover:text-[var(--brand-primary-hover)] tabular-nums"
            >
              30/11/2026
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
