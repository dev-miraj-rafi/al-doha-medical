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
    bar: "bg-[#0041A2]",
    avatar: "bg-[#0041A2] text-white",
    hoverBorder: "hover:border-[#0041A2]/50",
    link: "text-[#0041A2]",
  },
  {
    bar: "bg-[#00514B]",
    avatar: "bg-[#00514B] text-white",
    hoverBorder: "hover:border-[#00514B]/50",
    link: "text-[#00514B]",
  },
  {
    bar: "bg-[#3949AB]",
    avatar: "bg-[#3949AB] text-white",
    hoverBorder: "hover:border-[#3949AB]/50",
    link: "text-[#3949AB]",
  },
  {
    bar: "bg-[#006D30]",
    avatar: "bg-[#006D30] text-white",
    hoverBorder: "hover:border-[#006D30]/50",
    link: "text-[#006D30]",
  },
  {
    bar: "bg-[#BF0715]",
    avatar: "bg-[#BF0715] text-white",
    hoverBorder: "hover:border-[#BF0715]/50",
    link: "text-[#BF0715]",
  },
  {
    bar: "bg-[#B25E00]",
    avatar: "bg-[#B25E00] text-white",
    hoverBorder: "hover:border-[#B25E00]/50",
    link: "text-[#B25E00]",
  },
  {
    bar: "bg-[#5E35B1]",
    avatar: "bg-[#5E35B1] text-white",
    hoverBorder: "hover:border-[#5E35B1]/50",
    link: "text-[#5E35B1]",
  },
  {
    bar: "bg-[#006874]",
    avatar: "bg-[#006874] text-white",
    hoverBorder: "hover:border-[#006874]/50",
    link: "text-[#006874]",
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
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
            HR &amp; Staff
          </h1>
          <span className="inline-flex h-6 items-center rounded-full border border-subtle bg-surface px-2.5 text-xs font-medium text-muted tabular-nums">
            Dhaka Date:{" "}
            <strong className="ml-1 font-semibold text-ink">
              {summary?.todayDhaka ? isoToShortDotDate(summary.todayDhaka) : "..."}
            </strong>
          </span>
          <span className="text-xs text-muted">(Fridays excluded from attendance %)</span>
        </div>
      </div>

      {notice && !selectedEmpId && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* Top Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card topAccentClass="bg-accent">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-muted">Monthly Total Salary</div>
              <div className="mt-2 font-headline text-[28px] leading-8 tracking-tight text-ink tabular-nums">
                {fmtMoney(summary?.monthlyTotalSalary ?? 0)}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Wallet className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card topAccentClass="bg-[#0B57D0]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-muted">Active Staff</div>
              <div className="mt-2 font-headline text-[28px] leading-8 tracking-tight text-ink tabular-nums">
                {summary?.activeCount ?? 0}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-[#0B57D0]">
              <Users className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card topAccentClass="bg-success">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-muted">Present Today</div>
              <div className="mt-2 font-headline text-[28px] leading-8 tracking-tight text-success tabular-nums">
                {summary?.presentTodayCount ?? 0} / {summary?.activeCount ?? 0}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-success-soft/60 text-success">
              <CalendarCheck className="h-5 w-5" />
            </div>
          </div>
        </Card>
      </div>

      {/* 8-Color Accent Employee Card Grid on Clean #FFFFFF Surface */}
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
                className={`group cursor-pointer overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)] transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-accent/20 ${palette.hoverBorder}`}
              >
                <div className={`h-1.5 w-full ${palette.bar}`} />
                <div className="space-y-3.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold tracking-wide shadow-sm ${palette.avatar}`}
                      >
                        {getInitials(emp.fullName)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-semibold text-ink">
                          {emp.fullName}
                        </div>
                        <div className="truncate text-xs font-medium text-muted">
                          {emp.designation}
                        </div>
                      </div>
                    </div>
                    <Badge dot tone={isPresent ? "success" : "danger"}>
                      {isPresent ? "Present" : "Absent"}
                    </Badge>
                  </div>

                  <div className="flex items-end justify-between rounded-lg border border-subtle bg-surface-alt px-3.5 py-2.5">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Monthly Salary
                      </span>
                      <div className="mt-0.5 font-headline text-[18px] leading-6 text-ink tabular-nums">
                        {fmtMoney(emp.salary)}
                      </div>
                    </div>
                    {emp.openAdvanceBalance > 0 && (
                      <div className="text-right">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-warning">
                          Advance
                        </span>
                        <div className="mt-0.5 text-[13px] font-bold text-warning-soft-fg tabular-nums">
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
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-subtle bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-surface-alt"
                    >
                      <CalendarDays className="h-3.5 w-3.5 text-muted" />
                      Attendance History
                    </button>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold group-hover:underline ${palette.link}`}
                    >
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-subtle bg-surface-alt p-3.5">
              <div>
                <div className="text-xs font-medium text-muted">Monthly Salary</div>
                <div className="mt-0.5 font-headline text-[20px] leading-7 text-ink tabular-nums">
                  {fmtMoney(detail.salary)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge dot tone={detail.todayStatus === "PRESENT" ? "success" : "danger"}>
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
              <div className="overflow-hidden rounded-lg border border-subtle bg-surface text-center">
                <div className="h-1 w-full bg-accent" />
                <div className="p-3.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                    This Month
                  </div>
                  <div className="mt-1 font-headline text-[24px] leading-8 text-accent tabular-nums">
                    {detail.attendance.thisMonth.percentage}%
                  </div>
                  <div className="mt-0.5 text-xs text-muted tabular-nums">
                    {detail.attendance.thisMonth.presentDays} /{" "}
                    {detail.attendance.thisMonth.totalDays} working days
                  </div>
                </div>
              </div>
              <div className="overflow-hidden rounded-lg border border-subtle bg-surface text-center">
                <div className="h-1 w-full bg-success" />
                <div className="p-3.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Overall
                  </div>
                  <div className="mt-1 font-headline text-[24px] leading-8 text-success tabular-nums">
                    {detail.attendance.overall.percentage}%
                  </div>
                  <div className="mt-0.5 text-xs text-muted tabular-nums">
                    {detail.attendance.overall.presentDays} /{" "}
                    {detail.attendance.overall.totalDays} working days
                  </div>
                </div>
              </div>
            </div>

            {/* Running Salary Month ONLY (Locked once paid until next month) */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                <Banknote className="h-4 w-4 text-accent" />
                Running Salary Month
              </div>

              {!runningMonth ? (
                <div className="rounded-lg border border-subtle bg-surface-alt p-4 text-sm text-muted">
                  Salary becomes payable after this month completes.
                </div>
              ) : runningMonth.paid ? (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-success-soft-fg">
                        <CheckCircle2 className="h-4 w-4 text-success" />
                        <span>Salary Given — {runningMonth.label}</span>
                      </div>
                      <div className="text-xs text-success-soft-fg tabular-nums">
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
                      <div className="text-[11px] font-medium text-muted">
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
                <div className="space-y-3 rounded-lg border border-subtle bg-surface-alt p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                        Payable Salary Month
                      </div>
                      <div className="mt-0.5 text-base font-semibold text-ink">
                        {runningMonth.label}
                      </div>
                    </div>
                    <Badge dot tone="warning">
                      Unpaid
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-subtle bg-surface p-3 text-center text-xs">
                    <div>
                      <div className="text-muted">Monthly Salary</div>
                      <div className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                        {fmtMoney(runningMonth.baseSalary)}
                      </div>
                    </div>
                    <div>
                      <div className="text-warning">Advance Deduct</div>
                      <div className="mt-0.5 text-sm font-bold text-warning-soft-fg tabular-nums">
                        − {fmtMoney(runningMonth.advanceDeducted)}
                      </div>
                    </div>
                    <div>
                      <div className="text-accent">Remaining Pay</div>
                      <div className="mt-0.5 text-sm font-bold text-accent tabular-nums">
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
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Salary Advance (Always Open)
                  </div>
                  <div className="text-[11px] text-muted">
                    Open advances deduct automatically from the next unpaid salary.
                  </div>
                </div>
                <Badge dot tone={detail.openAdvanceBalance > 0 ? "warning" : "success"}>
                  Open: {fmtMoney(detail.openAdvanceBalance)}
                </Badge>
              </div>

              {canManage && (
                <form
                  onSubmit={handleGiveAdvance}
                  className="grid gap-2.5 rounded-lg border border-subtle bg-surface-alt p-3 sm:grid-cols-4 sm:items-end"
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
                <div className="divide-y divide-subtle rounded-lg border border-subtle bg-surface text-xs">
                  {visibleAdvances.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div>
                        <span className="text-sm font-semibold text-ink tabular-nums">
                          {fmtMoney(a.principalAmount)}
                        </span>
                        <span className="text-muted tabular-nums">
                          {" "}
                          &middot; {isoToShortDotDate(a.advanceDate)}
                        </span>
                        {a.notes && <span className="text-muted"> &middot; {a.notes}</span>}
                        <div className="mt-1">
                          <Badge
                            dot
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
          <form onSubmit={handleSaveEditAdvance} className="space-y-3.5">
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
            <div className="flex justify-end gap-2 pt-1">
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
                  className={`inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold transition ${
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
              <div className="rounded-lg border border-subtle bg-surface-alt p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Working Days
                </div>
                <div className="mt-0.5 font-headline text-[18px] text-ink tabular-nums">
                  {activeCalendarMonth.workingDays}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-success">
                  Present
                </div>
                <div className="mt-0.5 font-headline text-[18px] text-success-soft-fg tabular-nums">
                  {activeCalendarMonth.presentDays}
                </div>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/70 p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-danger">
                  Absent
                </div>
                <div className="mt-0.5 font-headline text-[18px] text-danger-soft-fg tabular-nums">
                  {activeCalendarMonth.absentDays}
                </div>
              </div>
              <div className="rounded-lg border border-subtle bg-surface-alt p-2.5 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Fridays Off
                </div>
                <div className="mt-0.5 font-headline text-[18px] text-ink tabular-nums">
                  {activeCalendarMonth.fridayCount}
                </div>
              </div>
              <div className="col-span-2 rounded-lg border border-accent/25 bg-accent-soft/50 p-2.5 text-center sm:col-span-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-accent">
                  Attendance
                </div>
                <div className="mt-0.5 font-headline text-[18px] text-accent tabular-nums">
                  {activeCalendarMonth.percentage}%
                </div>
              </div>
            </div>

            {/* Sun–Sat Visual Calendar Grid */}
            <div className="overflow-x-auto rounded-lg border border-subtle bg-surface p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="text-sm font-semibold text-ink">{activeCalendarMonth.label}</div>
                <div className="text-[11px] text-muted">Dhaka TZ (UTC+6)</div>
              </div>

              <div className="grid min-w-[300px] grid-cols-7 gap-1.5 text-center">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className="pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted"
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
                      ? "border-emerald-300 bg-emerald-50 text-success-soft-fg"
                      : d.status === "ABSENT"
                        ? "border-red-300 bg-red-50 text-danger-soft-fg"
                        : d.status === "FRIDAY"
                          ? "border-subtle bg-surface-alt text-muted"
                          : "border-subtle/40 bg-surface-alt/40 text-muted/45";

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
                      className={`flex h-11 flex-col items-center justify-center rounded-lg border text-xs font-bold tabular-nums ${styleClass}`}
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
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-50" />
                  Present
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-red-300 bg-red-50" />
                  Absent
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-subtle bg-surface-alt" />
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
