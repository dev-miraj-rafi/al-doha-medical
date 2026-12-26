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
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">Profile</h1>
        <p className="mt-0.5 text-[13px] text-muted">
          Your account information, report activity, and password reset requests.
        </p>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button
              type="button"
              className="text-xs font-semibold underline"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      <Card title="Account Details">
        <dl className="grid grid-cols-1 gap-3.5 text-sm sm:grid-cols-2">
          <div className="rounded-lg border border-subtle bg-surface-alt/70 px-3.5 py-3">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Username</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-ink">{user.username}</dd>
          </div>
          <div className="rounded-lg border border-subtle bg-surface-alt/70 px-3.5 py-3">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Full Name</dt>
            <dd className="mt-1 text-sm font-semibold text-ink">{user.fullName}</dd>
          </div>
          <div className="rounded-lg border border-subtle bg-surface-alt/70 px-3.5 py-3">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Role</dt>
            <dd className="mt-1.5">
              <Badge tone="info">{user.roleName}</Badge>
            </dd>
          </div>
          <div className="rounded-lg border border-subtle bg-surface-alt/70 px-3.5 py-3">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
              Account Status
            </dt>
            <dd className="mt-1.5">
              <Badge dot tone="success">
                ACTIVE
              </Badge>
            </dd>
          </div>
        </dl>
      </Card>

      <div className="space-y-2.5">
        <div className="text-sm font-semibold text-ink">My Reports Created</div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card topAccentClass="bg-accent">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Today</span>
              <FileText className="h-4 w-4 text-accent" />
            </div>
            <div className="mt-2 font-headline text-[30px] leading-9 tracking-tight text-ink tabular-nums">
              {statsQuery.data?.daily ?? 0}
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              {statsQuery.data?.todayDhaka ?? "..."}
            </div>
          </Card>

          <Card topAccentClass="bg-teal">
            <div className="text-xs font-medium text-muted">This Month</div>
            <div className="mt-2 font-headline text-[30px] leading-9 tracking-tight text-accent tabular-nums">
              {statsQuery.data?.monthly ?? 0}
            </div>
            <div className="mt-1 text-xs text-muted tabular-nums">
              {statsQuery.data?.currentMonth ?? "..."}
            </div>
          </Card>

          <Card topAccentClass="bg-success">
            <div className="text-xs font-medium text-muted">Total</div>
            <div className="mt-2 font-headline text-[30px] leading-9 tracking-tight text-success tabular-nums">
              {statsQuery.data?.total ?? 0}
            </div>
            <div className="mt-1 text-xs text-muted">All reports by you</div>
          </Card>
        </div>
      </div>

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
          <div className="mt-5 border-t border-subtle pt-4">
            <div className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
              Recent Requests
            </div>
            <div className="overflow-x-auto rounded-lg border border-subtle">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold text-muted">
                  <tr>
                    <th className="px-3.5 py-2.5">Requested</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Note</th>
                    <th className="px-3.5 py-2.5">Handled By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70">
                  {resetHistoryQuery.data!.items.map((r) => (
                    <tr key={r.id} className="hover:bg-surface-alt/50">
                      <td className="px-3.5 py-2.5 text-xs text-muted tabular-nums">
                        {new Date(r.requestedAt).toLocaleString()}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge
                          dot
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
                      <td className="px-3.5 py-2.5 text-ink">{r.note ?? "-"}</td>
                      <td className="px-3.5 py-2.5 text-muted">{r.handledByName ?? "Pending"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
