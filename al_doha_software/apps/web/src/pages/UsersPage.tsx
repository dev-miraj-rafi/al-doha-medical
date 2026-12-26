import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { ROLE_CODES, ROLE_DISPLAY_NAMES, type RoleCode } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal, Select } from "../components/ui/Primitives";

interface UserRow {
  id: string;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  status: "ACTIVE" | "DISABLED";
  failedLoginCount: number;
  lockedUntil: string | null;
  hasStoredPassword?: boolean;
  createdAt?: string;
}

interface ResetReqRow {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  status: "PENDING" | "COMPLETED" | "REJECTED";
  note: string | null;
  requestedAt: string;
}

function roleTone(code: RoleCode): "info" | "warning" | "neutral" {
  if (code === "SUPER_ADMIN") return "info";
  if (code === "MANAGEMENT") return "warning";
  return "neutral";
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [roleCode, setRoleCode] = useState<RoleCode>("IT_EXECUTIVE");
  const [password, setPassword] = useState("");
  const [showCreatePwd, setShowCreatePwd] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [showResetPwd, setShowResetPwd] = useState(false);

  // Revealed vault passwords per user id (kept in memory only)
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string | null>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => apiFetch<{ items: UserRow[] }>("/api/users"),
  });

  const resetsQuery = useQuery({
    queryKey: ["password-reset-requests"],
    queryFn: () => apiFetch<{ items: ResetReqRow[] }>("/api/users/password-reset-requests"),
  });

  const users = usersQuery.data?.items ?? [];
  const resets = resetsQuery.data?.items ?? [];
  const activeCount = users.filter((u) => u.status === "ACTIVE").length;
  const pendingResetsCount = resets.filter((r) => r.status === "PENDING").length;

  const createUser = useMutation({
    mutationFn: () =>
      apiFetch("/api/users", {
        method: "POST",
        body: JSON.stringify({ username, fullName, roleCode, password }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: `User "@${username}" created and vaulted.` });
      setCreateOpen(false);
      setUsername("");
      setFullName("");
      setPassword("");
      setShowCreatePwd(false);
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const toggleStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "DISABLED" }) =>
      apiFetch(`/api/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "User status updated." });
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const resetPwd = useMutation({
    mutationFn: () =>
      apiFetch(`/api/users/${resetTarget!.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      }),
    onSuccess: () => {
      const targetId = resetTarget!.id;
      const targetUsername = resetTarget!.username;
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setFeedback({
        tone: "success",
        message: `Password reset for @${targetUsername} and stored in vault.`,
      });
      setResetTarget(null);
      setNewPassword("");
      setShowResetPwd(false);
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["password-reset-requests"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const deleteUserMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/users/${id}`, { method: "DELETE" }),
    onSuccess: (_data, deletedId) => {
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[deletedId];
        return next;
      });
      setFeedback({
        tone: "success",
        message: `User "@${deleteTarget?.username ?? ""}" permanently deleted.`,
      });
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["password-reset-requests"] });
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e: Error) => {
      setDeleteTarget(null);
      setFeedback({ tone: "danger", message: e.message });
    },
  });

  const rejectReset = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/users/password-reset-requests/${id}/reject`, { method: "PATCH" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["password-reset-requests"] }),
  });

  async function handleToggleReveal(u: UserRow) {
    if (u.id in revealedPasswords) {
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      return;
    }

    setRevealingId(u.id);
    try {
      const res = await apiFetch<{ id: string; username: string; password: string | null }>(
        `/api/users/${u.id}/reveal-password`,
        { method: "POST" }
      );
      setRevealedPasswords((prev) => ({ ...prev, [u.id]: res.password }));
    } catch (e) {
      setFeedback({
        tone: "danger",
        message: e instanceof Error ? e.message : "Unable to reveal password",
      });
    } finally {
      setRevealingId(null);
    }
  }

  async function handleCopyPassword(userId: string, pwd: string) {
    try {
      await navigator.clipboard.writeText(pwd);
      setCopiedId(userId);
      setTimeout(() => setCopiedId((cur) => (cur === userId ? null : cur)), 1800);
    } catch {
      setFeedback({ tone: "danger", message: "Clipboard copy blocked by browser." });
    }
  }

  function onCreateSubmit(e: FormEvent) {
    e.preventDefault();
    createUser.mutate();
  }

  function onResetSubmit(e: FormEvent) {
    e.preventDefault();
    resetPwd.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
            Users &amp; Password Vault
          </h1>
          <p className="mt-1 text-[13px] text-slate-400">
            Provision staff accounts, inspect vaulted credentials, handle password resets, or remove
            users.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" /> Create User Account
        </Button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-[#0c2638] via-[#0e1e34] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Total Accounts
              </div>
              <div className="mt-2 font-mono text-[26px] font-bold text-white tabular-nums">
                {users.length}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/15 text-cyan-300">
              <Users className="h-4 w-4" />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#0a2c26] via-[#0d2224] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Active Users
              </div>
              <div className="mt-2 font-mono text-[26px] font-bold text-white tabular-nums">
                {activeCount}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/15 text-emerald-300">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#2d210b] via-[#1f1a18] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Pending Resets
              </div>
              <div className="mt-2 font-mono text-[26px] font-bold text-white tabular-nums">
                {pendingResetsCount}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/15 text-amber-300">
              <KeyRound className="h-4 w-4" />
            </div>
          </div>
        </div>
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

      <Card
        title="System Users"
        actions={<Badge tone="neutral">{users.length} Users</Badge>}
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Password</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {users.map((u) => {
                const isSelf = currentUser?.id === u.id;
                const isRevealed = u.id in revealedPasswords;
                const revealedValue = revealedPasswords[u.id];
                const isLocked = Boolean(u.lockedUntil && new Date(u.lockedUntil) > new Date());

                return (
                  <tr key={u.id} className="hover:bg-surface-alt/50">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">{u.fullName}</span>
                        {isSelf && <Badge tone="info">You</Badge>}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-cyan-300">@{u.username}</div>
                    </td>

                    <td className="px-4 py-3.5">
                      <Badge tone={roleTone(u.roleCode)}>{u.roleName}</Badge>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge dot tone={u.status === "ACTIVE" ? "success" : "danger"}>
                          {u.status}
                        </Badge>
                        {isLocked && (
                          <Badge tone="danger">
                            <Lock className="h-3 w-3" /> Locked
                          </Badge>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      {u.hasStoredPassword || isRevealed ? (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1">
                          <span className="font-mono text-xs text-slate-100">
                            {isRevealed ? (revealedValue ?? "Not stored") : "••••••••••"}
                          </span>
                          <button
                            type="button"
                            disabled={revealingId === u.id}
                            onClick={() => void handleToggleReveal(u)}
                            aria-label={isRevealed ? "Hide password" : "Show password"}
                            title={isRevealed ? "Hide password" : "Reveal password (audited)"}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-800 hover:text-cyan-300"
                          >
                            {isRevealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {isRevealed && revealedValue && (
                            <button
                              type="button"
                              onClick={() => void handleCopyPassword(u.id, revealedValue)}
                              aria-label="Copy password"
                              title="Copy password"
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-800 hover:text-emerald-300"
                            >
                              {copiedId === u.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setResetTarget({ id: u.id, username: u.username })}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/20"
                        >
                          <KeyRound className="h-3 w-3" /> Reset to store
                        </button>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setResetTarget({ id: u.id, username: u.username })}
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Reset
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isSelf || toggleStatus.isPending}
                          onClick={() =>
                            toggleStatus.mutate({
                              id: u.id,
                              status: u.status === "ACTIVE" ? "DISABLED" : "ACTIVE",
                            })
                          }
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {u.status === "ACTIVE" ? "Disable" : "Enable"}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isSelf}
                          title={isSelf ? "Cannot delete your own active account" : "Delete user"}
                          aria-label={`Delete ${u.username}`}
                          onClick={() => setDeleteTarget(u)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Password Reset Requests"
        actions={
          <Badge tone={pendingResetsCount > 0 ? "warning" : "neutral"}>
            {pendingResetsCount} Pending
          </Badge>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Note</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Requested</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {resets.map((r) => (
                <tr key={r.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-ink">{r.fullName}</div>
                    <div className="font-mono text-xs text-cyan-300">@{r.username}</div>
                  </td>
                  <td className="px-4 py-3 text-muted">{r.note ?? "—"}</td>
                  <td className="px-4 py-3">
                    <Badge
                      dot
                      tone={
                        r.status === "PENDING"
                          ? "warning"
                          : r.status === "COMPLETED"
                            ? "success"
                            : "danger"
                      }
                    >
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted tabular-nums">
                    {new Date(r.requestedAt).toLocaleString()}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {r.status === "PENDING" && (
                      <div className="inline-flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => setResetTarget({ id: r.userId, username: r.username })}
                        >
                          Set Password
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => rejectReset.mutate(r.id)}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {resets.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted">
                    No password reset requests recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Create User Modal */}
      <Modal open={createOpen} title="Create User Account" onClose={() => setCreateOpen(false)}>
        <form onSubmit={onCreateSubmit} className="space-y-4">
          <Input
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <Input
            label="Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Select
            label="Role"
            value={roleCode}
            onChange={(e) => setRoleCode(e.target.value as RoleCode)}
          >
            {ROLE_CODES.map((c) => (
              <option key={c} value={c}>
                {ROLE_DISPLAY_NAMES[c]}
              </option>
            ))}
          </Select>
          <div className="relative">
            <Input
              label={
                roleCode === "SUPER_ADMIN"
                  ? "Password (14+ chars, upper/lower/digit/symbol)"
                  : "Password (8+ characters)"
              }
              type={showCreatePwd ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowCreatePwd((v) => !v)}
              aria-label={showCreatePwd ? "Hide password" : "Show password"}
              className="absolute bottom-2 right-2.5 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:text-cyan-300"
            >
              {showCreatePwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createUser.isPending}>
              {createUser.isPending ? "Saving..." : "Save User"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={`Reset Password — @${resetTarget?.username ?? ""}`}
        onClose={() => {
          setResetTarget(null);
          setNewPassword("");
          setShowResetPwd(false);
        }}
      >
        <form onSubmit={onResetSubmit} className="space-y-4">
          <div className="relative">
            <Input
              label="New Password"
              type={showResetPwd ? "text" : "password"}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowResetPwd((v) => !v)}
              aria-label={showResetPwd ? "Hide password" : "Show password"}
              className="absolute bottom-2 right-2.5 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:text-cyan-300"
            >
              {showResetPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="text-xs text-muted">
            Updates login credentials immediately, revokes active sessions, and saves an encrypted
            copy in the Super Admin vault.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setResetTarget(null);
                setNewPassword("");
                setShowResetPwd(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={resetPwd.isPending}>
              {resetPwd.isPending ? "Updating..." : "Confirm Reset"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete User Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete User Account"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-sm text-rose-200">
              Permanently delete{" "}
              <span className="font-semibold text-white">{deleteTarget.fullName}</span> (
              <span className="font-mono text-rose-300">@{deleteTarget.username}</span>)?
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Their login account and active sessions will be removed immediately. All historical
              medical reports, accounts transactions, HR records, and audit logs remain preserved.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleteUserMut.isPending}
                onClick={() => deleteUserMut.mutate(deleteTarget.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleteUserMut.isPending ? "Deleting..." : "Delete Permanently"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
