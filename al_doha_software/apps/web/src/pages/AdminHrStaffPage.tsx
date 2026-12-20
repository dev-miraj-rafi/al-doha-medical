import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Pencil, Trash2, UserPlus } from "lucide-react";
import { apiFetch } from "../lib/api";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

interface StaffRow {
  id: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  phone: string | null;
  joiningDate: string;
  employmentStatus: "ACTIVE" | "INACTIVE" | "TERMINATED";
  zkDeviceUserId: string | null;
  activeSalary: { baseSalary: number; effectiveFrom: string } | null;
}

function fmtMoney(n: number): string {
  return `৳ ${Number(n || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function todayIso(): string {
  return new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function AdminHrStaffPage() {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Add Employee form
  const [fullName, setFullName] = useState("");
  const [designation, setDesignation] = useState("");
  const [baseSalary, setBaseSalary] = useState("");
  const [joiningDate, setJoiningDate] = useState(todayIso());
  const [phone, setPhone] = useState("");
  const [zkId, setZkId] = useState("");
  const [adding, setAdding] = useState(false);

  // Edit / Change Salary modals
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [salaryTarget, setSalaryTarget] = useState<StaffRow | null>(null);
  const [newSalary, setNewSalary] = useState("");
  const [newSalaryDate, setNewSalaryDate] = useState(todayIso());

  const staffQ = useQuery({
    queryKey: ["hr", "employees", "admin"],
    queryFn: () => apiFetch<{ employees: StaffRow[] }>("/api/hr/employees"),
  });

  async function refresh() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["hr"] }),
    ]);
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setAdding(true);
    try {
      await apiFetch("/api/hr/employees", {
        method: "POST",
        body: JSON.stringify({
          fullName: fullName.trim(),
          designation: designation.trim(),
          joiningDate,
          phone: phone.trim() || undefined,
          zkDeviceUserId: zkId.trim() || undefined,
          baseSalary: baseSalary ? Number(baseSalary) : undefined,
        }),
      });
      setFullName("");
      setDesignation("");
      setBaseSalary("");
      setPhone("");
      setZkId("");
      await refresh();
      setNotice({ tone: "success", text: "Staff member added." });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Failed to add staff",
      });
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/hr/employees/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          fullName: editing.fullName,
          designation: editing.designation,
          phone: editing.phone,
          joiningDate: editing.joiningDate,
          employmentStatus: editing.employmentStatus,
          zkDeviceUserId: editing.zkDeviceUserId,
        }),
      });
      setEditing(null);
      await refresh();
      setNotice({ tone: "success", text: "Staff updated." });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Failed to update staff",
      });
    }
  }

  async function handleChangeSalary(e: FormEvent) {
    e.preventDefault();
    if (!salaryTarget) return;
    try {
      await apiFetch(`/api/hr/employees/${salaryTarget.id}/salary-structures`, {
        method: "POST",
        body: JSON.stringify({
          baseSalary: Number(newSalary),
          allowances: [],
          effectiveFrom: newSalaryDate,
        }),
      });
      setSalaryTarget(null);
      setNewSalary("");
      await refresh();
      setNotice({ tone: "success", text: "Monthly salary updated." });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Failed to update salary",
      });
    }
  }

  async function handleRemove(row: StaffRow) {
    if (!window.confirm(`Remove / deactivate ${row.fullName}?`)) return;
    try {
      await apiFetch(`/api/hr/employees/${row.id}`, { method: "DELETE" });
      await refresh();
      setNotice({ tone: "success", text: `${row.fullName} removed / deactivated.` });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Failed to remove staff",
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold text-ink">HR Staff &amp; Salaries</h1>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <Card>
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
          <UserPlus className="h-4 w-4 text-accent" />
          Add New Staff Member
        </div>
        <form onSubmit={handleAdd} className="grid gap-3 md:grid-cols-3">
          <Input
            label="Full Name *"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label="Role / Designation *"
            value={designation}
            onChange={(e) => setDesignation(e.target.value)}
            required
          />
          <Input
            label="Monthly Salary *"
            type="number"
            min="0"
            step="any"
            value={baseSalary}
            onChange={(e) => setBaseSalary(e.target.value)}
            required
          />
          <Input
            label="Joining Date *"
            type="date"
            value={joiningDate}
            onChange={(e) => setJoiningDate(e.target.value)}
            required
          />
          <Input
            label="Phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Input
            label="ZKTeco User ID"
            value={zkId}
            onChange={(e) => setZkId(e.target.value)}
          />
          <div className="md:col-span-3 flex justify-end">
            <Button type="submit" disabled={adding}>
              {adding ? "Adding..." : "Add Staff"}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3 text-right">Monthly Salary</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {(staffQ.data?.employees ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3 font-mono text-xs text-muted">{row.employeeCode}</td>
                  <td className="px-4 py-3 font-medium text-ink">{row.fullName}</td>
                  <td className="px-4 py-3 text-muted">{row.designation}</td>
                  <td className="px-4 py-3 text-right font-semibold text-ink">
                    {fmtMoney(row.activeSalary?.baseSalary ?? 0)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={row.employmentStatus === "ACTIVE" ? "success" : "danger"}>
                      {row.employmentStatus}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSalaryTarget(row);
                          setNewSalary(String(row.activeSalary?.baseSalary ?? ""));
                        }}
                      >
                        <Banknote className="h-3.5 w-3.5" />
                        Salary
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setEditing({ ...row })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void handleRemove(row)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Edit Staff Modal */}
      <Modal open={Boolean(editing)} title="Edit Staff" onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <Input
              label="Full Name"
              value={editing.fullName}
              onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
              required
            />
            <Input
              label="Role / Designation"
              value={editing.designation}
              onChange={(e) => setEditing({ ...editing, designation: e.target.value })}
              required
            />
            <Input
              label="Phone"
              value={editing.phone ?? ""}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
            />
            <Input
              label="Joining Date"
              type="date"
              value={editing.joiningDate}
              onChange={(e) => setEditing({ ...editing, joiningDate: e.target.value })}
              required
            />
            <Input
              label="ZKTeco User ID"
              value={editing.zkDeviceUserId ?? ""}
              onChange={(e) => setEditing({ ...editing, zkDeviceUserId: e.target.value })}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Change Salary Modal */}
      <Modal
        open={Boolean(salaryTarget)}
        title={`Change Salary — ${salaryTarget?.fullName ?? ""}`}
        onClose={() => setSalaryTarget(null)}
      >
        {salaryTarget && (
          <form onSubmit={handleChangeSalary} className="space-y-3">
            <Input
              label="New Monthly Salary"
              type="number"
              min="0"
              step="any"
              value={newSalary}
              onChange={(e) => setNewSalary(e.target.value)}
              required
            />
            <Input
              label="Effective From"
              type="date"
              value={newSalaryDate}
              onChange={(e) => setNewSalaryDate(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setSalaryTarget(null)}>
                Cancel
              </Button>
              <Button type="submit">Update Salary</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
