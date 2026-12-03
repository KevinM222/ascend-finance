import type { ReactNode } from "react";

export function Card({ title, children, right }: { title?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-panel/80 p-5 shadow-lg shadow-black/20 backdrop-blur">
      {(title || right) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-display text-lg font-semibold text-sage">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-slate">{label}</span>
      <span className="font-mono text-mint-soft">{value}</span>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "danger"; children: ReactNode }) {
  const cls =
    tone === "danger"
      ? "border-danger/50 bg-danger/10 text-danger"
      : tone === "warn"
        ? "border-warn/50 bg-warn/10 text-warn"
        : "border-cyan/40 bg-cyan/10 text-aqua";
  return <div className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>{children}</div>;
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-3xl font-semibold brand-text">{title}</h1>
      {subtitle && <p className="mt-1 max-w-2xl text-sm text-slate">{subtitle}</p>}
    </div>
  );
}

export const inputCls =
  "w-full rounded-xl border border-line bg-ink px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-cyan";
export const btnCls =
  "brand-gradient w-full rounded-xl px-4 py-2.5 font-semibold text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
export const btnGhostCls =
  "rounded-xl border border-line px-3 py-2 text-sm text-sage transition hover:border-cyan hover:text-aqua disabled:opacity-40";
