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
  const [roleCode, setRoleCode] = useState<RoleCode>("RECEPTION_OPERATOR");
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
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-ink">Users &amp; Password Resets</h1>
        <Button onClick={() => setCreateOpen(true)}>Create Staff Account</Button>
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      <Card title="System Users">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle text-xs text-muted">
              <tr>
                <th className="py-2 pr-4">Username</th>
                <th className="py-2 pr-4">Full Name</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {(usersQuery.data?.items ?? []).map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 font-medium">{u.username}</td>
                  <td className="py-2.5 pr-4">{u.fullName}</td>
                  <td className="py-2.5 pr-4">{u.roleName}</td>
                  <td className="py-2.5 pr-4">
                    <Badge tone={u.status === "ACTIVE" ? "success" : "danger"}>{u.status}</Badge>
                  </td>
                  <td className="flex gap-2 py-2.5">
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Password Reset Requests">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle text-xs text-muted">
              <tr>
                <th className="py-2 pr-4">User</th>
                <th className="py-2 pr-4">Note</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Requested</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {(resetsQuery.data?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-4 font-medium">{r.username}</td>
                  <td className="py-2.5 pr-4 text-muted">{r.note ?? "—"}</td>
                  <td className="py-2.5 pr-4">
                    <Badge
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
                  <td className="py-2.5 pr-4 text-xs text-muted">
                    {new Date(r.requestedAt).toLocaleString()}
                  </td>
                  <td className="flex gap-2 py-2.5">
                    {r.status === "PENDING" && (
                      <>
                        <Button
                          size="sm"
                          onClick={() =>
                            setResetTarget({ id: r.userId, username: r.username })
                          }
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
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={createOpen} title="Create User" onClose={() => setCreateOpen(false)}>
        <form onSubmit={onCreateSubmit} className="space-y-3">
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
            label="Password (14+ mixed chars for Super Admin, 8+ for staff)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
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
        <form onSubmit={onResetSubmit} className="space-y-3">
          <Input
            label="New Password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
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
