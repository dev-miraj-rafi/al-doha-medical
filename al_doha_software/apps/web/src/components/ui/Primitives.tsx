import {
  useEffect,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "success" | "danger" | "ghost";
  size?: "sm" | "md";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-lg font-semibold leading-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35 focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap";
  const sizes = {
    sm: "h-8 px-3 text-xs",
    md: "h-[38px] px-4 text-sm",
  }[size];
  const variants = {
    primary:
      "bg-accent text-accent-fg shadow-[0_1px_2px_rgba(0,71,171,0.18)] hover:bg-accent-hover",
    secondary:
      "bg-surface text-ink border border-subtle shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-surface-alt",
    success:
      "bg-success text-white shadow-[0_1px_2px_rgba(5,122,85,0.18)] hover:opacity-95",
    danger:
      "bg-danger text-white shadow-[0_1px_2px_rgba(200,30,30,0.18)] hover:opacity-95",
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
      {label && (
        <span className="block text-xs font-semibold tracking-[0.01em] text-muted">
          {label}
        </span>
      )}
      <input
        className={`h-[38px] w-full rounded-lg border border-subtle bg-surface px-3.5 text-sm text-ink placeholder:text-muted/60 outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20 ${className}`}
        {...props}
      />
      {error && <span className="block text-xs font-medium text-danger">{error}</span>}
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
      {label && (
        <span className="block text-xs font-semibold tracking-[0.01em] text-muted">
          {label}
        </span>
      )}
      <select
        className={`h-[38px] w-full rounded-lg border border-subtle bg-surface px-3.5 text-sm text-ink outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20 ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <span className="block text-xs font-medium text-danger">{error}</span>}
    </label>
  );
}

export function Card({
  title,
  actions,
  topAccentClass,
  noPadding = false,
  children,
  className = "",
}: {
  title?: string;
  actions?: ReactNode;
  topAccentClass?: string;
  noPadding?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const omitInnerPad = noPadding || /\bp-0\b/.test(className);
  return (
    <div
      className={`overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}
    >
      {topAccentClass && <div className={`h-1 w-full ${topAccentClass}`} aria-hidden="true" />}
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle px-5 py-3.5">
          {title ? (
            <h2 className="font-headline text-[15px] leading-6 text-ink">{title}</h2>
          ) : (
            <div />
          )}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {omitInnerPad ? children : <div className="p-5">{children}</div>}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  dot,
  pulse = false,
  children,
}: {
  tone?: "neutral" | "info" | "success" | "danger" | "warning";
  dot?: boolean;
  pulse?: boolean;
  children: ReactNode;
}) {
  const showDot =
    dot !== undefined ? dot : tone === "success" || tone === "danger" || tone === "warning";

  const tones = {
    neutral: "border border-subtle bg-surface-alt text-muted",
    info: "border border-[var(--accent-border)] bg-accent-soft text-accent-soft-fg",
    success: "border border-[var(--success-border)] bg-success-soft text-success-soft-fg",
    danger: "border border-[var(--danger-border)] bg-danger-soft text-danger-soft-fg",
    warning: "border border-[var(--warning-border)] bg-warning-soft text-warning-soft-fg",
  }[tone];

  const dotColors = {
    neutral: "bg-muted",
    info: "bg-accent",
    success: "bg-success",
    danger: "bg-danger",
    warning: "bg-warning",
  }[tone];

  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold leading-none tabular-nums ${tones}`}
    >
      {showDot && (
        <span
          className="relative inline-flex h-2 w-2 shrink-0 items-center justify-center"
          aria-hidden="true"
        >
          {pulse && <span className={`live-dot-pulse absolute inset-0 rounded-full ${dotColors}`} />}
          <span className={`relative h-1.5 w-1.5 rounded-full ${dotColors}`} />
        </span>
      )}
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
    danger: "border-[var(--danger-border)] bg-danger-soft text-danger-soft-fg",
    success: "border-[var(--success-border)] bg-success-soft text-success-soft-fg",
    info: "border-[var(--accent-border)] bg-accent-soft text-accent-soft-fg",
  }[tone];

  return (
    <div className={`animate-alert-in rounded-lg border px-4 py-3 text-sm font-medium ${tones}`}>
      {children}
    </div>
  );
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
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const isAdminConsole = Boolean(document.querySelector('[data-admin-console="true"]'));

  return createPortal(
    <div
      data-admin-console={isAdminConsole ? "true" : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`animate-modal-pop flex max-h-[90dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border border-subtle bg-surface text-ink shadow-2xl`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-subtle bg-surface-alt px-5 py-3.5 sm:px-6">
          <h3 id={titleId} className="font-headline text-[16px] leading-6 text-ink">
            {title}
          </h3>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>
      </div>
    </div>,
    document.body
  );
}
