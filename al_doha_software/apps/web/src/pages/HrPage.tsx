import { useEffect, useState, type FormEvent } from "react";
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
  UserCheck,
  Users,
  UserX,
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
    bar: "bg-[#0047AB]",
    headerTint: "bg-[#EFF6FF]/90 border-[#DBEAFE]",
    avatar: "bg-[#0047AB] text-white ring-[#BFDBFE]",
    hoverBorder: "hover:border-[#0047AB]/55",
    link: "text-[#0047AB] bg-[#EFF6FF] hover:bg-[#DBEAFE]",
  },
  {
    bar: "bg-[#0F766E]",
    headerTint: "bg-[#F0FDFA]/95 border-[#CCFBF1]",
    avatar: "bg-[#0F766E] text-white ring-[#99F6E4]",
    hoverBorder: "hover:border-[#0F766E]/55",
    link: "text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1]",
  },
  {
    bar: "bg-[#4338CA]",
    headerTint: "bg-[#EEF2FF]/90 border-[#E0E7FF]",
    avatar: "bg-[#4338CA] text-white ring-[#C7D2FE]",
    hoverBorder: "hover:border-[#4338CA]/55",
    link: "text-[#4338CA] bg-[#EEF2FF] hover:bg-[#E0E7FF]",
  },
  {
    bar: "bg-[#057A55]",
    headerTint: "bg-[#ECFDF5]/90 border-[#D1FAE5]",
    avatar: "bg-[#057A55] text-white ring-[#A7F3D0]",
    hoverBorder: "hover:border-[#057A55]/55",
    link: "text-[#057A55] bg-[#ECFDF5] hover:bg-[#D1FAE5]",
  },
  {
    bar: "bg-[#BE123C]",
    headerTint: "bg-[#FFF1F2]/90 border-[#FFE4E6]",
    avatar: "bg-[#BE123C] text-white ring-[#FECDD3]",
    hoverBorder: "hover:border-[#BE123C]/55",
    link: "text-[#BE123C] bg-[#FFF1F2] hover:bg-[#FFE4E6]",
  },
  {
    bar: "bg-[#B45309]",
    headerTint: "bg-[#FFFBEB]/95 border-[#FEF3C7]",
    avatar: "bg-[#B45309] text-white ring-[#FDE68A]",
    hoverBorder: "hover:border-[#B45309]/55",
    link: "text-[#B45309] bg-[#FFFBEB] hover:bg-[#FEF3C7]",
  },
  {
    bar: "bg-[#6D28D9]",
    headerTint: "bg-[#F5F3FF]/90 border-[#EDE9FE]",
    avatar: "bg-[#6D28D9] text-white ring-[#DDD6FE]",
    hoverBorder: "hover:border-[#6D28D9]/55",
    link: "text-[#6D28D9] bg-[#F5F3FF] hover:bg-[#EDE9FE]",
  },
  {
    bar: "bg-[#0E7490]",
    headerTint: "bg-[#ECFEFF]/95 border-[#CFFAFE]",
    avatar: "bg-[#0E7490] text-white ring-[#A5F3FC]",
    hoverBorder: "hover:border-[#0E7490]/55",
    link: "text-[#0E7490] bg-[#ECFEFF] hover:bg-[#CFFAFE]",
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

function AttendanceRing({
  label,
  percentage,
  presentDays,
  totalDays,
  strokeColor,
  trackColor,
  textClass,
  surfaceClass,
}: {
  label: string;
  percentage: number;
  presentDays: number;
  totalDays: number;
  strokeColor: string;
  trackColor: string;
  textClass: string;
  surfaceClass: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage || 0)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setAnimatedPct(clamped);
    });
    return () => window.cancelAnimationFrame(id);
  }, [clamped]);

  const offset = circumference - (animatedPct / 100) * circumference;

  return (
    <div
      className={`flex items-center gap-4 rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${surfaceClass}`}
    >
      <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
        <svg className="h-20 w-20 -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
          <circle
            cx="42"
            cy="42"
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth="7.5"
          />
          <circle
            cx="42"
            cy="42"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="7.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
          />
        </svg>
        <span
          className={`absolute font-headline text-[17px] leading-none tabular-nums ${textClass}`}
        >
          {clamped}%
        </span>
      </div>

      <div className="min-w-0">
        <div className="text-xs font-bold uppercase tracking-[0.05em] text-muted">{label}</div>
        <div className={`mt-1 font-headline text-[20px] leading-6 tabular-nums ${textClass}`}>
          {presentDays} / {totalDays}
        </div>
        <div className="mt-0.5 text-xs text-muted">working days present</div>
      </div>
    </div>
  );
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

  const activeDetailEmpId = selectedEmpId ?? calendarEmpId;
  const detailQ = useQuery({
    queryKey: ["hr", "detail", activeDetailEmpId],
    enabled: Boolean(activeDetailEmpId),
    queryFn: () =>
      apiFetch<HrEmployeeDetailResponse>(`/api/hr/employees/${activeDetailEmpId}/detail`),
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

  function openEmployeeModal(empId: string) {
    setNotice(null);
    setCalendarEmpId(null);
    setSelectedEmpId(empId);
    setAdvDate(cardsQ.data?.todayDhaka ?? "");
  }

  function openAttendanceModal(empId: string) {
    setNotice(null);
    setSelectedEmpId(null);
    setEditingAdv(null);
    setSelectedMonthIdx(0);
    setCalendarEmpId(empId);
  }

  async function handleToggleTodayAttendance() {
    const targetDetail = detailQ.data;
    if (!targetDetail || !canManage) return;
    const nextStatus = targetDetail.todayStatus === "PRESENT" ? "ABSENT" : "PRESENT";
    setBusyKey("att");
    setNotice(null);
    try {
      await apiFetch("/api/hr/attendance/mark", {
        method: "PUT",
        body: JSON.stringify({
          employeeId: targetDetail.employee.id,
          workDate: targetDetail.todayDhaka,
          status: nextStatus,
          reason: "Updated from HR attendance popup",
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
  const activeCount = summary?.activeCount ?? 0;
  const presentTodayCount = summary?.presentTodayCount ?? 0;
  const presentPctToday =
    activeCount > 0 ? Math.round((presentTodayCount / activeCount) * 100) : 0;

  const visibleAdvances = detail
    ? detail.advances.filter(
        (a) => a.status !== "SETTLED" || a.advanceDate.startsWith(detail.currentMonth)
      )
    : [];

  const calendarMonths = calendarQ.data?.months ?? [];
  const activeCalendarMonth = calendarMonths[selectedMonthIdx] ?? calendarMonths[0] ?? null;
  const todayDhakaCal = calendarQ.data?.todayDhaka ?? summary?.todayDhaka ?? "";

  return (
    <div className="space-y-6">
      {/* Page Header — Clinical Daylight v2 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-headline text-[24px] leading-8 text-ink">HR &amp; Staff</h1>
          <Badge tone="neutral">
            Dhaka Date: {summary?.todayDhaka ? isoToShortDotDate(summary.todayDhaka) : "..."}
          </Badge>
        </div>
        <span className="text-xs font-medium text-muted">
          Fridays excluded from attendance %
        </span>
      </div>

      {notice && !selectedEmpId && !calendarEmpId && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* Top 3 Executive Summary Hero Gradient Cards (Clearly Differentiated from Employee Cards) */}
      <section aria-label="HR Executive Summary" className="grid gap-4 sm:grid-cols-3">
        {/* 1. Monthly Total Salary — Medical Blue Gradient */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#003580] via-[#0047AB] to-[#1D6CE0] p-5 text-white shadow-[0_12px_28px_-10px_rgba(0,71,171,0.5)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-[0.06em] text-blue-100/90">
                Monthly Total Salary
              </div>
              <div className="mt-2 font-headline text-[28px] leading-9 text-white tabular-nums sm:text-[30px]">
                {fmtMoney(summary?.monthlyTotalSalary ?? 0)}
              </div>
              <div className="mt-2 text-xs font-medium text-blue-100/80">
                Combined monthly payroll
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
              <Wallet className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* 2. Active Staff — Clinical Teal Gradient */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0D5C56] via-[#0F766E] to-[#149187] p-5 text-white shadow-[0_12px_28px_-10px_rgba(15,118,110,0.48)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-[0.06em] text-teal-100/90">
                Active Staff
              </div>
              <div className="mt-2 font-headline text-[28px] leading-9 text-white tabular-nums sm:text-[30px]">
                {activeCount}
              </div>
              <div className="mt-2 text-xs font-medium text-teal-100/80">
                Active clinic personnel
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
              <Users className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* 3. Present Today — Clinical Emerald Gradient */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#045E41] via-[#057A55] to-[#0E9F6E] p-5 text-white shadow-[0_12px_28px_-10px_rgba(5,122,85,0.48)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-[0.06em] text-emerald-100/90">
                Present Today
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-headline text-[28px] leading-9 text-white tabular-nums sm:text-[30px]">
                  {presentTodayCount} / {activeCount}
                </span>
                <span className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                  {presentPctToday}%
                </span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-white transition-all duration-500"
                  style={{ width: `${presentPctToday}%` }}
                />
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
              <CalendarCheck className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
          </div>
        </div>
      </section>

      {/* Distinct Staff Cards Section */}
      <section aria-label="Staff Directory" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="font-headline text-[17px] leading-6 text-ink">Staff Members</h2>
            <Badge tone="neutral">{activeCount}</Badge>
          </div>
          <span className="hidden text-xs text-muted sm:inline">
            Click a card for Salary &amp; Advance
          </span>
        </div>

        {(summary?.cards ?? []).length === 0 ? (
          <Card className="py-12 text-center text-sm text-muted">
            No employees added yet. Super Admin can add staff inside Admin Control.
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {(summary?.cards ?? []).map((emp, idx) => {
              const palette = CARD_PALETTES[idx % CARD_PALETTES.length]!;
              const isPresent = emp.todayStatus === "PRESENT";
              return (
                <div
                  key={emp.id}
                  className={`group flex flex-col overflow-hidden rounded-2xl border border-subtle bg-surface shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-all duration-150 hover:shadow-[0_10px_24px_-8px_rgba(15,23,42,0.12)] ${palette.hoverBorder}`}
                >
                  {/* Top Distinct Accent Bar */}
                  <div className={`h-1.5 w-full ${palette.bar}`} aria-hidden="true" />

                  {/* Clickable Main Card Body -> Simplified Salary & Advance Popup */}
                  <button
                    type="button"
                    onClick={() => openEmployeeModal(emp.id)}
                    className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/35"
                  >
                    {/* Soft Tinted Header Band with Vibrant Avatar */}
                    <div
                      className={`flex w-full items-start justify-between gap-3 border-b px-4 py-3.5 ${palette.headerTint}`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold tracking-wide shadow-sm ring-2 ${palette.avatar}`}
                        >
                          {getInitials(emp.fullName)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-bold leading-snug text-ink">
                            {emp.fullName}
                          </div>
                          <div className="mt-0.5 text-xs font-medium leading-snug text-muted">
                            {emp.designation}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 pt-0.5">
                        <Badge dot tone={isPresent ? "success" : "danger"}>
                          {isPresent ? "Present" : "Absent"}
                        </Badge>
                      </div>
                    </div>

                    {/* Salary & Open Advance Body */}
                    <div className="w-full flex-1 px-4 pt-4 pb-3">
                      <div className="flex items-end justify-between gap-3 rounded-xl border border-subtle/80 bg-surface-alt px-3.5 py-3">
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-muted">
                            Monthly Salary
                          </span>
                          <div className="mt-0.5 font-headline text-[20px] leading-6 text-ink tabular-nums">
                            {fmtMoney(emp.salary)}
                          </div>
                        </div>
                        {emp.openAdvanceBalance > 0 && (
                          <div className="text-right">
                            <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-warning">
                              Open Advance
                            </span>
                            <div className="mt-0.5 font-mono text-[13px] font-bold text-warning-soft-fg tabular-nums">
                              {fmtMoney(emp.openAdvanceBalance)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Isolated Action Footer (Zero Event Bubbling into Card Click!) */}
                  <div className="flex items-center justify-between gap-2 border-t border-subtle/70 bg-surface px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openAttendanceModal(emp.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-subtle bg-surface px-3 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
                    >
                      <CalendarDays className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      <span>Attendance History</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEmployeeModal(emp.id)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35 ${palette.link}`}
                    >
                      <span>Salary</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ===================== SIMPLIFIED EMPLOYEE SALARY & ADVANCE POPUP ===================== */}
      {/* Clean & focused: Monthly Salary + Attendance button, Running Salary Month, Salary Advance ONLY */}
      <Modal
        open={Boolean(selectedEmpId)}
        maxWidthClass="max-w-xl"
        title={
          detail && detail.employee.id === selectedEmpId
            ? `${detail.employee.fullName} — ${detail.employee.designation}`
            : "Loading employee..."
        }
        onClose={() => {
          setSelectedEmpId(null);
          setEditingAdv(null);
          setNotice(null);
        }}
      >
        {detailQ.isLoading || !detail || detail.employee.id !== selectedEmpId ? (
          <div className="py-10 text-center text-sm text-muted">Loading employee details...</div>
        ) : (
          <div className="space-y-5">
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {/* Monthly Salary + Dedicated Attendance Switch Button (Zero Attendance Clutter Here) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface-alt px-4 py-3.5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-muted">
                  Monthly Salary
                </div>
                <div className="mt-0.5 font-headline text-[22px] leading-7 text-ink tabular-nums">
                  {fmtMoney(detail.salary)}
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => openAttendanceModal(detail.employee.id)}
              >
                <CalendarDays className="h-4 w-4 text-accent" />
                <span>Attendance</span>
              </Button>
            </div>

            {/* Running Salary Month */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.05em] text-muted">
                <Banknote className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>Running Salary Month</span>
              </div>

              {!runningMonth ? (
                <div className="rounded-xl border border-subtle bg-surface-alt p-4 text-sm text-muted">
                  Salary becomes payable after this month completes.
                </div>
              ) : runningMonth.paid ? (
                <div className="rounded-xl border border-[var(--success-border)] bg-success-soft p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-bold text-success-soft-fg">
                        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                        <span>Salary Given — {runningMonth.label}</span>
                      </div>
                      <div className="text-xs text-success-soft-fg/90 tabular-nums">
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
                        <span>Delete Payout</span>
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 rounded-xl border border-subtle bg-surface-alt p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-muted">
                        Payable Salary Month
                      </div>
                      <div className="mt-0.5 text-base font-bold text-ink">
                        {runningMonth.label}
                      </div>
                    </div>
                    <Badge dot tone="warning">
                      Unpaid
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-subtle bg-surface p-3 text-center text-xs">
                    <div>
                      <div className="text-muted">Monthly Salary</div>
                      <div className="mt-1 font-mono text-sm font-bold text-ink tabular-nums">
                        {fmtMoney(runningMonth.baseSalary)}
                      </div>
                    </div>
                    <div>
                      <div className="text-warning">Advance Deduct</div>
                      <div className="mt-1 font-mono text-sm font-bold text-warning-soft-fg tabular-nums">
                        − {fmtMoney(runningMonth.advanceDeducted)}
                      </div>
                    </div>
                    <div>
                      <div className="text-accent">Remaining Pay</div>
                      <div className="mt-1 font-mono text-sm font-bold text-accent tabular-nums">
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
                      <span>
                        {busyKey === `sal-${runningMonth.year}-${runningMonth.month}`
                          ? "Paying Salary..."
                          : `Give Salary (${fmtMoney(runningMonth.netPayable ?? runningMonth.baseSalary)})`}
                      </span>
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Salary Advance Form & Open Advances */}
            <div className="space-y-3 border-t border-subtle pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.05em] text-muted">
                    Salary Advance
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
                  className="grid gap-2.5 rounded-xl border border-subtle bg-surface-alt p-3.5 sm:grid-cols-2"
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
                    className="font-mono"
                    required
                  />
                  <Input
                    label="Note (Optional)"
                    placeholder="Reason or note"
                    value={advNote}
                    onChange={(e) => setAdvNote(e.target.value)}
                  />
                  <div className="flex items-end">
                    <Button type="submit" disabled={advSaving} className="w-full">
                      {advSaving ? "Saving..." : "Give Advance"}
                    </Button>
                  </div>
                </form>
              )}

              {visibleAdvances.length === 0 ? (
                <div className="rounded-xl border border-dashed border-subtle py-4 text-center text-xs text-muted">
                  No open advances.
                </div>
              ) : (
                <div className="divide-y divide-subtle rounded-xl border border-subtle bg-surface text-xs">
                  {visibleAdvances.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div>
                        <span className="font-mono text-sm font-bold text-ink tabular-nums">
                          {fmtMoney(a.principalAmount)}
                        </span>
                        <span className="font-mono text-muted tabular-nums">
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
                            aria-label="Edit advance"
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
                            aria-label="Delete advance"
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

      {/* ===================== EDIT ADVANCE MODAL ===================== */}
      <Modal open={Boolean(editingAdv)} title="Edit Advance" onClose={() => setEditingAdv(null)}>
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
              className="font-mono"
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

      {/* ===================== DEDICATED ATTENDANCE & 6-MONTH CALENDAR POPUP ===================== */}
      <Modal
        open={Boolean(calendarEmpId)}
        maxWidthClass="max-w-2xl"
        title={
          calendarQ.data
            ? `Attendance — ${calendarQ.data.employee.fullName}`
            : "Attendance"
        }
        onClose={() => {
          setCalendarEmpId(null);
          setNotice(null);
        }}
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
          <div className="space-y-5">
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {/* Animated SVG Progress Rings: This Month % & Overall % */}
            {detail && detail.employee.id === calendarEmpId && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <AttendanceRing
                    label="This Month"
                    percentage={detail.attendance.thisMonth.percentage}
                    presentDays={detail.attendance.thisMonth.presentDays}
                    totalDays={detail.attendance.thisMonth.totalDays}
                    strokeColor="#0047AB"
                    trackColor="#DBEAFE"
                    textClass="text-accent"
                    surfaceClass="border-[#DBEAFE] bg-[#F8FBFF]"
                  />
                  <AttendanceRing
                    label="Overall"
                    percentage={detail.attendance.overall.percentage}
                    presentDays={detail.attendance.overall.presentDays}
                    totalDays={detail.attendance.overall.totalDays}
                    strokeColor="#057A55"
                    trackColor="#D1FAE5"
                    textClass="text-success"
                    surfaceClass="border-[#D1FAE5] bg-[#F6FEF9]"
                  />
                </div>

                {/* Today Status & Quick Present/Absent Toggle Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface-alt px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-bold uppercase tracking-[0.05em] text-muted">
                      Today ({isoToShortDotDate(detail.todayDhaka)})
                    </span>
                    <Badge dot tone={detail.todayStatus === "PRESENT" ? "success" : "danger"}>
                      {detail.todayStatus === "PRESENT" ? "Present" : "Absent"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant={detail.todayStatus === "PRESENT" ? "danger" : "success"}
                        disabled={busyKey === "att"}
                        onClick={() => void handleToggleTodayAttendance()}
                      >
                        {detail.todayStatus === "PRESENT" ? (
                          <>
                            <UserX className="h-3.5 w-3.5" />
                            <span>Mark Absent</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>Mark Present</span>
                          </>
                        )}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => openEmployeeModal(detail.employee.id)}
                    >
                      <Banknote className="h-3.5 w-3.5 text-accent" />
                      <span>Salary</span>
                    </Button>
                  </div>
                </div>
              </>
            )}

            {/* 6-Month Selector Pills */}
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {calendarMonths.map((m, idx) => (
                  <button
                    key={`${m.year}-${m.month}`}
                    type="button"
                    onClick={() => setSelectedMonthIdx(idx)}
                    className={`inline-flex h-8 items-center rounded-lg border px-3 text-xs font-bold transition-colors duration-150 ${
                      idx === selectedMonthIdx
                        ? "border-accent bg-accent text-white shadow-[0_2px_6px_rgba(0,71,171,0.28)]"
                        : "border-subtle bg-surface text-ink hover:bg-surface-alt"
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                ))}
              </div>

              {/* Selected Month Stat Summary */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded-xl border border-subtle bg-surface-alt p-2.5 text-center">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">
                    Working
                  </div>
                  <div className="mt-0.5 font-headline text-[18px] text-ink tabular-nums">
                    {activeCalendarMonth.workingDays}
                  </div>
                </div>
                <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-2.5 text-center">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-[#057A55]">
                    Present
                  </div>
                  <div className="mt-0.5 font-headline text-[18px] text-[#065F46] tabular-nums">
                    {activeCalendarMonth.presentDays}
                  </div>
                </div>
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-center">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-[#C81E1E]">
                    Absent
                  </div>
                  <div className="mt-0.5 font-headline text-[18px] text-[#991B1B] tabular-nums">
                    {activeCalendarMonth.absentDays}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-100/80 p-2.5 text-center">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-600">
                    Fridays
                  </div>
                  <div className="mt-0.5 font-headline text-[18px] text-slate-700 tabular-nums">
                    {activeCalendarMonth.fridayCount}
                  </div>
                </div>
                <div className="col-span-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-2.5 text-center sm:col-span-1">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-accent">
                    Rate
                  </div>
                  <div className="mt-0.5 font-headline text-[18px] text-accent tabular-nums">
                    {activeCalendarMonth.percentage}%
                  </div>
                </div>
              </div>

              {/* Vivid Professional Sun–Sat Calendar Grid */}
              <div className="rounded-xl border border-subtle bg-surface p-3.5 sm:p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-ink">{activeCalendarMonth.label}</div>
                  <div className="font-mono text-[11px] text-muted">Dhaka TZ (UTC+6)</div>
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center">
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      className={`pb-1 text-[11px] font-bold uppercase tracking-wide ${
                        wd === "Fri" ? "text-slate-500" : "text-muted"
                      }`}
                    >
                      {wd}
                    </div>
                  ))}

                  {Array.from({ length: activeCalendarMonth.leadingEmptySlots }).map((_, i) => (
                    <div key={`empty-${i}`} className="h-11 rounded-lg bg-transparent sm:h-12" />
                  ))}

                  {activeCalendarMonth.days.map((d) => {
                    const isToday = d.date === todayDhakaCal;
                    const styleClass =
                      d.status === "PRESENT"
                        ? "border-[#047857] bg-[#059669] text-white shadow-[0_1px_2px_rgba(5,150,105,0.28)]"
                        : d.status === "ABSENT"
                          ? "border-[#BE123C] bg-[#E11D48] text-white shadow-[0_1px_2px_rgba(225,29,72,0.25)]"
                          : d.status === "FRIDAY"
                            ? "border-slate-300/90 bg-slate-200/80 text-slate-600"
                            : "border-slate-200/60 bg-slate-50 text-slate-400";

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
                        title={`${isoToShortDotDate(d.date)}${isToday ? " (Today)" : ""}: ${d.status}`}
                        className={`relative flex h-11 flex-col items-center justify-center rounded-lg border text-xs font-bold tabular-nums sm:h-12 ${styleClass} ${
                          isToday ? "ring-2 ring-[#0047AB] ring-offset-2" : ""
                        }`}
                      >
                        {isToday && (
                          <span
                            aria-hidden="true"
                            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-white ring-1 ring-[#0047AB]"
                          />
                        )}
                        <span className="leading-none">{d.day}</span>
                        {badgeText && (
                          <span className="mt-0.5 text-[10px] font-semibold leading-none opacity-90">
                            {badgeText}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Calendar Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <span className="h-3 w-3 rounded bg-[#059669]" />
                    Present
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <span className="h-3 w-3 rounded bg-[#E11D48]" />
                    Absent
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <span className="h-3 w-3 rounded border border-slate-300 bg-slate-200" />
                    Friday Off
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <span className="h-3 w-3 rounded border border-slate-300 bg-white ring-2 ring-[#0047AB]" />
                    Today
                  </span>
                </div>
                <span>Rolling 6-month history</span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
