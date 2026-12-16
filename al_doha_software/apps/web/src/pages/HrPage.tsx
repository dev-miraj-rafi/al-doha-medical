import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EMPLOYMENT_STATUSES, PERMISSIONS } from "@aldoha/shared";
import {
  CheckCircle2,
  CreditCard,
  Edit3,
  Lock,
  Plus,
  RefreshCw,
  UserCheck,
  Wallet,
} from "lucide-react";
import { Alert, Badge, Button, Card, Input, Modal, Select } from "../components/ui/Primitives";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";

type HrTab = "employees" | "attendance" | "advances" | "payroll";

interface EmployeeItem {
  id: string;
  employeeCode: string;
  fullName: string;
  phone: string | null;
  address: string | null;
  designation: string;
  joiningDate: string;
  employmentStatus: "ACTIVE" | "INACTIVE" | "TERMINATED";
  zkDeviceUserId: string | null;
  activeSalary: {
    id: string;
    baseSalary: number;
    allowancesTotal: number;
    allowances: Array<{ name: string; amount: number }>;
    effectiveFrom: string;
  } | null;
  openAdvanceBalance: number;
}

interface SalaryStructureItem {
  id: string;
  baseSalary: number;
  allowances: Array<{ name: string; amount: number }>;
  allowancesTotal: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdByName: string | null;
}

interface AdvanceItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation: string;
  advanceDate: string;
  principalAmount: number;
  remainingBalance: number;
  status: "OPEN" | "PARTIALLY_SETTLED" | "SETTLED";
  notes: string | null;
  repayments: Array<{
    id: string;
    repaymentDate: string;
    amount: number;
    method: "PAYROLL_DEDUCTION" | "CASH_RETURN";
    notes: string | null;
    payrollPeriod: string | null;
  }>;
}

interface AttendanceMonthlyResponse {
  year: number;
  month: number;
  totalCalendarDays: number;
  employees: Array<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    employmentStatus: string;
    zkDeviceUserId: string | null;
    totalPresentDays: number;
    totalAbsentDays: number;
    days: Record<string, { id: string; status: "PRESENT" | "ABSENT"; isManuallyCorrected: boolean }>;
  }>;
  corrections: Array<{
    id: string;
    employeeCode: string;
    employeeName: string;
    workDate: string;
    beforeStatus: "PRESENT" | "ABSENT";
    afterStatus: "PRESENT" | "ABSENT";
    reason: string;
    correctedByName: string | null;
    correctedAt: string;
  }>;
}

interface PayrollCycleSummary {
  id: string;
  year: number;
  month: number;
  status: "DRAFT" | "APPROVED" | "CLOSED";
  employeeCount: number;
  totalNetPay: number;
  totalPaid: number;
  totalRemaining: number;
}

interface PayrollCycleDetail {
  cycle: {
    id: string;
    year: number;
    month: number;
    status: "DRAFT" | "APPROVED" | "CLOSED";
    approvedByName: string | null;
    approvedAt: string | null;
    closedByName: string | null;
    closedAt: string | null;
  };
  items: Array<{
    id: string;
    employeeId: string;
    employeeCode: string;
    employeeName: string;
    designation: string;
    totalPresentDays: number;
    baseSalarySnap: number;
    allowancesSnap: number;
    attendanceAdjustment: number;
    advanceDeduction: number;
    otherDeductions: number;
    netPay: number;
    paidAmount: number;
    remainingPayable: number;
    plannedAdvanceDeductions: Array<{ advanceId: string; amount: number }>;
    openAdvances: Array<{
      id: string;
      advanceDate: string;
      principalAmount: number;
      remainingBalance: number;
      status: string;
    }>;
    advanceRepayments: Array<{ id: string; advanceDate: string; amount: number }>;
    payments: Array<{
      id: string;
      paymentDate: string;
      amount: number;
      notes: string | null;
      recordedByName: string | null;
    }>;
  }>;
}

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtMoney(n: number | undefined | null): string {
  return Number(n ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function HrPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const canView = hasPermission(PERMISSIONS.HR_VIEW);
  const canManage = hasPermission(PERMISSIONS.HR_MANAGE);
  const canManageSalaryStructure = hasPermission(PERMISSIONS.SETTINGS_MANAGE);

  const [tab, setTab] = useState<HrTab>("employees");
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  // Employee modal state
  const [empSearch, setEmpSearch] = useState("");
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeItem | null>(null);
  const [empCode, setEmpCode] = useState("");
  const [empName, setEmpName] = useState("");
  const [empDesignation, setEmpDesignation] = useState("");
  const [empPhone, setEmpPhone] = useState("");
  const [empAddress, setEmpAddress] = useState("");
  const [empJoiningDate, setEmpJoiningDate] = useState(todayYmd());
  const [empStatus, setEmpStatus] = useState<"ACTIVE" | "INACTIVE" | "TERMINATED">("ACTIVE");
  const [empZkId, setEmpZkId] = useState("");

  // Salary Structure modal state
  const [salaryModalEmp, setSalaryModalEmp] = useState<EmployeeItem | null>(null);
  const [ssEffectiveFrom, setSsEffectiveFrom] = useState(todayYmd());
  const [ssBaseSalary, setSsBaseSalary] = useState("");
  const [ssAllowanceName, setSsAllowanceName] = useState("Transport & Food");
  const [ssAllowanceAmount, setSsAllowanceAmount] = useState("0");

  // Attendance state
  const nowDt = new Date();
  const [attYear, setAttYear] = useState(String(nowDt.getUTCFullYear()));
  const [attMonth, setAttMonth] = useState(String(nowDt.getUTCMonth() + 1));
  const [attWorkDate, setAttWorkDate] = useState(todayYmd());
  const [attMarkTarget, setAttMarkTarget] = useState<{
    employeeId: string;
    employeeName: string;
    workDate: string;
    existingStatus?: "PRESENT" | "ABSENT";
  } | null>(null);
  const [attTargetStatus, setAttTargetStatus] = useState<"PRESENT" | "ABSENT">("PRESENT");
  const [attReason, setAttReason] = useState("");

  // Advances state
  const [advEmpId, setAdvEmpId] = useState("");
  const [advDate, setAdvDate] = useState(todayYmd());
  const [advAmount, setAdvAmount] = useState("");
  const [advNotes, setAdvNotes] = useState("");
  const [cashReturnAdv, setCashReturnAdv] = useState<AdvanceItem | null>(null);
  const [cashReturnDate, setCashReturnDate] = useState(todayYmd());
  const [cashReturnAmt, setCashReturnAmt] = useState("");
  const [cashReturnNotes, setCashReturnNotes] = useState("");

  // Payroll state
  const [newCycleYear, setNewCycleYear] = useState(String(nowDt.getUTCFullYear()));
  const [newCycleMonth, setNewCycleMonth] = useState(String(nowDt.getUTCMonth() + 1));
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");
  const [editingPayrollItem, setEditingPayrollItem] = useState<
    PayrollCycleDetail["items"][number] | null
  >(null);
  const [editAttAdj, setEditAttAdj] = useState("0");
  const [editOtherDed, setEditOtherDed] = useState("0");
  const [editPlannedDeds, setEditPlannedDeds] = useState<Record<string, string>>({});
  const [paySalaryItem, setPaySalaryItem] = useState<PayrollCycleDetail["items"][number] | null>(
    null
  );
  const [salaryPayDate, setSalaryPayDate] = useState(todayYmd());
  const [salaryPayAmount, setSalaryPayAmount] = useState("");
  const [salaryPayNotes, setSalaryPayNotes] = useState("");

  // Queries
  const employeesQuery = useQuery({
    queryKey: ["hr", "employees", empSearch],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (empSearch.trim()) sp.set("search", empSearch.trim());
      return apiFetch<{ employees: EmployeeItem[] }>(`/api/hr/employees?${sp.toString()}`);
    },
    enabled: canView,
  });

  const salaryHistoryQuery = useQuery({
    queryKey: ["hr", "salary-structures", salaryModalEmp?.id],
    queryFn: () =>
      apiFetch<{ structures: SalaryStructureItem[] }>(
        `/api/hr/employees/${salaryModalEmp!.id}/salary-structures`
      ),
    enabled: canView && Boolean(salaryModalEmp),
  });

  const attendanceQuery = useQuery({
    queryKey: ["hr", "attendance", attYear, attMonth],
    queryFn: () =>
      apiFetch<AttendanceMonthlyResponse>(
        `/api/hr/attendance/monthly?year=${attYear}&month=${attMonth}`
      ),
    enabled: canView && tab === "attendance",
  });

  const advancesQuery = useQuery({
    queryKey: ["hr", "advances"],
    queryFn: () => apiFetch<{ advances: AdvanceItem[] }>("/api/hr/advances"),
    enabled: canView && tab === "advances",
  });

  const cyclesQuery = useQuery({
    queryKey: ["hr", "payroll-cycles"],
    queryFn: () => apiFetch<{ cycles: PayrollCycleSummary[] }>("/api/hr/payroll/cycles"),
    enabled: canView && tab === "payroll",
  });

  const activeCycleId = selectedCycleId || cyclesQuery.data?.cycles[0]?.id || "";
  const cycleDetailQuery = useQuery({
    queryKey: ["hr", "payroll-cycle", activeCycleId],
    queryFn: () => apiFetch<PayrollCycleDetail>(`/api/hr/payroll/cycles/${activeCycleId}`),
    enabled: canView && tab === "payroll" && Boolean(activeCycleId),
  });

  const invalidateHr = () => {
    void qc.invalidateQueries({ queryKey: ["hr"] });
  };

  // Mutations
  const saveEmpMut = useMutation({
    mutationFn: () => {
      const payload = {
        employeeCode: !editingEmp && empCode.trim() ? empCode.trim() : undefined,
        fullName: empName,
        phone: empPhone || null,
        address: empAddress || null,
        designation: empDesignation,
        joiningDate: empJoiningDate,
        employmentStatus: empStatus,
        zkDeviceUserId: empZkId || null,
      };
      if (editingEmp) {
        return apiFetch(`/api/hr/employees/${editingEmp.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch("/api/hr/employees", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      setFeedback({ tone: "success", message: editingEmp ? "Employee updated." : "Employee added." });
      setEmpModalOpen(false);
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const saveSalaryStructMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/hr/employees/${salaryModalEmp!.id}/salary-structures`, {
        method: "POST",
        body: JSON.stringify({
          baseSalary: Number(ssBaseSalary),
          effectiveFrom: ssEffectiveFrom,
          allowances:
            Number(ssAllowanceAmount) > 0
              ? [{ name: ssAllowanceName || "Allowance", amount: Number(ssAllowanceAmount) }]
              : [],
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Effective-dated salary structure saved." });
      setSsBaseSalary("");
      setSsAllowanceAmount("0");
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const bulkAttendanceMut = useMutation({
    mutationFn: (status: "PRESENT" | "ABSENT") => {
      const activeEmps = (employeesQuery.data?.employees ?? []).filter(
        (e) => e.employmentStatus === "ACTIVE"
      );
      return apiFetch("/api/hr/attendance/bulk-mark", {
        method: "POST",
        body: JSON.stringify({
          workDate: attWorkDate,
          entries: activeEmps.map((e) => ({ employeeId: e.id, status })),
        }),
      });
    },
    onSuccess: () => {
      setFeedback({
        tone: "success",
        message: `Unmarked active staff marked for ${attWorkDate}.`,
      });
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const markSingleAttendanceMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/hr/attendance/mark", {
        method: "PUT",
        body: JSON.stringify({
          employeeId: attMarkTarget!.employeeId,
          workDate: attMarkTarget!.workDate,
          status: attTargetStatus,
          reason: attReason || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Attendance updated." });
      setAttMarkTarget(null);
      setAttReason("");
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const issueAdvanceMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/hr/advances", {
        method: "POST",
        body: JSON.stringify({
          employeeId: advEmpId,
          advanceDate: advDate,
          principalAmount: Number(advAmount),
          notes: advNotes || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Salary advance recorded." });
      setAdvAmount("");
      setAdvNotes("");
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const cashReturnMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/hr/advances/${cashReturnAdv!.id}/cash-return`, {
        method: "POST",
        body: JSON.stringify({
          repaymentDate: cashReturnDate,
          amount: Number(cashReturnAmt),
          notes: cashReturnNotes || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Advance cash return recorded." });
      setCashReturnAdv(null);
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const createCycleMut = useMutation({
    mutationFn: () =>
      apiFetch<{ cycle: { id: string } }>("/api/hr/payroll/cycles", {
        method: "POST",
        body: JSON.stringify({ year: Number(newCycleYear), month: Number(newCycleMonth) }),
      }),
    onSuccess: (data) => {
      setFeedback({ tone: "success", message: "Draft payroll cycle created." });
      setSelectedCycleId(data.cycle.id);
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const refreshCycleMut = useMutation({
    mutationFn: () => apiFetch(`/api/hr/payroll/cycles/${activeCycleId}/refresh`, { method: "POST" }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Attendance & salary structures refreshed." });
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const saveDraftItemMut = useMutation({
    mutationFn: () => {
      const plannedAdvanceDeductions = Object.entries(editPlannedDeds)
        .map(([advanceId, val]) => ({ advanceId, amount: Number(val) }))
        .filter((d) => d.amount > 0);
      return apiFetch(
        `/api/hr/payroll/cycles/${activeCycleId}/items/${editingPayrollItem!.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            attendanceAdjustment: Number(editAttAdj || 0),
            otherDeductions: Number(editOtherDed || 0),
            plannedAdvanceDeductions,
          }),
        }
      );
    },
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Draft payroll deductions updated." });
      setEditingPayrollItem(null);
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const approveCycleMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/hr/payroll/cycles/${activeCycleId}/approve`, { method: "POST" }),
    onSuccess: () => {
      setFeedback({
        tone: "success",
        message: "Payroll cycle APPROVED, snapshots frozen, and advance deductions settled.",
      });
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const paySalaryMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/hr/payroll/items/${paySalaryItem!.id}/payments`, {
        method: "POST",
        body: JSON.stringify({
          paymentDate: salaryPayDate,
          amount: Number(salaryPayAmount),
          notes: salaryPayNotes || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Salary payment recorded." });
      setPaySalaryItem(null);
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const closeCycleMut = useMutation({
    mutationFn: () => apiFetch(`/api/hr/payroll/cycles/${activeCycleId}/close`, { method: "POST" }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Payroll cycle CLOSED." });
      invalidateHr();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  if (!canView) {
    return (
      <Alert tone="danger">
        Access denied. HR & Payroll is restricted to Management and Super Admin.
      </Alert>
    );
  }

  const employees = employeesQuery.data?.employees ?? [];

  const openNewEmployeeModal = () => {
    setEditingEmp(null);
    setEmpCode("");
    setEmpName("");
    setEmpDesignation("");
    setEmpPhone("");
    setEmpAddress("");
    setEmpJoiningDate(todayYmd());
    setEmpStatus("ACTIVE");
    setEmpZkId("");
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp: EmployeeItem) => {
    setEditingEmp(emp);
    setEmpCode(emp.employeeCode);
    setEmpName(emp.fullName);
    setEmpDesignation(emp.designation);
    setEmpPhone(emp.phone ?? "");
    setEmpAddress(emp.address ?? "");
    setEmpJoiningDate(emp.joiningDate);
    setEmpStatus(emp.employmentStatus);
    setEmpZkId(emp.zkDeviceUserId ?? "");
    setEmpModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink">HR, Attendance & Payroll</h1>
        <p className="text-xs text-muted">
          Staff directory, Present/Absent daily attendance, Salary Advances (single-deduction
          lock), and immutable monthly payroll snapshots.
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

      <div className="flex flex-wrap gap-2 border-b border-subtle pb-2">
        {(
          [
            ["employees", "Employees & Salaries"],
            ["attendance", "Attendance (Present / Absent)"],
            ["advances", "Salary Advances"],
            ["payroll", "Monthly Payroll"],
          ] as Array<[HrTab, string]>
        ).map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant={tab === id ? "primary" : "secondary"}
            onClick={() => setTab(id)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* TAB 1: EMPLOYEES & SALARIES */}
      {tab === "employees" && (
        <Card
          title="Employee Directory & Salary Structures"
          actions={
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search name, code, ZK ID..."
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                className="rounded border border-subtle bg-surface px-3 py-1.5 text-xs"
              />
              {canManage && (
                <Button size="sm" onClick={openNewEmployeeModal}>
                  <Plus className="h-3.5 w-3.5" /> Add Employee
                </Button>
              )}
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-subtle text-muted">
                <tr>
                  <th className="py-2">Code</th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Designation</th>
                  <th className="py-2">ZK User ID</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Base + Allowances</th>
                  <th className="py-2 text-right">Open Advance</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp.id} className="border-b border-subtle/50">
                    <td className="py-2 font-mono">{emp.employeeCode}</td>
                    <td className="py-2 font-medium text-ink">{emp.fullName}</td>
                    <td className="py-2">{emp.designation}</td>
                    <td className="py-2 font-mono text-muted">{emp.zkDeviceUserId ?? "-"}</td>
                    <td className="py-2">
                      <Badge tone={emp.employmentStatus === "ACTIVE" ? "success" : "neutral"}>
                        {emp.employmentStatus}
                      </Badge>
                    </td>
                    <td className="py-2 text-right font-medium">
                      {emp.activeSalary
                        ? `${fmtMoney(emp.activeSalary.baseSalary)} + ${fmtMoney(emp.activeSalary.allowancesTotal)}`
                        : "Not Configured"}
                    </td>
                    <td className="py-2 text-right text-warning font-semibold">
                      {fmtMoney(emp.openAdvanceBalance)}
                    </td>
                    <td className="py-2 text-right space-x-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSalaryModalEmp(emp);
                          setSsBaseSalary(String(emp.activeSalary?.baseSalary ?? ""));
                        }}
                      >
                        <Wallet className="h-3 w-3" /> Salary
                      </Button>
                      {canManage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditEmployeeModal(emp)}
                        >
                          <Edit3 className="h-3 w-3" /> Edit
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 2: ATTENDANCE (PRESENT / ABSENT ONLY) */}
      {tab === "attendance" && (
        <div className="space-y-4">
          <Card
            title="Monthly Present / Absent Summary"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={2020}
                  max={2100}
                  value={attYear}
                  onChange={(e) => setAttYear(e.target.value)}
                  className="w-20 rounded border border-subtle bg-surface px-2 py-1 text-xs"
                />
                <select
                  value={attMonth}
                  onChange={(e) => setAttMonth(e.target.value)}
                  className="rounded border border-subtle bg-surface px-2 py-1 text-xs"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={String(m)}>
                      Month {m}
                    </option>
                  ))}
                </select>
                {canManage && (
                  <>
                    <input
                      type="date"
                      value={attWorkDate}
                      onChange={(e) => setAttWorkDate(e.target.value)}
                      className="rounded border border-subtle bg-surface px-2 py-1 text-xs"
                    />
                    <Button
                      size="sm"
                      disabled={bulkAttendanceMut.isPending}
                      onClick={() => bulkAttendanceMut.mutate("PRESENT")}
                    >
                      <UserCheck className="h-3.5 w-3.5" /> Mark Date Present
                    </Button>
                  </>
                )}
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-2">Code</th>
                    <th className="py-2">Employee</th>
                    <th className="py-2">ZK User ID</th>
                    <th className="py-2 text-right">Total Present Days</th>
                    <th className="py-2 text-right">Total Absent Days</th>
                    <th className="py-2">Status on {attWorkDate}</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(attendanceQuery.data?.employees ?? []).map((emp) => {
                    const dayRec = emp.days[attWorkDate];
                    return (
                      <tr key={emp.employeeId} className="border-b border-subtle/50">
                        <td className="py-2 font-mono">{emp.employeeCode}</td>
                        <td className="py-2 font-medium text-ink">{emp.fullName}</td>
                        <td className="py-2 font-mono text-muted">{emp.zkDeviceUserId ?? "-"}</td>
                        <td className="py-2 text-right font-bold text-success">
                          {emp.totalPresentDays}
                        </td>
                        <td className="py-2 text-right text-danger">{emp.totalAbsentDays}</td>
                        <td className="py-2">
                          {dayRec ? (
                            <Badge tone={dayRec.status === "PRESENT" ? "success" : "danger"}>
                              {dayRec.status}
                              {dayRec.isManuallyCorrected ? " (Edited)" : ""}
                            </Badge>
                          ) : (
                            <Badge>Unmarked</Badge>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          {canManage && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setAttMarkTarget({
                                  employeeId: emp.employeeId,
                                  employeeName: emp.fullName,
                                  workDate: attWorkDate,
                                  existingStatus: dayRec?.status,
                                });
                                setAttTargetStatus(
                                  dayRec?.status === "PRESENT" ? "ABSENT" : "PRESENT"
                                );
                                setAttReason("");
                              }}
                            >
                              {dayRec ? "Correct Status" : "Mark Day"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {(attendanceQuery.data?.corrections ?? []).length > 0 && (
            <Card title="Attendance Correction Audit Log">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-subtle text-muted">
                    <tr>
                      <th className="py-2">Date</th>
                      <th className="py-2">Employee</th>
                      <th className="py-2">Change</th>
                      <th className="py-2">Reason</th>
                      <th className="py-2">Corrected By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendanceQuery.data!.corrections.map((c) => (
                      <tr key={c.id} className="border-b border-subtle/40">
                        <td className="py-1.5">{c.workDate}</td>
                        <td className="py-1.5">{c.employeeName}</td>
                        <td className="py-1.5">
                          {c.beforeStatus} &rarr; <strong>{c.afterStatus}</strong>
                        </td>
                        <td className="py-1.5">{c.reason}</td>
                        <td className="py-1.5 text-muted">{c.correctedByName ?? "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: SALARY ADVANCES */}
      {tab === "advances" && (
        <div className="space-y-4">
          {canManage && (
            <Card title="Issue Salary Advance">
              <form
                className="grid grid-cols-1 gap-3 md:grid-cols-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  issueAdvanceMut.mutate();
                }}
              >
                <Select
                  label="Employee"
                  value={advEmpId}
                  onChange={(e) => setAdvEmpId(e.target.value)}
                  required
                >
                  <option value="">Select employee...</option>
                  {employees
                    .filter((e) => e.employmentStatus === "ACTIVE")
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.employeeCode} — {e.fullName}
                      </option>
                    ))}
                </Select>
                <Input
                  label="Advance Date"
                  type="date"
                  value={advDate}
                  onChange={(e) => setAdvDate(e.target.value)}
                  required
                />
                <Input
                  label="Principal Amount"
                  type="number"
                  step="0.01"
                  min="1"
                  value={advAmount}
                  onChange={(e) => setAdvAmount(e.target.value)}
                  required
                />
                <Input
                  label="Notes"
                  value={advNotes}
                  onChange={(e) => setAdvNotes(e.target.value)}
                />
                <div className="md:col-span-4">
                  <Button type="submit" disabled={issueAdvanceMut.isPending}>
                    Issue Advance
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card title="Salary Advances & Repayment History">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">Employee</th>
                    <th className="py-2 text-right">Principal</th>
                    <th className="py-2 text-right">Remaining Due</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Repayments</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(advancesQuery.data?.advances ?? []).map((adv) => (
                    <tr key={adv.id} className="border-b border-subtle/50">
                      <td className="py-2">{adv.advanceDate}</td>
                      <td className="py-2 font-medium text-ink">
                        {adv.employeeName} <span className="text-muted">({adv.employeeCode})</span>
                      </td>
                      <td className="py-2 text-right">{fmtMoney(adv.principalAmount)}</td>
                      <td className="py-2 text-right font-bold text-warning">
                        {fmtMoney(adv.remainingBalance)}
                      </td>
                      <td className="py-2">
                        <Badge
                          tone={
                            adv.status === "SETTLED"
                              ? "success"
                              : adv.status === "PARTIALLY_SETTLED"
                                ? "warning"
                                : "danger"
                          }
                        >
                          {adv.status}
                        </Badge>
                      </td>
                      <td className="py-2 text-[11px] text-muted">
                        {adv.repayments.length === 0
                          ? "None yet"
                          : adv.repayments
                              .map(
                                (r) =>
                                  `${r.repaymentDate}: ${fmtMoney(r.amount)} (${r.method}${r.payrollPeriod ? ` ${r.payrollPeriod}` : ""})`
                              )
                              .join("; ")}
                      </td>
                      <td className="py-2 text-right">
                        {canManage && adv.status !== "SETTLED" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setCashReturnAdv(adv);
                              setCashReturnDate(todayYmd());
                              setCashReturnAmt(String(adv.remainingBalance));
                              setCashReturnNotes("");
                            }}
                          >
                            Cash Return
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: MONTHLY PAYROLL */}
      {tab === "payroll" && (
        <div className="space-y-4">
          <Card
            title="Monthly Payroll Cycles"
            actions={
              canManage && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={2020}
                    max={2100}
                    value={newCycleYear}
                    onChange={(e) => setNewCycleYear(e.target.value)}
                    className="w-20 rounded border border-subtle bg-surface px-2 py-1 text-xs"
                  />
                  <select
                    value={newCycleMonth}
                    onChange={(e) => setNewCycleMonth(e.target.value)}
                    className="rounded border border-subtle bg-surface px-2 py-1 text-xs"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={String(m)}>
                        Month {m}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    disabled={createCycleMut.isPending}
                    onClick={() => createCycleMut.mutate()}
                  >
                    <Plus className="h-3.5 w-3.5" /> Open Cycle
                  </Button>
                </div>
              )
            }
          >
            <div className="flex flex-wrap gap-2">
              {(cyclesQuery.data?.cycles ?? []).map((c) => (
                <Button
                  key={c.id}
                  size="sm"
                  variant={activeCycleId === c.id ? "primary" : "secondary"}
                  onClick={() => setSelectedCycleId(c.id)}
                >
                  {c.year}-{String(c.month).padStart(2, "0")} ({c.status})
                </Button>
              ))}
              {(cyclesQuery.data?.cycles ?? []).length === 0 && (
                <span className="text-xs text-muted">
                  No payroll cycles created yet. Open a cycle for the target month.
                </span>
              )}
            </div>
          </Card>

          {cycleDetailQuery.data && (
            <Card
              title={`Payroll ${cycleDetailQuery.data.cycle.year}-${String(cycleDetailQuery.data.cycle.month).padStart(2, "0")}`}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      cycleDetailQuery.data.cycle.status === "CLOSED"
                        ? "success"
                        : cycleDetailQuery.data.cycle.status === "APPROVED"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {cycleDetailQuery.data.cycle.status}
                  </Badge>
                  {canManage && cycleDetailQuery.data.cycle.status === "DRAFT" && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={refreshCycleMut.isPending}
                        onClick={() => refreshCycleMut.mutate()}
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Refresh Attendance
                      </Button>
                      <Button
                        size="sm"
                        disabled={approveCycleMut.isPending}
                        onClick={() => approveCycleMut.mutate()}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Lock Snapshots
                      </Button>
                    </>
                  )}
                  {canManage && cycleDetailQuery.data.cycle.status === "APPROVED" && (
                    <Button
                      size="sm"
                      disabled={closeCycleMut.isPending}
                      onClick={() => closeCycleMut.mutate()}
                    >
                      <Lock className="h-3.5 w-3.5" /> Close Cycle
                    </Button>
                  )}
                </div>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-subtle text-muted">
                    <tr>
                      <th className="py-2">Employee</th>
                      <th className="py-2 text-right">Present Days</th>
                      <th className="py-2 text-right">Base + Allow</th>
                      <th className="py-2 text-right">Att. Adj</th>
                      <th className="py-2 text-right">Adv. Ded</th>
                      <th className="py-2 text-right">Other Ded</th>
                      <th className="py-2 text-right">Net Pay</th>
                      <th className="py-2 text-right">Paid</th>
                      <th className="py-2 text-right">Payable</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cycleDetailQuery.data.items.map((item) => (
                      <tr key={item.id} className="border-b border-subtle/50">
                        <td className="py-2 font-medium text-ink">
                          {item.employeeName}{" "}
                          <span className="text-muted">({item.employeeCode})</span>
                        </td>
                        <td className="py-2 text-right font-semibold">{item.totalPresentDays}</td>
                        <td className="py-2 text-right">
                          {fmtMoney(item.baseSalarySnap + item.allowancesSnap)}
                        </td>
                        <td className="py-2 text-right">{fmtMoney(item.attendanceAdjustment)}</td>
                        <td className="py-2 text-right text-warning">
                          {fmtMoney(item.advanceDeduction)}
                        </td>
                        <td className="py-2 text-right">{fmtMoney(item.otherDeductions)}</td>
                        <td className="py-2 text-right font-bold">{fmtMoney(item.netPay)}</td>
                        <td className="py-2 text-right text-success">{fmtMoney(item.paidAmount)}</td>
                        <td className="py-2 text-right font-bold">
                          {fmtMoney(item.remainingPayable)}
                        </td>
                        <td className="py-2 text-right">
                          {canManage && cycleDetailQuery.data.cycle.status === "DRAFT" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setEditingPayrollItem(item);
                                setEditAttAdj(String(item.attendanceAdjustment));
                                setEditOtherDed(String(item.otherDeductions));
                                const map: Record<string, string> = {};
                                for (const pd of item.plannedAdvanceDeductions) {
                                  map[pd.advanceId] = String(pd.amount);
                                }
                                setEditPlannedDeds(map);
                              }}
                            >
                              Adjust / Deductions
                            </Button>
                          )}
                          {canManage &&
                            cycleDetailQuery.data.cycle.status === "APPROVED" &&
                            item.remainingPayable > 0 && (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setPaySalaryItem(item);
                                  setSalaryPayDate(todayYmd());
                                  setSalaryPayAmount(String(item.remainingPayable));
                                  setSalaryPayNotes("");
                                }}
                              >
                                <CreditCard className="h-3 w-3" /> Pay Salary
                              </Button>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* EMPLOYEE MODAL */}
      <Modal
        open={empModalOpen}
        title={editingEmp ? `Edit Employee — ${editingEmp.employeeCode}` : "Add Employee"}
        onClose={() => setEmpModalOpen(false)}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveEmpMut.mutate();
          }}
        >
          {!editingEmp && (
            <Input
              label="Employee Code (Optional — auto EMP-0001)"
              value={empCode}
              onChange={(e) => setEmpCode(e.target.value)}
            />
          )}
          <Input label="Full Name" value={empName} onChange={(e) => setEmpName(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Designation"
              value={empDesignation}
              onChange={(e) => setEmpDesignation(e.target.value)}
              required
            />
            <Input
              label="Joining Date"
              type="date"
              value={empJoiningDate}
              onChange={(e) => setEmpJoiningDate(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Phone" value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} />
            <Input
              label="ZKTeco User ID (Optional)"
              value={empZkId}
              onChange={(e) => setEmpZkId(e.target.value)}
            />
          </div>
          <Select
            label="Employment Status"
            value={empStatus}
            onChange={(e) =>
              setEmpStatus(e.target.value as (typeof EMPLOYMENT_STATUSES)[number])
            }
          >
            {EMPLOYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Input label="Address" value={empAddress} onChange={(e) => setEmpAddress(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEmpModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveEmpMut.isPending}>
              Save Employee
            </Button>
          </div>
        </form>
      </Modal>

      {/* SALARY STRUCTURE MODAL */}
      <Modal
        open={Boolean(salaryModalEmp)}
        title={`Salary Structure — ${salaryModalEmp?.fullName ?? ""}`}
        onClose={() => setSalaryModalEmp(null)}
      >
        <div className="space-y-4 text-xs">
          {canManageSalaryStructure ? (
            <form
              className="space-y-3 rounded border border-subtle p-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveSalaryStructMut.mutate();
              }}
            >
              <div className="font-semibold text-ink">Set New Effective Salary (Super Admin)</div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  label="Base Salary"
                  type="number"
                  step="0.01"
                  min="0"
                  value={ssBaseSalary}
                  onChange={(e) => setSsBaseSalary(e.target.value)}
                  required
                />
                <Input
                  label="Effective From"
                  type="date"
                  value={ssEffectiveFrom}
                  onChange={(e) => setSsEffectiveFrom(e.target.value)}
                  required
                />
                <Input
                  label="Allowance Name"
                  value={ssAllowanceName}
                  onChange={(e) => setSsAllowanceName(e.target.value)}
                />
                <Input
                  label="Allowance Amount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={ssAllowanceAmount}
                  onChange={(e) => setSsAllowanceAmount(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" disabled={saveSalaryStructMut.isPending}>
                Save Salary Structure
              </Button>
            </form>
          ) : (
            <Alert tone="info">
              Salary structure configuration is managed by Super Admin. History is read-only.
            </Alert>
          )}

          <div>
            <div className="mb-1 font-semibold text-ink">Salary History</div>
            <table className="w-full text-left">
              <thead className="border-b border-subtle text-muted">
                <tr>
                  <th className="py-1">Effective From</th>
                  <th className="py-1 text-right">Base</th>
                  <th className="py-1 text-right">Allowances</th>
                  <th className="py-1 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {(salaryHistoryQuery.data?.structures ?? []).map((s) => (
                  <tr key={s.id} className="border-b border-subtle/40">
                    <td className="py-1">{s.effectiveFrom}</td>
                    <td className="py-1 text-right">{fmtMoney(s.baseSalary)}</td>
                    <td className="py-1 text-right">{fmtMoney(s.allowancesTotal)}</td>
                    <td className="py-1 text-right font-semibold">
                      {fmtMoney(s.baseSalary + s.allowancesTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>

      {/* ATTENDANCE MARK / CORRECTION MODAL */}
      <Modal
        open={Boolean(attMarkTarget)}
        title={`Attendance — ${attMarkTarget?.employeeName ?? ""} (${attMarkTarget?.workDate ?? ""})`}
        onClose={() => setAttMarkTarget(null)}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            markSingleAttendanceMut.mutate();
          }}
        >
          <Select
            label="Status"
            value={attTargetStatus}
            onChange={(e) => setAttTargetStatus(e.target.value as "PRESENT" | "ABSENT")}
          >
            <option value="PRESENT">PRESENT</option>
            <option value="ABSENT">ABSENT</option>
          </Select>
          {attMarkTarget?.existingStatus && attMarkTarget.existingStatus !== attTargetStatus && (
            <Input
              label="Mandatory Correction Reason (Audited)"
              value={attReason}
              onChange={(e) => setAttReason(e.target.value)}
              minLength={3}
              required
            />
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAttMarkTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={markSingleAttendanceMut.isPending}>
              Save Attendance
            </Button>
          </div>
        </form>
      </Modal>

      {/* ADVANCE CASH RETURN MODAL */}
      <Modal
        open={Boolean(cashReturnAdv)}
        title={`Cash Return — ${cashReturnAdv?.employeeName ?? ""}`}
        onClose={() => setCashReturnAdv(null)}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            cashReturnMut.mutate();
          }}
        >
          <div className="text-xs text-muted">
            Remaining Balance: <strong>{fmtMoney(cashReturnAdv?.remainingBalance)}</strong>
          </div>
          <Input
            label="Repayment Date"
            type="date"
            value={cashReturnDate}
            onChange={(e) => setCashReturnDate(e.target.value)}
            required
          />
          <Input
            label="Cash Return Amount"
            type="number"
            step="0.01"
            min="0.01"
            max={cashReturnAdv?.remainingBalance}
            value={cashReturnAmt}
            onChange={(e) => setCashReturnAmt(e.target.value)}
            required
          />
          <Input
            label="Notes"
            value={cashReturnNotes}
            onChange={(e) => setCashReturnNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCashReturnAdv(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={cashReturnMut.isPending}>
              Record Cash Return
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT DRAFT PAYROLL DEDUCTIONS MODAL */}
      <Modal
        open={Boolean(editingPayrollItem)}
        title={`Draft Adjustments — ${editingPayrollItem?.employeeName ?? ""}`}
        onClose={() => setEditingPayrollItem(null)}
      >
        <form
          className="space-y-3 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            saveDraftItemMut.mutate();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Attendance Adjustment (+/-)"
              type="number"
              step="0.01"
              value={editAttAdj}
              onChange={(e) => setEditAttAdj(e.target.value)}
            />
            <Input
              label="Other Authorized Deductions"
              type="number"
              step="0.01"
              min="0"
              value={editOtherDed}
              onChange={(e) => setEditOtherDed(e.target.value)}
            />
          </div>

          {editingPayrollItem && editingPayrollItem.openAdvances.length > 0 && (
            <div className="space-y-2 rounded border border-subtle p-3">
              <div className="font-semibold text-ink">
                Open Salary Advances (Deducted once on Approval)
              </div>
              {editingPayrollItem.openAdvances.map((adv) => (
                <div key={adv.id} className="flex items-center justify-between gap-2">
                  <span>
                    {adv.advanceDate} (Rem: {fmtMoney(adv.remainingBalance)})
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={adv.remainingBalance}
                    value={editPlannedDeds[adv.id] ?? "0"}
                    onChange={(e) =>
                      setEditPlannedDeds((prev) => ({ ...prev, [adv.id]: e.target.value }))
                    }
                    className="w-28 rounded border border-subtle bg-surface px-2 py-1 text-right"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditingPayrollItem(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveDraftItemMut.isPending}>
              Save Draft Adjustments
            </Button>
          </div>
        </form>
      </Modal>

      {/* PAY SALARY MODAL */}
      <Modal
        open={Boolean(paySalaryItem)}
        title={`Pay Salary — ${paySalaryItem?.employeeName ?? ""}`}
        onClose={() => setPaySalaryItem(null)}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            paySalaryMut.mutate();
          }}
        >
          <div className="text-xs text-muted">
            Remaining Payable: <strong>{fmtMoney(paySalaryItem?.remainingPayable)}</strong>
          </div>
          <Input
            label="Payment Date"
            type="date"
            value={salaryPayDate}
            onChange={(e) => setSalaryPayDate(e.target.value)}
            required
          />
          <Input
            label="Payment Amount"
            type="number"
            step="0.01"
            min="0.01"
            max={paySalaryItem?.remainingPayable}
            value={salaryPayAmount}
            onChange={(e) => setSalaryPayAmount(e.target.value)}
            required
          />
          <Input
            label="Notes"
            value={salaryPayNotes}
            onChange={(e) => setSalaryPayNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPaySalaryItem(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={paySalaryMut.isPending}>
              Record Payment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
