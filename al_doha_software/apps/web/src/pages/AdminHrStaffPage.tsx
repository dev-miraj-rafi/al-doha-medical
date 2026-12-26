import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Briefcase, Pencil, Trash2, UserCheck, UserPlus, Users } from "lucide-react";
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

  const [fullName, setFullName] = useState("");
  const [designation, setDesignation] = useState("");
  const [baseSalary, setBaseSalary] = useState("");
  const [joiningDate, setJoiningDate] = useState(todayIso());
  const [phone, setPhone] = useState("");
  const [zkId, setZkId] = useState("");
  const [adding, setAdding] = useState(false);

  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [salaryTarget, setSalaryTarget] = useState<StaffRow | null>(null);
  const [newSalary, setNewSalary] = useState("");
  const [newSalaryDate, setNewSalaryDate] = useState(todayIso());

  const staffQ = useQuery({
    queryKey: ["hr", "employees", "admin"],
    queryFn: () => apiFetch<{ employees: StaffRow[] }>("/api/hr/employees"),
  });

  const employees = staffQ.data?.employees ?? [];
  const activeStaff = employees.filter((e) => e.employmentStatus === "ACTIVE");
  const totalMonthlyPayroll = activeStaff.reduce(
    (sum, e) => sum + Number(e.activeSalary?.baseSalary ?? 0),
    0
  );

  async function refresh() {
    await Promise.all([qc.invalidateQueries({ queryKey: ["hr"] })]);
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
    <div className="space-y-6">
      <div>
        <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
          HR Staff &amp; Salaries
        </h1>
        <p className="mt-1 text-[13px] text-slate-400">
          Add or deactivate clinic employees, bind ZKTeco attendance IDs, and manage monthly salary
          structures.
        </p>
      </div>

      {/* Top Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-[#0c2638] via-[#0e1e34] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Monthly Payroll
              </div>
              <div className="mt-2 font-mono text-[24px] font-bold text-white tabular-nums">
                {fmtMoney(totalMonthlyPayroll)}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/15 text-cyan-300">
              <Briefcase className="h-4 w-4" />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#0a2c26] via-[#0d2224] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Active Staff
              </div>
              <div className="mt-2 font-mono text-[24px] font-bold text-white tabular-nums">
                {activeStaff.length}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/15 text-emerald-300">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-[#191d42] via-[#131a35] to-[#0f172a] p-5 shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Total Registered
              </div>
              <div className="mt-2 font-mono text-[24px] font-bold text-white tabular-nums">
                {employees.length}
              </div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/25 bg-indigo-500/15 text-indigo-300">
              <Users className="h-4 w-4" />
            </div>
          </div>
        </div>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <Card title="Add New Staff Member">
        <form onSubmit={handleAdd} className="grid gap-3.5 md:grid-cols-3">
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
            onWheel={(e) => e.currentTarget.blur()}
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
          <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Input label="ZKTeco User ID" value={zkId} onChange={(e) => setZkId(e.target.value)} />
          <div className="flex justify-end md:col-span-3">
            <Button type="submit" disabled={adding}>
              <UserPlus className="h-4 w-4" />
              {adding ? "Adding..." : "Add Staff"}
            </Button>
          </div>
        </form>
      </Card>

      <Card
        title="Registered Employees"
        actions={<Badge tone="neutral">{employees.length} Staff</Badge>}
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3 text-right">Monthly Salary</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {employees.map((row) => (
                <tr key={row.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3 font-mono text-xs text-slate-400">{row.employeeCode}</td>
                  <td className="px-4 py-3 font-semibold text-ink">{row.fullName}</td>
                  <td className="px-4 py-3 text-muted">{row.designation}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-cyan-300 tabular-nums">
                    {fmtMoney(row.activeSalary?.baseSalary ?? 0)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge dot tone={row.employmentStatus === "ACTIVE" ? "success" : "danger"}>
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
                        aria-label={`Edit ${row.fullName}`}
                        onClick={() => setEditing({ ...row })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        aria-label={`Remove ${row.fullName}`}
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

      <Modal open={Boolean(editing)} title="Edit Staff" onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={handleSaveEdit} className="space-y-3.5">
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
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(salaryTarget)}
        title={`Change Salary — ${salaryTarget?.fullName ?? ""}`}
        onClose={() => setSalaryTarget(null)}
      >
        {salaryTarget && (
          <form onSubmit={handleChangeSalary} className="space-y-3.5">
            <Input
              label="New Monthly Salary"
              type="number"
              min="0"
              step="any"
              value={newSalary}
              onWheel={(e) => e.currentTarget.blur()}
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
            <div className="flex justify-end gap-2 pt-1">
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
