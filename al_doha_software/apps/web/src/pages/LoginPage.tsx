import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { Activity } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Button, Card, Input, Modal } from "../components/ui/Primitives";

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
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

  return (
    <div
      className="flex min-h-screen items-center justify-center p-4"
      style={{
        background:
          "radial-gradient(circle at top left, #dbeafe 0%, #f3f6fb 45%, #e8f0fe 100%)",
      }}
    >
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accent-fg shadow-lg shadow-blue-600/25">
            <Activity className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">AL Doha Medical Center</h1>
          <p className="mt-1 text-sm text-muted">Medical Report &amp; Center Management</p>
        </div>

        <Card title="Sign In" className="shadow-lg shadow-slate-900/5">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {error && <Alert tone="danger">{error}</Alert>}

            <Input
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              placeholder="Enter username"
              required
            />

            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Enter password"
              required
            />

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign In"}
            </Button>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  setResetMsg(null);
                  setResetOpen(true);
                }}
                className="text-xs font-medium text-accent hover:underline"
              >
                Forgot password? Submit reset request
              </button>
            </div>
          </form>
        </Card>
      </div>

      <Modal
        open={resetOpen}
        title="Request Password Reset"
        onClose={() => setResetOpen(false)}
      >
        <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-3">
          <p className="text-xs text-muted">
            Password resets are authorized by the Super Admin.
          </p>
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
