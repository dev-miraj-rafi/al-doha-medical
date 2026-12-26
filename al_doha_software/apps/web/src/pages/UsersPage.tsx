import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ROLE_CODES, ROLE_DISPLAY_NAMES, type RoleCode } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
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

export function UsersPage() {
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string } | null>(null);

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [roleCode, setRoleCode] = useState<RoleCode>("IT_EXECUTIVE");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => apiFetch<{ items: UserRow[] }>("/api/users"),
  });

  const resetsQuery = useQuery({
    queryKey: ["password-reset-requests"],
    queryFn: () => apiFetch<{ items: ResetReqRow[] }>("/api/users/password-reset-requests"),
  });

  const createUser = useMutation({
    mutationFn: () =>
      apiFetch("/api/users", {
        method: "POST",
        body: JSON.stringify({ username, fullName, roleCode, password }),
      }),
    onSuccess: () => {
      setErr(null);
      setCreateOpen(false);
      setUsername("");
      setFullName("");
      setPassword("");
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const toggleStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "DISABLED" }) =>
      apiFetch(`/api/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      setErr(null);
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const resetPwd = useMutation({
    mutationFn: () =>
      apiFetch(`/api/users/${resetTarget!.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      }),
    onSuccess: () => {
      setErr(null);
      setResetTarget(null);
      setNewPassword("");
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["password-reset-requests"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const rejectReset = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/users/password-reset-requests/${id}/reject`, { method: "PATCH" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["password-reset-requests"] }),
  });

  function onCreateSubmit(e: FormEvent) {
    e.preventDefault();
    createUser.mutate();
  }

  function onResetSubmit(e: FormEvent) {
    e.preventDefault();
    resetPwd.mutate();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
            Users &amp; Password Resets
          </h1>
          <p className="mt-0.5 text-[13px] text-muted">
            Provision staff accounts, toggle active status, and approve password reset requests.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>Create User Account</Button>
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      <Card title="System Users" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">Username</th>
                <th className="px-4 py-2.5">Full Name</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(usersQuery.data?.items ?? []).map((u) => (
                <tr key={u.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                    {u.username}
                  </td>
                  <td className="px-4 py-3 font-medium text-ink">{u.fullName}</td>
                  <td className="px-4 py-3">
                    <Badge tone="info">{u.roleName}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge dot tone={u.status === "ACTIVE" ? "success" : "danger"}>
                      {u.status}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          toggleStatus.mutate({
                            id: u.id,
                            status: u.status === "ACTIVE" ? "DISABLED" : "ACTIVE",
                          })
                        }
                      >
                        {u.status === "ACTIVE" ? "Disable" : "Enable"}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setResetTarget({ id: u.id, username: u.username })}
                      >
                        Reset Password
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Password Reset Requests" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">User</th>
                <th className="px-4 py-2.5">Note</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Requested</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(resetsQuery.data?.items ?? []).map((r) => (
                <tr key={r.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                    {r.username}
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
              {(resetsQuery.data?.items ?? []).length === 0 && (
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

      <Modal open={createOpen} title="Create User" onClose={() => setCreateOpen(false)}>
        <form onSubmit={onCreateSubmit} className="space-y-3.5">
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
          <Input
            label="Password (14+ mixed chars for Super Admin, 8+ for others)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createUser.isPending}>
              Save User
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        title={`Reset Password: ${resetTarget?.username ?? ""}`}
        onClose={() => setResetTarget(null)}
      >
        <form onSubmit={onResetSubmit} className="space-y-3.5">
          <Input
            label="New Password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={resetPwd.isPending}>
              Confirm Reset
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
