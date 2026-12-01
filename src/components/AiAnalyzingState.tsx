"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

const AI_STEPS = [
  "Lendo linhas e conferindo catálogo...",
  "Normalizando preços, datas e filiais...",
  "Interpretando campos fora do padrão com IA...",
  "Gerando diagnóstico executivo da planilha...",
];

const TWINKLE_ORDER = [7, 2, 11, 5, 14, 9, 0, 12, 3, 15, 6, 10, 13, 1, 8, 4];
const CORNERS = new Set([0, 3, 12, 15]);

interface AiAnalyzingStateProps {
  compact?: boolean;
}

export function AiAnalyzingState({ compact = false }: AiAnalyzingStateProps) {
  const [idx, setIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [entering, setEntering] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => {
      setIdx((current) => {
        const next = (current + 1) % AI_STEPS.length;
        setPrevIdx(current);
        setEntering(true);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => setEntering(false));
        });
        setTimeout(() => setPrevIdx(null), 220);
        return next;
      });
    }, 1800);

    return () => clearInterval(interval);
  }, []);

  const currentText = AI_STEPS[idx];
  const prevText = prevIdx !== null ? AI_STEPS[prevIdx] : null;
  const longestText = AI_STEPS[2];

  if (compact) {
    return (
      <div className="flex items-center gap-3 rounded-[10px] border border-[var(--brand-primary)]/25 bg-[var(--brand-primary-tint)] px-4 py-3">
        <div className="t-ai-orb h-8 w-8 shrink-0 rounded-full bg-[var(--brand-primary)] text-white">
          <span className="t-ai-orb-ring" aria-hidden="true" />
          <span className="t-ai-orb-ring t-ai-orb-ring-2" aria-hidden="true" />
          <Sparkles className="t-ai-orb-icon h-4 w-4 stroke-[2]" />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold text-[var(--brand-primary)]">
              IA analisando planilha
            </span>
            <div className="t-matrix" aria-hidden="true">
              {TWINKLE_ORDER.map((order, i) => (
                <i
                  key={i}
                  className={CORNERS.has(i) ? "is-gap" : undefined}
                  style={
                    {
                      "--d": String(Math.round(order * (1200 / 16))),
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          </div>

          <span
            className="t-think text-[13px] leading-[18px] font-medium"
            role="status"
          >
            <span className="t-think-sizer" aria-hidden="true">
              {longestText}
            </span>
            {prevText && (
              <span
                key={`exit-${prevIdx}`}
                className="t-think-text is-exit"
                data-text={prevText}
              >
                {prevText}
              </span>
            )}
            <span
              key={`live-${idx}`}
              className={`t-think-text ${entering ? "is-enter-start" : ""}`}
              data-text={currentText}
            >
              {currentText}
            </span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-6 text-center">
      <div className="t-ai-orb h-14 w-14 rounded-full bg-[var(--brand-primary)] text-white shadow-[0_10px_28px_-6px_rgba(24,79,168,0.45)]">
        <span className="t-ai-orb-ring" aria-hidden="true" />
        <span className="t-ai-orb-ring t-ai-orb-ring-2" aria-hidden="true" />
        <Sparkles className="t-ai-orb-icon h-6 w-6 stroke-[2]" />
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold text-[var(--text-primary)]">
            IA analisando planilha
          </span>
          <div className="t-matrix" aria-hidden="true">
            {TWINKLE_ORDER.map((order, i) => (
              <i
                key={i}
                className={CORNERS.has(i) ? "is-gap" : undefined}
                style={
                  {
                    "--d": String(Math.round(order * (1200 / 16))),
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        </div>

        <span
          className="t-think text-center text-[13px] leading-[18px] font-medium"
          role="status"
        >
          <span className="t-think-sizer" aria-hidden="true">
            {longestText}
          </span>
          {prevText && (
            <span
              key={`exit-${prevIdx}`}
              className="t-think-text is-exit"
              data-text={prevText}
            >
              {prevText}
            </span>
          )}
          <span
            key={`live-${idx}`}
            className={`t-think-text ${entering ? "is-enter-start" : ""}`}
            data-text={currentText}
          >
            {currentText}
          </span>
        </span>
      </div>
    </div>
  );
}
