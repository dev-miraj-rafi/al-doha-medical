import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";
import { X } from "lucide-react";

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50 disabled:cursor-not-allowed";
  const sizes = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2.5 text-sm",
  }[size];
  const variants = {
    primary: "bg-accent text-accent-fg shadow-sm hover:bg-accent-hover",
    secondary: "bg-surface-alt text-ink border border-subtle hover:bg-app",
    danger: "bg-danger text-white shadow-sm hover:opacity-90",
    ghost: "text-muted hover:text-ink hover:bg-surface-alt",
  }[variant];

  return <button className={`${base} ${sizes} ${variants} ${className}`} {...props} />;
}

export function Input({
  label,
  error,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  return (
    <label className="block space-y-1.5 text-sm">
      {label && <span className="font-medium text-ink">{label}</span>}
      <input
        className={`w-full rounded-lg border border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20 ${className}`}
        {...props}
      />
      {error && <span className="block text-xs text-danger">{error}</span>}
    </label>
  );
}

export function Select({
  label,
  error,
  children,
  className = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-sm">
      {label && <span className="font-medium text-ink">{label}</span>}
      <select
        className={`w-full rounded-lg border border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20 ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <span className="block text-xs text-danger">{error}</span>}
    </label>
  );
}

export function Card({
  title,
  actions,
  children,
  className = "",
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-subtle bg-surface shadow-[0_1px_3px_rgba(15,23,42,0.06)] ${className}`}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle px-5 py-3.5">
          {title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "info" | "success" | "danger" | "warning";
  children: ReactNode;
}) {
  const tones = {
    neutral: "bg-surface-alt text-muted border-subtle",
    info: "bg-accent/10 text-accent border-accent/25",
    success: "bg-emerald-500/15 text-success border-emerald-500/30",
    danger: "bg-red-500/15 text-danger border-red-500/30",
    warning: "bg-amber-500/15 text-warning border-amber-500/30",
  }[tone];

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones}`}
    >
      {children}
    </span>
  );
}

export function Alert({
  tone = "danger",
  children,
}: {
  tone?: "danger" | "success" | "info";
  children: ReactNode;
}) {
  const tones = {
    danger: "border-red-500/35 bg-red-500/10 text-danger",
    success: "border-emerald-500/35 bg-emerald-500/10 text-success",
    info: "border-accent/25 bg-accent/10 text-ink",
  }[tone];

  return <div className={`rounded-lg border px-4 py-3 text-sm ${tones}`}>{children}</div>;
}

export function Modal({
  open,
  title,
  onClose,
  maxWidthClass = "max-w-lg",
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4">
      <div
        className={`flex max-h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-xl border border-subtle bg-surface shadow-2xl`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-subtle px-5 py-3.5">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1 text-muted transition-colors hover:bg-surface-alt hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
}
