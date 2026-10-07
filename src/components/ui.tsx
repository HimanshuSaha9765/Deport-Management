"use client";

import { useState } from "react";
import { Check, Copy, X } from "lucide-react";

/** Shared styling tokens so every screen looks identical. */
export const inputCls =
  "w-full rounded-md border border-border px-2.5 py-1.5 text-[13px] outline-none focus:border-brand disabled:bg-bg disabled:text-ink-subtle";
export const btnCls =
  "rounded-md bg-brand px-3 py-1.5 text-[13px] font-medium text-white hover:bg-brand-hover disabled:opacity-60";
export const btnGhostCls =
  "rounded-md border border-border px-2.5 py-1 text-[12px] text-ink-muted hover:bg-bg disabled:opacity-60";
export const btnDangerCls =
  "rounded-md border border-border px-2 py-1 text-[12px] text-neg hover:bg-neg-soft disabled:opacity-60";

export type ActionResult = {
  ok: boolean;
  message: string;
  password?: string;
  /** id of the row just saved, so a form can navigate straight to it */
  id?: number;
};

export function Banner({
  result,
  onClose,
}: {
  result: ActionResult;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div
      className={`rounded-md border px-3 py-2.5 text-[13px] ${
        result.ok
          ? "border-pos/30 bg-pos-soft text-pos"
          : "border-neg/30 bg-neg-soft text-neg"
      }`}
    >
      <div className="flex items-start gap-2">
        <span className="flex-1">{result.message}</span>
        <button onClick={onClose} aria-label="Dismiss">
          <X size={15} />
        </button>
      </div>
      {result.password && (
        <div className="mt-2 flex items-center gap-2 rounded border border-pos/30 bg-surface px-2.5 py-1.5">
          <code className="flex-1 font-mono text-[15px] tracking-wider text-ink">
            {result.password}
          </code>
          <button
            onClick={() => {
              navigator.clipboard.writeText(result.password!);
              setCopied(true);
            }}
            className="flex items-center gap-1 rounded bg-brand px-2 py-1 text-[11px] font-medium text-white"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
    </div>
  );
}

export function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-surface">
      <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        <div className="ml-auto">{action}</div>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-ink-muted">
        {label}
      </span>
      {children}
      {hint && (
        <span className="mt-0.5 block text-[10px] text-ink-subtle">{hint}</span>
      )}
    </label>
  );
}

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && (
          <p className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</p>
        )}
      </div>
      <div className="ml-auto flex gap-2">{children}</div>
    </div>
  );
}

/** Centred modal. Closes on backdrop click and Escape. */
export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 sm:p-8">
      <div className="absolute inset-0" onClick={onClose} />
      <div
        className={`relative w-full ${wide ? "max-w-3xl" : "max-w-lg"} rounded-lg border border-border bg-surface shadow-xl`}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <h2 className="text-[14px] font-semibold">{title}</h2>
          <button
            onClick={onClose}
            className="ml-auto text-ink-subtle hover:text-ink"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Empty({
  text,
  title,
  hint,
}: {
  text?: string;
  title?: string;
  hint?: string;
}) {
  return (
    <div className="py-8 text-center">
      {title && (
        <p className="text-[13px] font-medium text-ink-muted">{title}</p>
      )}
      {(text || hint) && (
        <p className="mt-0.5 text-[13px] text-ink-subtle">{text ?? hint}</p>
      )}
    </div>
  );
}

export function Pill({
  tone,
  children,
}: {
  tone: "pos" | "neg" | "warn" | "brand" | "muted";
  children: React.ReactNode;
}) {
  const map = {
    pos: "bg-pos-soft text-pos",
    neg: "bg-neg-soft text-neg",
    warn: "bg-warn-soft text-warn",
    brand: "bg-brand-soft text-brand",
    muted: "bg-bg text-ink-subtle",
  };
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${map[tone]}`}
    >
      {children}
    </span>
  );
}
