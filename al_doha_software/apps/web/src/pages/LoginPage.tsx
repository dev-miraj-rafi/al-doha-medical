import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, HeartPulse, Loader2, Lock, User } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Button, Input, Modal } from "../components/ui/Primitives";

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetUser, setResetUser] = useState("");
  const [resetNote, setResetNote] = useState("");
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetSubmit(e: FormEvent) {
    e.preventDefault();
    setResetMsg(null);
    try {
      const res = await apiFetch<{ message: string }>("/api/auth/password-reset-requests", {
        method: "POST",
        body: JSON.stringify({ username: resetUser, note: resetNote || undefined }),
      });
      setResetMsg(res.message);
      setResetUser("");
      setResetNote("");
    } catch (err) {
      setResetMsg(err instanceof Error ? err.message : "Request failed");
    }
  }

  const fieldClass =
    "h-12 w-full rounded-xl border border-subtle bg-[#F8FAFC] pl-11 pr-3.5 text-sm font-medium text-ink placeholder:font-normal placeholder:text-muted/60 outline-none transition-all duration-150 focus:border-accent focus:bg-white focus:ring-4 focus:ring-accent/12";

  return (
    <div
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#ECF1F8] p-4 sm:p-6 lg:p-10"
      style={{
        backgroundImage:
          "radial-gradient(circle at 12% 14%, rgba(0, 71, 171, 0.13), transparent 42%), radial-gradient(circle at 88% 86%, rgba(15, 118, 110, 0.12), transparent 44%)",
      }}
    >
      {/* Crisp Architectural Grid Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.45]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148, 163, 184, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />

      {/* Dimensional Split Card Container */}
      <div className="relative z-10 grid w-full max-w-[900px] overflow-hidden rounded-[24px] border border-white/80 bg-surface shadow-[0_24px_64px_-16px_rgba(15,23,42,0.16),0_6px_20px_-6px_rgba(0,71,171,0.10)] lg:min-h-[540px] lg:grid-cols-[1.05fr_1fr]">
        {/* Left Architectural Brand Panel (Rich Visual Depth, Minimal Copy, Vector Medical Icon) */}
        <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#00235B] via-[#0047AB] to-[#1164D6] p-8 text-white sm:p-10 lg:p-12">
          {/* Layered Geometric Depth Rings & Light Accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/15 bg-white/[0.04]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-[#14B8A6]/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.09]"
            style={{
              backgroundImage: "radial-gradient(#ffffff 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          />

          {/* Top Iconic Emblem */}
          <div className="relative flex items-center gap-3.5">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.18)] backdrop-blur-md">
              <HeartPulse className="h-7 w-7 stroke-[2.1] text-white" aria-hidden="true" />
            </div>
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-blue-50 backdrop-blur-sm">
              MEDICAL PORTAL
            </span>
          </div>

          {/* Center Clinic Display Title (Zero Over-Text) */}
          <div className="relative my-8 lg:my-0">
            <h1 className="font-headline text-[32px] leading-[1.15] tracking-[-0.03em] text-white sm:text-[38px]">
              AL Doha
              <span className="block text-blue-200/95">Medical Center</span>
            </h1>
            <div className="mt-5 h-1 w-14 rounded-full bg-gradient-to-r from-[#5EEAD4] to-white/70" />
          </div>

          {/* Bottom Clean Clinical Pulse Geometry */}
          <div className="relative hidden items-center justify-between border-t border-white/15 pt-5 lg:flex">
            <svg viewBox="0 0 220 32" className="h-7 w-44 text-white/75" fill="none" aria-hidden="true">
              <path
                d="M2 16 H56 L66 16 L74 4 L84 28 L94 10 L102 16 H148 L156 16 L163 7 L172 25 L180 16 H218"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-mono text-[11px] font-medium tracking-wider text-blue-100/80">
              DHAKA
            </span>
          </div>
        </div>

        {/* Right Sign-In Panel (Crisp, Balanced, Zero Clutter) */}
        <div className="flex flex-col justify-center bg-white p-7 sm:p-10 lg:p-12">
          <div className="mx-auto w-full max-w-[340px]">
            <div className="mb-7">
              <h2 className="font-headline text-[26px] leading-8 tracking-[-0.025em] text-ink">
                Sign In
              </h2>
              <p className="mt-1.5 text-sm text-muted">Enter your staff credentials</p>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {error && <Alert tone="danger">{error}</Alert>}

              <label className="block space-y-1.5">
                <span className="block text-xs font-bold uppercase tracking-[0.05em] text-muted">
                  Username
                </span>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/80"
                    aria-hidden="true"
                  />
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    placeholder="Enter username"
                    autoFocus
                    required
                    className={fieldClass}
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-bold uppercase tracking-[0.05em] text-muted">
                  Password
                </span>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/80"
                    aria-hidden="true"
                  />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Enter password"
                    required
                    className={`${fieldClass} pr-11`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
                  >
                    {showPassword ? (
                      <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
                    ) : (
                      <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#003E99] via-[#0047AB] to-[#1262D6] text-sm font-bold tracking-[0.02em] text-white shadow-[0_8px_22px_-6px_rgba(0,71,171,0.5)] transition-all duration-150 hover:brightness-105 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setResetMsg(null);
                    setResetOpen(true);
                  }}
                  className="text-xs font-semibold text-accent transition-colors duration-150 hover:text-accent-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
                >
                  Forgot password?
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <Modal open={resetOpen} title="Request Password Reset" onClose={() => setResetOpen(false)}>
        <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-3.5">
          <p className="text-xs text-muted">Password resets are authorized by the Super Admin.</p>
          {resetMsg && <Alert tone="info">{resetMsg}</Alert>}
          <Input
            label="Your Username"
            value={resetUser}
            onChange={(e) => setResetUser(e.target.value)}
            required
          />
          <Input
            label="Note (Optional)"
            value={resetNote}
            onChange={(e) => setResetNote(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Submit Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
