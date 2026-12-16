import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ThemePreference } from "@aldoha/shared";
import { KeyRound } from "lucide-react";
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

export function ProfilePage() {
  const { user, setTheme } = useAuth();
  const qc = useQueryClient();
  const [resetNote, setResetNote] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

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

  const themes: Array<{
    id: ThemePreference;
    title: string;
    desc: string;
    swatches: [string, string, string];
  }> = [
    {
      id: "THEME_TEAL",
      title: "Clinical Teal",
      desc: "Deep medical teal sidebar with cool daylight diagnostic surfaces.",
      swatches: ["#0F3D3E", "#F4F8F8", "#0D9488"],
    },
    {
      id: "THEME_BLUE",
      title: "MedCore Blue",
      desc: "Crisp clinical navy sidebar with modern EHR blue highlights.",
      swatches: ["#13294B", "#F4F7FB", "#2563EB"],
    },
    {
      id: "THEME_SAGE",
      title: "Soft Sage Ivory",
      desc: "Forest sage accents with warm ivory paper tone for low glare.",
      swatches: ["#1E3A2F", "#F7F8F5", "#15803D"],
    },
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-lg font-bold text-ink">Profile &amp; Settings</h1>
        <p className="text-xs text-muted">
          Personal account details, medical software color theme, and Super Admin password reset
          requests.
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
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <dt className="text-muted">Username</dt>
          <dd className="font-medium text-ink">{user.username}</dd>
          <dt className="text-muted">Full Name</dt>
          <dd className="font-medium text-ink">{user.fullName}</dd>
          <dt className="text-muted">Role</dt>
          <dd>
            <Badge tone="neutral">{user.roleName}</Badge>
          </dd>
          <dt className="text-muted">Account Status</dt>
          <dd>
            <Badge tone="success">ACTIVE</Badge>
          </dd>
        </dl>
      </Card>

      <Card title="Personal Medical UI Theme (3 Daylight Themes)">
        <div className="grid gap-3 sm:grid-cols-3">
          {themes.map((t) => {
            const active = user.themePreference === t.id;
            return (
              <div
                key={t.id}
                className={`flex flex-col justify-between rounded-lg border p-3 ${
                  active ? "border-accent bg-surface-alt" : "border-subtle bg-surface"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-semibold text-ink">{t.title}</span>
                    {active && <Badge tone="success">Active</Badge>}
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    {t.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="inline-block h-4 w-4 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted">{t.desc}</p>
                </div>
                <Button
                  size="sm"
                  variant={active ? "secondary" : "primary"}
                  className="mt-3 w-full"
                  disabled={active}
                  onClick={() => void setTheme(t.id)}
                >
                  {active ? "Selected" : "Apply Theme"}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Password Reset Request (Requires Super Admin Approval)">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submitResetMut.mutate();
          }}
        >
          <div className="flex-1 min-w-[220px]">
            <Input
              label="Reason / Note (Optional)"
              value={resetNote}
              onChange={(e) => setResetNote(e.target.value)}
              placeholder="e.g. Requesting scheduled password update"
            />
          </div>
          <Button type="submit" disabled={submitResetMut.isPending}>
            <KeyRound className="h-3.5 w-3.5" /> Submit Reset Request
          </Button>
        </form>

        {(resetHistoryQuery.data?.items ?? []).length > 0 && (
          <div className="mt-4 overflow-x-auto border-t border-subtle pt-3">
            <div className="mb-2 text-xs font-semibold text-muted">My Recent Requests</div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-subtle text-muted">
                <tr>
                  <th className="py-1.5">Requested</th>
                  <th className="py-1.5">Status</th>
                  <th className="py-1.5">Note</th>
                  <th className="py-1.5">Handled By</th>
                </tr>
              </thead>
              <tbody>
                {resetHistoryQuery.data!.items.map((r) => (
                  <tr key={r.id} className="border-b border-subtle/40">
                    <td className="py-1.5">{new Date(r.requestedAt).toLocaleString()}</td>
                    <td className="py-1.5">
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
                    <td className="py-1.5 text-muted">{r.note ?? "-"}</td>
                    <td className="py-1.5 text-muted">{r.handledByName ?? "Pending"}</td>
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
