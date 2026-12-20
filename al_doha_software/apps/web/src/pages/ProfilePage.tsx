import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, KeyRound } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input } from "../components/ui/Primitives";

interface ResetRequestItem {
  id: string;
  status: "PENDING" | "COMPLETED" | "REJECTED";
  note: string | null;
  requestedAt: string;
  handledAt: string | null;
  handledByName: string | null;
}

interface ProfileStatsResponse {
  todayDhaka: string;
  currentMonth: string;
  daily: number;
  monthly: number;
  total: number;
}

export function ProfilePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [resetNote, setResetNote] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  const statsQuery = useQuery({
    queryKey: ["profile", "stats"],
    queryFn: () => apiFetch<ProfileStatsResponse>("/api/users/me/stats"),
    enabled: Boolean(user),
  });

  const resetHistoryQuery = useQuery({
    queryKey: ["profile", "reset-requests"],
    queryFn: () => apiFetch<{ items: ResetRequestItem[] }>("/api/users/me/password-reset-requests"),
    enabled: Boolean(user),
  });

  const submitResetMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/users/me/password-reset-requests", {
        method: "POST",
        body: JSON.stringify({ note: resetNote.trim() || undefined }),
      }),
    onSuccess: () => {
      setFeedback({
        tone: "success",
        message: "Password reset request submitted to Super Admin.",
      });
      setResetNote("");
      void qc.invalidateQueries({ queryKey: ["profile", "reset-requests"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  if (!user) return null;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Profile</h1>
        <p className="mt-0.5 text-sm text-muted">
          Your account information and password reset requests.
        </p>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button type="button" className="text-xs underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      <Card title="Account Details">
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted">Username</dt>
            <dd className="mt-1 font-semibold text-ink">{user.username}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted">Full Name</dt>
            <dd className="mt-1 font-semibold text-ink">{user.fullName}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted">Role</dt>
            <dd className="mt-1">
              <Badge tone="info">{user.roleName}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted">
              Account Status
            </dt>
            <dd className="mt-1">
              <Badge tone="success">ACTIVE</Badge>
            </dd>
          </div>
        </dl>
      </Card>

      <Card title="My Reports Created">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-center">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sky-700">
              <FileText className="h-3.5 w-3.5" /> Today
            </div>
            <div className="mt-1 text-3xl font-bold text-sky-950">
              {statsQuery.data?.daily ?? 0}
            </div>
            <div className="mt-0.5 text-xs text-sky-700">
              {statsQuery.data?.todayDhaka ?? "..."}
            </div>
          </div>

          <div className="rounded-xl border border-subtle bg-surface-alt p-4 text-center">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">
              This Month
            </div>
            <div className="mt-1 text-3xl font-bold text-accent">
              {statsQuery.data?.monthly ?? 0}
            </div>
            <div className="mt-0.5 text-xs text-muted">
              {statsQuery.data?.currentMonth ?? "..."}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center">
            <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Total
            </div>
            <div className="mt-1 text-3xl font-bold text-emerald-950">
              {statsQuery.data?.total ?? 0}
            </div>
            <div className="mt-0.5 text-xs text-emerald-700">
              All reports by you
            </div>
          </div>
        </div>
      </Card>

      <Card title="Password Reset Request (Requires Super Admin Approval)">
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            submitResetMut.mutate();
          }}
        >
          <div className="flex-1">
            <Input
              label="Reason / Note (Optional)"
              value={resetNote}
              onChange={(e) => setResetNote(e.target.value)}
              placeholder="e.g. Requesting scheduled password update"
            />
          </div>
          <Button type="submit" disabled={submitResetMut.isPending}>
            <KeyRound className="h-4 w-4" /> Submit Reset Request
          </Button>
        </form>

        {(resetHistoryQuery.data?.items ?? []).length > 0 && (
          <div className="mt-5 overflow-x-auto border-t border-subtle pt-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
              Recent Requests
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-subtle text-xs text-muted">
                <tr>
                  <th className="py-2 pr-3">Requested</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Note</th>
                  <th className="py-2">Handled By</th>
                </tr>
              </thead>
              <tbody>
                {resetHistoryQuery.data!.items.map((r) => (
                  <tr key={r.id} className="border-b border-subtle/50">
                    <td className="py-2 pr-3 text-xs text-muted">
                      {new Date(r.requestedAt).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge
                        tone={
                          r.status === "COMPLETED"
                            ? "success"
                            : r.status === "REJECTED"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 text-muted">{r.note ?? "-"}</td>
                    <td className="py-2 text-muted">{r.handledByName ?? "Pending"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
