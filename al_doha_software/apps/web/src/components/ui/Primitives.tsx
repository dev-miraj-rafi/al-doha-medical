import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";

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
    "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
  const sizes = {
    sm: "px-2.5 py-1.5 text-xs",
    md: "px-3.5 py-2 text-sm",
  }[size];
  const variants = {
    primary: "bg-accent text-accent-fg hover:bg-accent-hover",
    secondary: "bg-surface-alt text-ink border border-subtle hover:bg-app",
    danger: "bg-danger text-white hover:opacity-90",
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
    <label className="block space-y-1 text-sm">
      {label && <span className="font-medium text-ink">{label}</span>}
      <input
        className={`w-full rounded-md border border-subtle bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent ${className}`}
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
    <label className="block space-y-1 text-sm">
      {label && <span className="font-medium text-ink">{label}</span>}
      <select
        className={`w-full rounded-md border border-subtle bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent ${className}`}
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
    <div className={`rounded-lg border border-subtle bg-surface shadow-sm ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
          {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "success" | "danger" | "warning";
  children: ReactNode;
}) {
  const tones = {
    neutral: "bg-surface-alt text-muted border-subtle",
    success: "bg-emerald-500/15 text-success border-emerald-500/30",
    danger: "bg-red-500/15 text-danger border-red-500/30",
    warning: "bg-amber-500/15 text-warning border-amber-500/30",
  }[tone];

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones}`}>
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
    danger: "border-red-500/40 bg-red-500/10 text-danger",
    success: "border-emerald-500/40 bg-emerald-500/10 text-success",
    info: "border-subtle bg-surface-alt text-ink",
  }[tone];

  return (
    <div className={`rounded-md border px-3 py-2 text-sm ${tones}`}>{children}</div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-lg border border-subtle bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-muted hover:text-ink"
          >
            Close
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
