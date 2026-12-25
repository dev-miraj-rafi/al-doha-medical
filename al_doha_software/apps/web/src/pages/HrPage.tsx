import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import {
  ArrowRight,
  Banknote,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Pencil,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { isoToShortDotDate } from "../lib/dateFormat";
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
  currentMonth: string;
  todayStatus: "PRESENT" | "ABSENT";
  salary: number;
  attendance: {
    thisMonth: { presentDays: number; totalDays: number; percentage: number };
    overall: { presentDays: number; totalDays: number; percentage: number };
  };
  openAdvanceBalance: number;
  advances: AdvanceItem[];
  runningSalaryMonth: SalaryMonthItem | null;
  salaryMonths: SalaryMonthItem[];
}

type CalendarDayStatus =
  | "PRESENT"
  | "ABSENT"
  | "FRIDAY"
  | "FUTURE"
  | "BEFORE_JOINING";

interface AttendanceCalendarMonth {
  year: number;
  month: number;
  label: string;
  shortLabel: string;
  leadingEmptySlots: number;
  workingDays: number;
  presentDays: number;
  absentDays: number;
  fridayCount: number;
  percentage: number;
  days: Array<{
    date: string;
    day: number;
    weekday: number;
    isFriday: boolean;
    status: CalendarDayStatus;
  }>;
}

interface AttendanceCalendarResponse {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    joiningDate: string;
  };
  todayDhaka: string;
  keepMonths: number;
  months: AttendanceCalendarMonth[];
}

const CARD_PALETTES = [
  {
    bar: "bg-sky-600",
    surface: "bg-sky-50/70 border-sky-200 hover:border-sky-500",
    avatar: "bg-sky-600 text-white shadow-sm",
    btn: "border-sky-300 bg-white text-sky-800 hover:bg-sky-100",
    title: "group-hover:text-sky-700",
  },
  {
    bar: "bg-teal-600",
    surface: "bg-teal-50/70 border-teal-200 hover:border-teal-500",
    avatar: "bg-teal-600 text-white shadow-sm",
    btn: "border-teal-300 bg-white text-teal-800 hover:bg-teal-100",
    title: "group-hover:text-teal-700",
  },
  {
    bar: "bg-indigo-600",
    surface: "bg-indigo-50/70 border-indigo-200 hover:border-indigo-500",
    avatar: "bg-indigo-600 text-white shadow-sm",
    btn: "border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-100",
    title: "group-hover:text-indigo-700",
  },
  {
    bar: "bg-emerald-600",
    surface: "bg-emerald-50/70 border-emerald-200 hover:border-emerald-500",
    avatar: "bg-emerald-600 text-white shadow-sm",
    btn: "border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100",
    title: "group-hover:text-emerald-700",
  },
  {
    bar: "bg-rose-600",
    surface: "bg-rose-50/70 border-rose-200 hover:border-rose-500",
    avatar: "bg-rose-600 text-white shadow-sm",
    btn: "border-rose-300 bg-white text-rose-800 hover:bg-rose-100",
    title: "group-hover:text-rose-700",
  },
  {
    bar: "bg-amber-500",
    surface: "bg-amber-50/70 border-amber-200 hover:border-amber-500",
    avatar: "bg-amber-500 text-white shadow-sm",
    btn: "border-amber-300 bg-white text-amber-800 hover:bg-amber-100",
    title: "group-hover:text-amber-700",
  },
  {
    bar: "bg-violet-600",
    surface: "bg-violet-50/70 border-violet-200 hover:border-violet-500",
    avatar: "bg-violet-600 text-white shadow-sm",
    btn: "border-violet-300 bg-white text-violet-800 hover:bg-violet-100",
    title: "group-hover:text-violet-700",
  },
  {
    bar: "bg-cyan-600",
    surface: "bg-cyan-50/70 border-cyan-200 hover:border-cyan-500",
    avatar: "bg-cyan-600 text-white shadow-sm",
    btn: "border-cyan-300 bg-white text-cyan-800 hover:bg-cyan-100",
    title: "group-hover:text-cyan-700",
  },
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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

function sanitizePositiveDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const parts = cleaned.split(".");
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}`;
}

export function HrPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.HR_MANAGE);

  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [calendarEmpId, setCalendarEmpId] = useState<string | null>(null);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(0);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Give Advance inline form (keyboard-only positive decimal input)
  const [advDate, setAdvDate] = useState("");
  const [advAmount, setAdvAmount] = useState("");
  const [advNote, setAdvNote] = useState("");
  const [advSaving, setAdvSaving] = useState(false);

  // Edit Advance modal
  const [editingAdv, setEditingAdv] = useState<{
    id: string;
    advanceDate: string;
    principalAmountRaw: string;
    notes: string;
  } | null>(null);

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

  const calendarQ = useQuery({
    queryKey: ["hr", "calendar", calendarEmpId],
    enabled: Boolean(calendarEmpId),
    queryFn: () =>
      apiFetch<AttendanceCalendarResponse>(
        `/api/hr/employees/${calendarEmpId}/attendance-calendar?months=6`
      ),
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["hr"] }),
      qc.invalidateQueries({ queryKey: ["accounts"] }),
    ]);
  }

  function openCalendar(empId: string) {
    setSelectedMonthIdx(0);
    setCalendarEmpId(empId);
  }

  async function handleToggleTodayAttendance() {
    if (!detailQ.data || !canManage) return;
    const nextStatus = detailQ.data.todayStatus === "PRESENT" ? "ABSENT" : "PRESENT";
    setBusyKey("att");
    setNotice(null);
    try {
      await apiFetch("/api/hr/attendance/mark", {
        method: "PUT",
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
    if (!advAmount || !Number.isFinite(amt) || amt <= 0) {
      setNotice({ tone: "danger", text: "Enter a positive advance amount (numbers only)." });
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
    const amt = Number(editingAdv.principalAmountRaw);
    if (!editingAdv.principalAmountRaw || !Number.isFinite(amt) || amt <= 0) {
      setNotice({ tone: "danger", text: "Advance amount must be a positive number." });
      return;
    }
    try {
      await apiFetch(`/api/hr/advances/${editingAdv.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          advanceDate: editingAdv.advanceDate,
          principalAmount: amt,
          notes: editingAdv.notes.trim() || null,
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
        `Give ${m.label} salary?\nBase Salary: ${fmtMoney(m.baseSalary)}\nAdvance Deduction: ${fmtMoney(m.advanceDeducted)}\nNet Cash Paid: ${fmtMoney(m.netPayable ?? m.baseSalary)}`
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
        text: `${m.label} salary paid and deducted from Accounts balance.`,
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
  const runningMonth = detail?.runningSalaryMonth ?? detail?.salaryMonths[0] ?? null;

  const visibleAdvances = detail
    ? detail.advances.filter(
        (a) => a.status !== "SETTLED" || a.advanceDate.startsWith(detail.currentMonth)
      )
    : [];

  const calendarMonths = calendarQ.data?.months ?? [];
  const activeCalendarMonth = calendarMonths[selectedMonthIdx] ?? calendarMonths[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">HR &amp; Staff</h1>
          <div className="mt-0.5 text-sm text-muted">
            Dhaka Date:{" "}
            <strong className="text-ink">
              {summary?.todayDhaka ? isoToShortDotDate(summary.todayDhaka) : "..."}
            </strong>{" "}
            <span className="text-xs">(Fridays excluded from attendance %)</span>
          </div>
        </div>
      </div>

      {notice && !selectedEmpId && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* Top Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center justify-between border-sky-200 bg-sky-50/80">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-sky-700">
              Monthly Total Salary
            </div>
            <div className="mt-1 text-2xl font-bold text-sky-950">
              {fmtMoney(summary?.monthlyTotalSalary ?? 0)}
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
            <Wallet className="h-6 w-6" />
          </div>
        </Card>

        <Card className="flex items-center justify-between border-indigo-200 bg-indigo-50/70">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-indigo-700">
              Active Staff
            </div>
            <div className="mt-1 text-2xl font-bold text-indigo-950">
              {summary?.activeCount ?? 0}
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Users className="h-6 w-6" />
          </div>
        </Card>

        <Card className="flex items-center justify-between border-emerald-200 bg-emerald-50/80">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-emerald-700">
              Present Today
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-950">
              {summary?.presentTodayCount ?? 0} / {summary?.activeCount ?? 0}
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <CalendarCheck className="h-6 w-6" />
          </div>
        </Card>
      </div>

      {/* 8-Color Professional Employee Card Grid */}
      {(summary?.cards ?? []).length === 0 ? (
        <Card className="py-12 text-center text-sm text-muted">
          No employees added yet. Super Admin can add staff inside Admin Control.
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {(summary?.cards ?? []).map((emp, idx) => {
            const palette = CARD_PALETTES[idx % CARD_PALETTES.length]!;
            const isPresent = emp.todayStatus === "PRESENT";
            return (
              <div
                key={emp.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setNotice(null);
                  setSelectedEmpId(emp.id);
                  setAdvDate(summary?.todayDhaka ?? "");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setNotice(null);
                    setSelectedEmpId(emp.id);
                    setAdvDate(summary?.todayDhaka ?? "");
                  }
                }}
                className={`group cursor-pointer overflow-hidden rounded-2xl border shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-accent ${palette.surface}`}
              >
                <div className={`h-2 w-full ${palette.bar}`} />
                <div className="space-y-4 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold ${palette.avatar}`}
                      >
                        {getInitials(emp.fullName)}
                      </div>
                      <div className="min-w-0">
                        <div className={`truncate text-base font-bold text-ink ${palette.title}`}>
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

                  <div className="flex items-end justify-between rounded-xl bg-white/80 px-3 py-2.5 shadow-sm">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Monthly Salary
                      </span>
                      <div className="text-lg font-bold text-ink">{fmtMoney(emp.salary)}</div>
                    </div>
                    {emp.openAdvanceBalance > 0 && (
                      <div className="text-right">
                        <span className="text-[11px] font-semibold uppercase text-amber-700">
                          Advance
                        </span>
                        <div className="text-sm font-bold text-amber-800">
                          {fmtMoney(emp.openAdvanceBalance)}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCalendar(emp.id);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${palette.btn}`}
                    >
                      <CalendarDays className="h-3.5 w-3.5" />
                      Attendance History
                    </button>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted group-hover:text-ink">
                      Salary
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Running-Month Employee Detail Modal (NO Old Salary History) */}
      <Modal
        open={Boolean(selectedEmpId)}
        maxWidthClass="max-w-xl"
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

            {/* Salary + Today Attendance Toggle + Calendar shortcut */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface-alt p-3.5">
              <div>
                <div className="text-xs font-medium text-muted">Monthly Salary</div>
                <div className="text-xl font-bold text-ink">{fmtMoney(detail.salary)}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => openCalendar(detail.employee.id)}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Calendar
                </Button>
              </div>
            </div>

            {/* Attendance Summary (Fridays Excluded) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 text-center">
                <div className="text-xs font-bold uppercase text-sky-700">This Month</div>
                <div className="mt-1 text-2xl font-bold text-sky-900">
                  {detail.attendance.thisMonth.percentage}%
                </div>
                <div className="text-xs text-sky-800/80">
                  {detail.attendance.thisMonth.presentDays} / {detail.attendance.thisMonth.totalDays} working days
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-center">
                <div className="text-xs font-bold uppercase text-emerald-700">Overall</div>
                <div className="mt-1 text-2xl font-bold text-emerald-900">
                  {detail.attendance.overall.percentage}%
                </div>
                <div className="text-xs text-emerald-800/80">
                  {detail.attendance.overall.presentDays} / {detail.attendance.overall.totalDays} working days
                </div>
              </div>
            </div>

            {/* Running Salary Month ONLY (Locked once paid until next month) */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
                <Banknote className="h-4 w-4" />
                Running Salary Month
              </div>

              {!runningMonth ? (
                <div className="rounded-xl border border-subtle bg-surface-alt p-4 text-sm text-muted">
                  Salary becomes payable after this month completes.
                </div>
              ) : runningMonth.paid ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        <span>
                          Salary Given — {runningMonth.label}
                        </span>
                      </div>
                      <div className="text-xs text-emerald-800">
                        Paid on{" "}
                        <strong>
                          {runningMonth.paidDate
                            ? isoToShortDotDate(runningMonth.paidDate)
                            : "-"}
                        </strong>{" "}
                        &middot; Base {fmtMoney(runningMonth.baseSalary)}
                        {runningMonth.advanceDeducted > 0 &&
                          ` − Advance ${fmtMoney(runningMonth.advanceDeducted)}`}
                        {" = "}
                        <strong>{fmtMoney(runningMonth.netPaid ?? 0)}</strong>
                      </div>
                      <div className="text-[11px] font-medium text-emerald-700">
                        Next salary opens automatically when the next month begins.
                      </div>
                    </div>
                    {canManage && runningMonth.paymentId && (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busyKey === `del-${runningMonth.paymentId}`}
                        onClick={() =>
                          void handleDeleteSalaryPayment(
                            runningMonth.paymentId!,
                            runningMonth.label
                          )
                        }
                        title="Undo payout and restore Accounts & advances"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Payout
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold uppercase text-sky-700">
                        Payable Salary Month
                      </div>
                      <div className="text-lg font-bold text-ink">{runningMonth.label}</div>
                    </div>
                    <Badge tone="warning">Unpaid</Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-white p-3 text-center text-xs shadow-sm">
                    <div>
                      <div className="text-muted">Monthly Salary</div>
                      <div className="mt-0.5 text-sm font-bold text-ink">
                        {fmtMoney(runningMonth.baseSalary)}
                      </div>
                    </div>
                    <div>
                      <div className="text-amber-700">Advance Deduct</div>
                      <div className="mt-0.5 text-sm font-bold text-amber-800">
                        − {fmtMoney(runningMonth.advanceDeducted)}
                      </div>
                    </div>
                    <div>
                      <div className="text-sky-700">Remaining Pay</div>
                      <div className="mt-0.5 text-sm font-bold text-sky-900">
                        {fmtMoney(runningMonth.netPayable ?? runningMonth.baseSalary)}
                      </div>
                    </div>
                  </div>

                  {canManage && (
                    <Button
                      className="w-full"
                      disabled={
                        busyKey === `sal-${runningMonth.year}-${runningMonth.month}` ||
                        runningMonth.baseSalary <= 0
                      }
                      onClick={() => void handleGiveSalary(runningMonth)}
                    >
                      <Banknote className="h-4 w-4" />
                      {busyKey === `sal-${runningMonth.year}-${runningMonth.month}`
                        ? "Paying Salary..."
                        : `Give Salary (${fmtMoney(runningMonth.netPayable ?? runningMonth.baseSalary)})`}
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Always-Open Advance Section */}
            <div className="space-y-3 border-t border-subtle pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-muted">
                    Salary Advance (Always Open)
                  </div>
                  <div className="text-[11px] text-muted">
                    Open advances deduct automatically from the next unpaid salary.
                  </div>
                </div>
                <Badge tone={detail.openAdvanceBalance > 0 ? "warning" : "success"}>
                  Open: {fmtMoney(detail.openAdvanceBalance)}
                </Badge>
              </div>

              {canManage && (
                <form
                  onSubmit={handleGiveAdvance}
                  className="grid gap-2.5 rounded-xl border border-subtle bg-surface-alt p-3 sm:grid-cols-4 sm:items-end"
                >
                  <Input
                    label="Date"
                    type="date"
                    value={advDate}
                    onChange={(e) => setAdvDate(e.target.value)}
                    required
                  />
                  <Input
                    label="Amount (৳)"
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 2000"
                    value={advAmount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setAdvAmount(sanitizePositiveDecimalInput(e.target.value))}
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

              {visibleAdvances.length === 0 ? (
                <div className="text-xs text-muted">No open advances.</div>
              ) : (
                <div className="divide-y divide-subtle rounded-xl border border-subtle text-xs">
                  {visibleAdvances.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div>
                        <span className="text-sm font-bold text-ink">
                          {fmtMoney(a.principalAmount)}
                        </span>
                        <span className="text-muted">
                          {" "}
                          &middot; {isoToShortDotDate(a.advanceDate)}
                        </span>
                        {a.notes && <span className="text-muted"> &middot; {a.notes}</span>}
                        <div className="mt-1">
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
                            onClick={() =>
                              setEditingAdv({
                                id: a.id,
                                advanceDate: a.advanceDate,
                                principalAmountRaw: String(a.principalAmount),
                                notes: a.notes ?? "",
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" />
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
                            <Trash2 className="h-3.5 w-3.5" />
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
              label="Amount (৳)"
              type="text"
              inputMode="decimal"
              value={editingAdv.principalAmountRaw}
              onWheel={(e) => e.currentTarget.blur()}
              onChange={(e) =>
                setEditingAdv({
                  ...editingAdv,
                  principalAmountRaw: sanitizePositiveDecimalInput(e.target.value),
                })
              }
              required
            />
            <Input
              label="Note"
              value={editingAdv.notes}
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

      {/* 6-Month Dhaka-TZ Attendance Calendar Popup */}
      <Modal
        open={Boolean(calendarEmpId)}
        maxWidthClass="max-w-2xl"
        title={
          calendarQ.data
            ? `Attendance Calendar — ${calendarQ.data.employee.fullName}`
            : "Attendance Calendar"
        }
        onClose={() => setCalendarEmpId(null)}
      >
        {calendarQ.isLoading ? (
          <div className="py-10 text-center text-sm text-muted">Loading attendance history...</div>
        ) : calendarQ.isError ? (
          <Alert tone="danger">
            {calendarQ.error instanceof Error
              ? calendarQ.error.message
              : "Failed to load attendance calendar"}
          </Alert>
        ) : activeCalendarMonth ? (
          <div className="space-y-4">
            {/* Month Pill Tabs (Last 6 Months) */}
            <div className="flex flex-wrap gap-2">
              {calendarMonths.map((m, idx) => (
                <button
                  key={`${m.year}-${m.month}`}
                  type="button"
                  onClick={() => setSelectedMonthIdx(idx)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    idx === selectedMonthIdx
                      ? "border-accent bg-accent text-white shadow-sm"
                      : "border-subtle bg-surface text-ink hover:bg-surface-alt"
                  }`}
                >
                  {m.shortLabel}
                </button>
              ))}
            </div>

            {/* Selected Month KPI Row */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-xl border border-subtle bg-surface-alt p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase text-muted">Working Days</div>
                <div className="text-lg font-bold text-ink">{activeCalendarMonth.workingDays}</div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase text-emerald-700">Present</div>
                <div className="text-lg font-bold text-emerald-800">
                  {activeCalendarMonth.presentDays}
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase text-rose-700">Absent</div>
                <div className="text-lg font-bold text-rose-800">
                  {activeCalendarMonth.absentDays}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-100 p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase text-slate-600">Fridays Off</div>
                <div className="text-lg font-bold text-slate-700">
                  {activeCalendarMonth.fridayCount}
                </div>
              </div>
              <div className="col-span-2 rounded-xl border border-sky-200 bg-sky-50 p-2.5 text-center sm:col-span-1">
                <div className="text-[11px] font-semibold uppercase text-sky-700">Attendance</div>
                <div className="text-lg font-bold text-sky-900">
                  {activeCalendarMonth.percentage}%
                </div>
              </div>
            </div>

            {/* Sun–Sat Visual Calendar Grid */}
            <div className="overflow-x-auto rounded-xl border border-subtle bg-surface p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-sm font-bold text-ink">{activeCalendarMonth.label}</div>
                <div className="text-[11px] text-muted">Dhaka TZ (UTC+6)</div>
              </div>

              <div className="grid min-w-[300px] grid-cols-7 gap-1.5 text-center">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className={`pb-1 text-[11px] font-bold uppercase ${
                      wd === "Fri" ? "text-slate-500" : "text-muted"
                    }`}
                  >
                    {wd}
                  </div>
                ))}

                {Array.from({ length: activeCalendarMonth.leadingEmptySlots }).map((_, i) => (
                  <div key={`empty-${i}`} className="h-11 rounded-lg bg-transparent" />
                ))}

                {activeCalendarMonth.days.map((d) => {
                  const styleClass =
                    d.status === "PRESENT"
                      ? "border-emerald-300 bg-emerald-100 text-emerald-900"
                      : d.status === "ABSENT"
                        ? "border-rose-300 bg-rose-100 text-rose-900"
                        : d.status === "FRIDAY"
                          ? "border-slate-200 bg-slate-100 text-slate-500"
                          : "border-subtle/50 bg-slate-50 text-slate-300";

                  const badgeText =
                    d.status === "PRESENT"
                      ? "P"
                      : d.status === "ABSENT"
                        ? "A"
                        : d.status === "FRIDAY"
                          ? "Off"
                          : "";

                  return (
                    <div
                      key={d.date}
                      title={`${isoToShortDotDate(d.date)}: ${d.status}`}
                      className={`flex h-11 flex-col items-center justify-center rounded-lg border text-xs font-bold ${styleClass}`}
                    >
                      <span className="leading-none">{d.day}</span>
                      {badgeText && (
                        <span className="mt-0.5 text-[10px] font-semibold leading-none opacity-85">
                          {badgeText}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-100" />
                  Present
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-rose-300 bg-rose-100" />
                  Absent
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-slate-200 bg-slate-100" />
                  Friday (Off)
                </span>
              </div>
              <span>Rolling 6-month history &middot; Older months auto-deleted</span>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
