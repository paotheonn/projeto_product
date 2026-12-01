"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

interface SelectDropdownProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  prefix?: string;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  align?: "left" | "right";
  size?: "sm" | "md";
  fullWidth?: boolean;
  triggerClassName?: string;
  menuWidthClassName?: string;
}

export function SelectDropdown({
  value,
  options,
  onChange,
  prefix,
  placeholder = "Selecionar...",
  searchable = false,
  searchPlaceholder = "Buscar...",
  align = "left",
  size = "sm",
  fullWidth = false,
  triggerClassName = "",
  menuWidthClassName = "min-w-[240px]",
}: SelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openMenu = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setClosing(false);
    setRendered(true);
    requestAnimationFrame(() => setOpen(true));
  };

  const closeMenu = () => {
    if (!rendered) return;
    setOpen(false);
    setClosing(true);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setClosing(false);
      setRendered(false);
      setQuery("");
      closeTimerRef.current = null;
    }, 160);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)) ||
        opt.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        closeMenu();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && searchable) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open, searchable]);

  const heightClass = size === "md" ? "h-10 text-[14px]" : "h-9 text-[13px]";

  return (
    <div
      ref={containerRef}
      className={`relative ${fullWidth ? "w-full" : "inline-block"}`}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? closeMenu() : openMenu())}
        className={`flex cursor-pointer items-center justify-between gap-2 rounded-[8px] border bg-[var(--bg-surface)] px-3 transition-[border-color,background-color,box-shadow] duration-150 ${heightClass} ${
          fullWidth ? "w-full" : ""
        } ${
          open
            ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary-tint)]"
            : "border-[var(--border-default)] hover:border-[#CFD7D3] hover:bg-[var(--bg-hover)]"
        } ${triggerClassName}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {prefix && (
            <span className="shrink-0 font-normal text-[var(--text-tertiary)]">
              {prefix}
            </span>
          )}
          <span
            className={`truncate font-medium ${
              selected ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 ${
            open ? "rotate-180 text-[var(--brand-primary)]" : ""
          }`}
        />
      </button>

      {rendered && (
        <div
          role="listbox"
          data-origin={align === "right" ? "top-right" : "top-left"}
          className={`t-dropdown absolute top-[calc(100%+6px)] z-50 overflow-hidden rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[0_14px_30px_-8px_rgba(15,23,42,0.14),0_4px_10px_-4px_rgba(15,23,42,0.06)] ${
            open ? "is-open" : closing ? "is-closing" : ""
          } ${
            align === "right" ? "right-0" : "left-0"
          } ${fullWidth ? "w-full" : menuWidthClassName}`}
        >
          {searchable && (
            <div className="border-b border-[var(--border-subtle)] p-2">
              <div className="flex h-8 items-center gap-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5">
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none"
                />
              </div>
            </div>
          )}

          <div className="max-h-[260px] overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-[13px] text-[var(--text-tertiary)]">
                Nenhuma opção encontrada.
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      closeMenu();
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-2 text-left transition-colors duration-100 ${
                      isSelected
                        ? "bg-[var(--brand-primary-tint)] text-[var(--brand-primary)]"
                        : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="flex min-w-0 flex-col">
                      <span
                        className={`truncate text-[13px] leading-[18px] ${
                          isSelected ? "font-semibold" : "font-medium"
                        }`}
                      >
                        {opt.label}
                      </span>
                      {opt.description && (
                        <span
                          className={`truncate text-[12px] leading-[16px] tabular-nums ${
                            isSelected
                              ? "text-[var(--brand-primary)]/80"
                              : "text-[var(--text-tertiary)]"
                          }`}
                        >
                          {opt.description}
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="h-4 w-4 shrink-0 stroke-[2.25] text-[var(--brand-primary)]" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
