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
    <div className="flex min-h-screen items-center justify-center bg-app p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="flex flex-col items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-accent-fg">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-ink">AL Doha Medical Center</h1>
          <p className="text-sm text-muted">Internal Management System</p>
        </div>

        <Card title="Staff Sign In">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {error && <Alert tone="danger">{error}</Alert>}

            <Input
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />

            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign In"}
            </Button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setResetMsg(null);
                  setResetOpen(true);
                }}
                className="text-xs text-accent hover:underline"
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
          <div className="flex justify-end gap-2">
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
