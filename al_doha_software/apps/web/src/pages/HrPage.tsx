import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import {
  Banknote,
  CalendarCheck,
  CheckCircle2,
  Pencil,
  Settings,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

interface HrCardItem {
  id: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  joiningDate: string;
  phone: string | null;
  salary: number;
  todayStatus: "PRESENT" | "ABSENT";
  openAdvanceBalance: number;
}

interface HrCardsResponse {
  todayDhaka: string;
  currentMonth: string;
  monthlyTotalSalary: number;
  activeCount: number;
  presentTodayCount: number;
  cards: HrCardItem[];
}

interface AdvanceItem {
  id: string;
  advanceDate: string;
  principalAmount: number;
  remainingBalance: number;
  status: string;
  notes: string | null;
  hasRepayments: boolean;
}

interface SalaryMonthItem {
  year: number;
  month: number;
  label: string;
  paid: boolean;
  paymentId: string | null;
  paidDate: string | null;
  baseSalary: number;
  advanceDeducted: number;
  netPayable?: number;
  netPaid?: number;
}

interface HrEmployeeDetailResponse {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    phone: string | null;
    joiningDate: string;
  };
  todayDhaka: string;
  todayStatus: "PRESENT" | "ABSENT";
  salary: number;
  attendance: {
    thisMonth: { presentDays: number; totalDays: number; percentage: number };
    overall: { presentDays: number; totalDays: number; percentage: number };
  };
  openAdvanceBalance: number;
  advances: AdvanceItem[];
  salaryMonths: SalaryMonthItem[];
}

const CARD_PALETTES = [
  { bar: "bg-sky-600", avatar: "bg-sky-100 text-sky-800 border-sky-200" },
  { bar: "bg-teal-600", avatar: "bg-teal-100 text-teal-800 border-teal-200" },
  { bar: "bg-indigo-600", avatar: "bg-indigo-100 text-indigo-800 border-indigo-200" },
  { bar: "bg-emerald-600", avatar: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  { bar: "bg-blue-600", avatar: "bg-blue-100 text-blue-800 border-blue-200" },
  { bar: "bg-violet-600", avatar: "bg-violet-100 text-violet-800 border-violet-200" },
];

function fmtMoney(n: number): string {
  return `৳ ${Number(n || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function HrPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.HR_MANAGE);
  const isSuperAdmin = hasPermission(PERMISSIONS.SETTINGS_MANAGE);

  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Give Advance inline form
  const [advDate, setAdvDate] = useState("");
  const [advAmount, setAdvAmount] = useState("");
  const [advNote, setAdvNote] = useState("");
  const [advSaving, setAdvSaving] = useState(false);

  // Edit Advance modal
  const [editingAdv, setEditingAdv] = useState<AdvanceItem | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const cardsQ = useQuery({
    queryKey: ["hr", "cards"],
    queryFn: () => apiFetch<HrCardsResponse>("/api/hr/cards"),
  });

  const detailQ = useQuery({
    queryKey: ["hr", "detail", selectedEmpId],
    enabled: Boolean(selectedEmpId),
    queryFn: () =>
      apiFetch<HrEmployeeDetailResponse>(`/api/hr/employees/${selectedEmpId}/detail`),
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["hr"] }),
      qc.invalidateQueries({ queryKey: ["accounts"] }),
    ]);
  }

  async function handleToggleTodayAttendance() {
    if (!detailQ.data || !canManage) return;
    const nextStatus = detailQ.data.todayStatus === "PRESENT" ? "ABSENT" : "PRESENT";
    setBusyKey("att");
    setNotice(null);
    try {
      await apiFetch("/api/hr/attendance/mark", {
        method: "POST",
        body: JSON.stringify({
          employeeId: detailQ.data.employee.id,
          workDate: detailQ.data.todayDhaka,
          status: nextStatus,
          reason: "Updated from HR employee card",
        }),
      });
      await refreshAll();
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Failed to update attendance",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleGiveAdvance(e: FormEvent) {
    e.preventDefault();
    if (!selectedEmpId) return;
    setNotice(null);
    const amt = Number(advAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setNotice({ tone: "danger", text: "Enter a positive advance amount." });
      return;
    }
    setAdvSaving(true);
    try {
      await apiFetch("/api/hr/advances", {
        method: "POST",
        body: JSON.stringify({
          employeeId: selectedEmpId,
          advanceDate: advDate || detailQ.data?.todayDhaka || undefined,
          principalAmount: amt,
          notes: advNote.trim() || undefined,
        }),
      });
      setAdvAmount("");
      setAdvNote("");
      await refreshAll();
      setNotice({
        tone: "success",
        text: "Advance given and added to Accounts Expenses automatically.",
      });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Could not give advance",
      });
    } finally {
      setAdvSaving(false);
    }
  }

  async function handleSaveEditAdvance(e: FormEvent) {
    e.preventDefault();
    if (!editingAdv) return;
    const amt = Number(editingAdv.principalAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setNotice({ tone: "danger", text: "Advance amount must be positive." });
      return;
    }
    try {
      await apiFetch(`/api/hr/advances/${editingAdv.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          advanceDate: editingAdv.advanceDate,
          principalAmount: amt,
          notes: editingAdv.notes ?? null,
        }),
      });
      setEditingAdv(null);
      await refreshAll();
      setNotice({ tone: "success", text: "Advance updated and Accounts synced." });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Update failed",
      });
    }
  }

  async function handleDeleteAdvance(advId: string) {
    if (!window.confirm("Delete this advance? It will also be removed from Accounts Expenses.")) {
      return;
    }
    try {
      await apiFetch(`/api/hr/advances/${advId}`, { method: "DELETE" });
      await refreshAll();
      setNotice({ tone: "success", text: "Advance deleted and Accounts recalculated." });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Delete failed",
      });
    }
  }

  async function handleGiveSalary(m: SalaryMonthItem) {
    if (!selectedEmpId) return;
    if (
      !window.confirm(
        `Give ${m.label} salary?\nBase: ${fmtMoney(m.baseSalary)}\nAdvance Deduction: ${fmtMoney(m.advanceDeducted)}\nNet Cash Paid: ${fmtMoney(m.netPayable ?? m.baseSalary)}`
      )
    ) {
      return;
    }
    setBusyKey(`sal-${m.year}-${m.month}`);
    setNotice(null);
    try {
      await apiFetch(`/api/hr/employees/${selectedEmpId}/give-salary`, {
        method: "POST",
        body: JSON.stringify({ year: m.year, month: m.month }),
      });
      await refreshAll();
      setNotice({
        tone: "success",
        text: `${m.label} salary paid and added to Accounts Expenses automatically.`,
      });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Could not pay salary",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteSalaryPayment(paymentId: string, label: string) {
    if (
      !window.confirm(
        `Delete ${label} salary payout? Deducted advances will be restored and Accounts Expense removed.`
      )
    ) {
      return;
    }
    setBusyKey(`del-${paymentId}`);
    setNotice(null);
    try {
      await apiFetch(`/api/hr/salary-payments/${paymentId}`, { method: "DELETE" });
      await refreshAll();
      setNotice({
        tone: "success",
        text: `${label} salary deleted. Advances & Accounts recalculated.`,
      });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof Error ? err.message : "Delete failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  const summary = cardsQ.data;
  const detail = detailQ.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">HR &amp; Staff</h1>
          <div className="text-xs text-muted">
            Dhaka Date: <strong className="text-ink">{summary?.todayDhaka ?? "..."}</strong>
          </div>
        </div>
        {isSuperAdmin && (
          <Link to="/admin-control/hr">
            <Button variant="secondary" size="sm">
              <Settings className="h-4 w-4" />
              Manage Staff &amp; Salaries
            </Button>
          </Link>
        )}
      </div>

      {notice && !selectedEmpId && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* Top Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center justify-between border-sky-200 bg-sky-50/70">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-sky-700">
              Monthly Total Salary
            </div>
            <div className="mt-1 text-2xl font-bold text-sky-950">
              {fmtMoney(summary?.monthlyTotalSalary ?? 0)}
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-white">
            <Wallet className="h-5 w-5" />
          </div>
        </Card>

        <Card className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">
              Active Staff
            </div>
            <div className="mt-1 text-2xl font-bold text-ink">
              {summary?.activeCount ?? 0}
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-alt text-accent">
            <Users className="h-5 w-5" />
          </div>
        </Card>

        <Card className="flex items-center justify-between border-emerald-200 bg-emerald-50/70">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Present Today
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-950">
              {summary?.presentTodayCount ?? 0} / {summary?.activeCount ?? 0}
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <CalendarCheck className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* Color-Accented Employee Card Grid */}
      {(summary?.cards ?? []).length === 0 ? (
        <Card className="py-10 text-center text-sm text-muted">
          No employees added yet. Super Admin can add staff inside Admin Control.
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(summary?.cards ?? []).map((emp, idx) => {
            const palette = CARD_PALETTES[idx % CARD_PALETTES.length]!;
            const isPresent = emp.todayStatus === "PRESENT";
            return (
              <button
                key={emp.id}
                type="button"
                onClick={() => {
                  setNotice(null);
                  setSelectedEmpId(emp.id);
                  setAdvDate(summary?.todayDhaka ?? "");
                }}
                className="group overflow-hidden rounded-xl border border-subtle bg-surface text-left shadow-sm transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md"
              >
                <div className={`h-1.5 w-full ${palette.bar}`} />
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${palette.avatar}`}
                      >
                        {getInitials(emp.fullName)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-base font-bold text-ink group-hover:text-accent">
                          {emp.fullName}
                        </div>
                        <div className="truncate text-xs font-medium text-muted">
                          {emp.designation}
                        </div>
                      </div>
                    </div>
                    <Badge tone={isPresent ? "success" : "danger"}>
                      {isPresent ? "Present" : "Absent"}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between border-t border-subtle pt-3 text-sm">
                    <div>
                      <span className="text-xs text-muted">Monthly Salary</span>
                      <div className="font-bold text-ink">{fmtMoney(emp.salary)}</div>
                    </div>
                    {emp.openAdvanceBalance > 0 && (
                      <div className="text-right">
                        <span className="text-xs text-amber-700">Open Advance</span>
                        <div className="font-bold text-amber-800">
                          {fmtMoney(emp.openAdvanceBalance)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Employee Detail Modal */}
      <Modal
        open={Boolean(selectedEmpId)}
        title={detail ? `${detail.employee.fullName} — ${detail.employee.designation}` : "Loading..."}
        onClose={() => {
          setSelectedEmpId(null);
          setEditingAdv(null);
          setNotice(null);
        }}
      >
        {detail && (
          <div className="max-h-[78vh] space-y-5 overflow-y-auto pr-1">
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {/* Salary + Today Attendance Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface-alt p-3">
              <div>
                <div className="text-xs text-muted">Monthly Salary</div>
                <div className="text-xl font-bold text-ink">{fmtMoney(detail.salary)}</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={detail.todayStatus === "PRESENT" ? "success" : "danger"}>
                  Today: {detail.todayStatus === "PRESENT" ? "Present" : "Absent"}
                </Badge>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busyKey === "att"}
                    onClick={() => void handleToggleTodayAttendance()}
                  >
                    Mark {detail.todayStatus === "PRESENT" ? "Absent" : "Present"}
                  </Button>
                )}
              </div>
            </div>

            {/* Attendance Summary */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-subtle bg-surface p-3 text-center">
                <div className="text-xs font-semibold uppercase text-muted">This Month</div>
                <div className="mt-1 text-2xl font-bold text-accent">
                  {detail.attendance.thisMonth.percentage}%
                </div>
                <div className="text-xs text-muted">
                  {detail.attendance.thisMonth.presentDays} / {detail.attendance.thisMonth.totalDays} days present
                </div>
              </div>
              <div className="rounded-xl border border-subtle bg-surface p-3 text-center">
                <div className="text-xs font-semibold uppercase text-muted">Overall</div>
                <div className="mt-1 text-2xl font-bold text-emerald-700">
                  {detail.attendance.overall.percentage}%
                </div>
                <div className="text-xs text-muted">
                  {detail.attendance.overall.presentDays} / {detail.attendance.overall.totalDays} days present
                </div>
              </div>
            </div>

            {/* Completed Salary Months (Zero Bonus) */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
                <Banknote className="h-4 w-4" />
                Salary Months (After Month Completes)
              </div>
              {detail.salaryMonths.length === 0 ? (
                <div className="rounded-lg border border-subtle p-3 text-xs text-muted">
                  No completed salary months yet.
                </div>
              ) : (
                <div className="divide-y divide-subtle rounded-xl border border-subtle text-xs">
                  {detail.salaryMonths.map((m) => (
                    <div
                      key={`${m.year}-${m.month}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div>
                        <div className="font-semibold text-ink">{m.label}</div>
                        <div className="text-muted">
                          Salary {fmtMoney(m.baseSalary)}
                          {m.advanceDeducted > 0 && ` − Advance ${fmtMoney(m.advanceDeducted)}`}
                          {" = "}
                          <strong className="text-ink">
                            {fmtMoney(m.paid ? (m.netPaid ?? 0) : (m.netPayable ?? 0))}
                          </strong>
                        </div>
                      </div>
                      {m.paid ? (
                        <div className="flex items-center gap-2">
                          <Badge tone="success">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Paid
                            </span>
                          </Badge>
                          {canManage && m.paymentId && (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busyKey === `del-${m.paymentId}`}
                              onClick={() => void handleDeleteSalaryPayment(m.paymentId!, m.label)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      ) : (
                        canManage && (
                          <Button
                            size="sm"
                            disabled={busyKey === `sal-${m.year}-${m.month}` || m.baseSalary <= 0}
                            onClick={() => void handleGiveSalary(m)}
                          >
                            {busyKey === `sal-${m.year}-${m.month}` ? "Paying..." : "Give Salary"}
                          </Button>
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Give Advance + History */}
            <div className="space-y-2.5 border-t border-subtle pt-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold uppercase tracking-wide text-muted">
                  Salary Advances
                </div>
                <Badge tone={detail.openAdvanceBalance > 0 ? "warning" : "success"}>
                  Open: {fmtMoney(detail.openAdvanceBalance)}
                </Badge>
              </div>

              {canManage && (
                <form
                  onSubmit={handleGiveAdvance}
                  className="grid gap-2 rounded-xl border border-subtle bg-surface-alt p-3 sm:grid-cols-4 sm:items-end"
                >
                  <Input
                    label="Date"
                    type="date"
                    value={advDate}
                    onChange={(e) => setAdvDate(e.target.value)}
                    required
                  />
                  <Input
                    label="Amount"
                    type="number"
                    min="1"
                    step="any"
                    placeholder="e.g. 5000"
                    value={advAmount}
                    onChange={(e) => setAdvAmount(e.target.value)}
                    required
                  />
                  <Input
                    label="Note"
                    placeholder="Optional"
                    value={advNote}
                    onChange={(e) => setAdvNote(e.target.value)}
                  />
                  <Button type="submit" disabled={advSaving}>
                    {advSaving ? "Saving..." : "Give Advance"}
                  </Button>
                </form>
              )}

              {detail.advances.length === 0 ? (
                <div className="text-xs text-muted">No advances taken.</div>
              ) : (
                <div className="divide-y divide-subtle rounded-xl border border-subtle text-xs">
                  {detail.advances.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold text-ink">{fmtMoney(a.principalAmount)}</span>
                        <span className="text-muted"> &middot; {a.advanceDate}</span>
                        {a.notes && <span className="text-muted"> &middot; {a.notes}</span>}
                        <div className="mt-0.5">
                          <Badge
                            tone={
                              a.status === "SETTLED"
                                ? "success"
                                : a.status === "PARTIALLY_SETTLED"
                                  ? "warning"
                                  : "neutral"
                            }
                          >
                            {a.status === "SETTLED"
                              ? "Deducted"
                              : `Remaining ${fmtMoney(a.remainingBalance)}`}
                          </Badge>
                        </div>
                      </div>
                      {canManage && (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditingAdv({ ...a })}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={a.hasRepayments}
                            title={
                              a.hasRepayments
                                ? "Delete the paid salary first to remove this advance"
                                : "Delete advance"
                            }
                            onClick={() => void handleDeleteAdvance(a.id)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Advance Modal */}
      <Modal
        open={Boolean(editingAdv)}
        title="Edit Advance"
        onClose={() => setEditingAdv(null)}
      >
        {editingAdv && (
          <form onSubmit={handleSaveEditAdvance} className="space-y-3">
            <Input
              label="Date"
              type="date"
              value={editingAdv.advanceDate}
              onChange={(e) => setEditingAdv({ ...editingAdv, advanceDate: e.target.value })}
              required
            />
            <Input
              label="Amount"
              type="number"
              min="1"
              step="any"
              value={String(editingAdv.principalAmount)}
              onChange={(e) =>
                setEditingAdv({ ...editingAdv, principalAmount: Number(e.target.value) })
              }
              required
            />
            <Input
              label="Note"
              value={editingAdv.notes ?? ""}
              onChange={(e) => setEditingAdv({ ...editingAdv, notes: e.target.value })}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditingAdv(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
