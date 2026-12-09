import type { ReactNode } from "react";

export function Card({ title, children, right }: { title?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="glass glass-float rounded-2xl p-4 sm:p-5">
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {title && <h2 className="font-display text-lg font-semibold tracking-tight text-sage">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 py-2 text-sm last:border-b-0">
      <span className="text-slate">{label}</span>
      <span className="text-right font-mono text-mint-soft">{value}</span>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "danger"; children: ReactNode }) {
  const cls =
    tone === "danger"
      ? "border-danger/50 bg-danger/15 text-danger"
      : tone === "warn"
        ? "border-warn/50 bg-warn/15 text-warn"
        : "border-cyan/40 bg-cyan/10 text-aqua";
  return <div className={`rounded-xl border px-4 py-3 text-sm backdrop-blur-md ${cls}`}>{children}</div>;
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6 sm:mb-8">
      <h1 className="font-display text-3xl font-semibold tracking-tight brand-text sm:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#b4c6c3] [text-shadow:0_1px_12px_rgba(3,7,16,0.9)] sm:text-base">{subtitle}</p>}
    </div>
  );
}

export const inputCls =
  "min-h-11 w-full rounded-xl border border-line bg-black/35 px-3 py-2.5 font-mono text-sm text-white placeholder:text-slate/60 outline-none transition focus:border-cyan focus:bg-black/45 focus:ring-2 focus:ring-cyan/30";
export const btnCls =
  "brand-gradient btn-glow w-full rounded-xl border border-transparent px-4 py-2.5 font-semibold text-ink transition hover:brightness-110 active:translate-y-px disabled:cursor-not-allowed disabled:border-dashed disabled:border-line-strong disabled:bg-none disabled:bg-white/[0.06] disabled:text-slate disabled:shadow-none disabled:hover:brightness-100 disabled:active:translate-y-0";
export const btnGhostCls =
  "min-h-11 rounded-xl sm:min-h-0 border border-line bg-white/[0.03] px-3 py-2 text-sm text-sage transition hover:border-cyan hover:bg-cyan/10 hover:text-aqua disabled:cursor-not-allowed disabled:border-dashed disabled:bg-transparent disabled:text-slate disabled:hover:border-line disabled:hover:bg-transparent disabled:hover:text-slate";
