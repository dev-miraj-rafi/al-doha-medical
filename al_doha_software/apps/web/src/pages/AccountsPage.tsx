import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import {
  Banknote,
  Calculator,
  CalendarDays,
  History,
  LayoutDashboard,
  Pencil,
  PlusCircle,
  Receipt,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { isoToShortDotDate } from "../lib/dateFormat";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
} from "../components/ui/Primitives";

type AccountsTab = "OVERVIEW" | "ADD" | "COLLECTION" | "EXPENSE" | "HISTORY";
type HistoryMode = "year" | "month" | "date";

const EXPENSE_PRESETS = [
  "Snacks / Tea & Coffee",
  "Paper",
  "Office Equipment",
  "Report Delivery Cost",
  "Water Bill",
  "Internet Bill",
  "Office Rent",
  "Reagents Bill",
] as const;

interface TypeBreakdown {
  medicalTypeId: string;
  medicalTypeName: string;
  passengers: number;
  amount: number;
}

interface PeriodSummary {
  totalCollection: number;
  totalExpense: number;
  totalBilling: number;
  totalPassengers: number;
  passengersByType: TypeBreakdown[];
}

interface ReferenceDueRow {
  referenceId: string;
  name: string;
  officeName: string | null;
  phone: string | null;
  isActive: boolean;
  openingBalance: number;
  totalBill: number;
  totalPaid: number;
  due: number;
  todayPassengers?: number;
  todayBilling?: number;
  todayCollection?: number;
}

interface OverviewResponse {
  selectedDate: string;
  todayDhaka: string;
  totalCashInHand: number;
  totalReferenceDue: number;
  allTimeTotalPassengers?: number;
  daily: PeriodSummary;
  references: ReferenceDueRow[];
}

interface HistoryResponse {
  mode: HistoryMode;
  selectedValue: string;
  label: string;
  startDate: string;
  endDate: string;
  todayDhaka: string;
  overall: {
    totalPassengers: number;
    totalDue: number;
    totalCashInHand: number;
  };
  period: PeriodSummary & {
    profit: number;
    expectedProfit: number;
  };
  references: Array<{
    referenceId: string;
    name: string;
    passengers: number;
    billing: number;
    collection: number;
    currentDue: number;
  }>;
  entries: Array<{
    id: string;
    businessDate: string;
    referenceName: string;
    medicalTypeName: string;
    passengerCount: number;
    totalAmount: number;
  }>;
  collections: Array<{
    id: string;
    paymentDate: string;
    referenceName: string;
    amount: number;
  }>;
  expenses: Array<{
    id: string;
    expenseDate: string;
    description: string;
    amount: number;
    sourceType: string;
  }>;
}

interface OptionsResponse {
  todayDhaka: string;
  references: Array<{ id: string; name: string; currentDue: number }>;
  medicalTypes: Array<{ id: string; name: string; currentPrice: number | null }>;
}

interface AccountEntryItem {
  id: string;
  businessDate: string;
  referenceId: string;
  referenceName: string;
  medicalTypeId: string;
  medicalTypeName: string;
  passengerCount: number;
  unitPrice: number;
  totalAmount: number;
}

interface CashCollectionItem {
  id: string;
  paymentDate: string;
  referenceId: string;
  referenceName: string;
  amount: number;
  note: string | null;
}

interface ExpenseItem {
  id: string;
  expenseDate: string;
  description: string;
  amount: number;
  sourceType: "MANUAL" | "HR_ADVANCE" | "HR_SALARY" | string;
  sourceRefId: string | null;
}

interface RefHistoryResponse {
  reference: { id: string; name: string; phone: string | null };
  summary: { openingBalance: number; totalBill: number; totalPaid: number; due: number };
  entries: AccountEntryItem[];
  collections: CashCollectionItem[];
}

interface DeleteConfirmTarget {
  kind: "ENTRY" | "COLLECTION" | "EXPENSE";
  id: string;
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  isHrLinked?: boolean;
}

function fmtMoney(n: number): string {
  return `৳ ${Number(n || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function sanitizeWholePositive(raw: string): string {
  return raw.replace(/\D/g, "");
}

function sanitizeDecimalPositive(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
}

export function AccountsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.ACCOUNTS_MANAGE);

  const [tab, setTab] = useState<AccountsTab>("OVERVIEW");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Add Accounts form (keyboard-only positive integer)
  const [entryDate, setEntryDate] = useState("");
  const [entryRefId, setEntryRefId] = useState("");
  const [entryTypeId, setEntryTypeId] = useState("");
  const [entryCount, setEntryCount] = useState("1");
  const [entrySaving, setEntrySaving] = useState(false);

  // Cash Collection form (keyboard-only positive number)
  const [colDate, setColDate] = useState("");
  const [colRefId, setColRefId] = useState("");
  const [colAmount, setColAmount] = useState("");
  const [colSaving, setColSaving] = useState(false);

  // Expense form with common presets + Other manual write
  const [expDate, setExpDate] = useState("");
  const [expPreset, setExpPreset] = useState<string>(EXPENSE_PRESETS[0]);
  const [expCustomDesc, setExpCustomDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expSaving, setExpSaving] = useState(false);

  // History Tab state
  const [historyMode, setHistoryMode] = useState<HistoryMode>("month");
  const [historyYear, setHistoryYear] = useState<string>("");
  const [historyMonth, setHistoryMonth] = useState<string>("");
  const [historyDate, setHistoryDate] = useState<string>("");

  // Modals
  const [historyRefId, setHistoryRefId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<{
    item: AccountEntryItem;
    countText: string;
  } | null>(null);
  const [editingCol, setEditingCol] = useState<{
    item: CashCollectionItem;
    amountText: string;
  } | null>(null);
  const [editingExp, setEditingExp] = useState<{
    item: ExpenseItem;
    amountText: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const optionsQ = useQuery({
    queryKey: ["accounts", "options"],
    queryFn: () => apiFetch<OptionsResponse>("/api/accounts/options"),
  });

  const overviewQ = useQuery({
    queryKey: ["accounts", "overview", selectedDate],
    queryFn: () => {
      const qs = selectedDate ? `?date=${encodeURIComponent(selectedDate)}` : "";
      return apiFetch<OverviewResponse>(`/api/accounts/overview${qs}`);
    },
  });

  const entriesQ = useQuery({
    queryKey: ["accounts", "entries"],
    enabled: tab === "ADD",
    queryFn: () => apiFetch<{ entries: AccountEntryItem[] }>("/api/accounts/entries"),
  });

  const collectionsQ = useQuery({
    queryKey: ["accounts", "collections"],
    enabled: tab === "COLLECTION",
    queryFn: () => apiFetch<{ collections: CashCollectionItem[] }>("/api/accounts/collections"),
  });

  const expensesQ = useQuery({
    queryKey: ["accounts", "expenses"],
    enabled: tab === "EXPENSE",
    queryFn: () => apiFetch<{ expenses: ExpenseItem[] }>("/api/accounts/expenses"),
  });

  const historyTabQ = useQuery({
    queryKey: ["accounts", "history", historyMode, historyYear, historyMonth, historyDate],
    enabled: tab === "HISTORY",
    queryFn: () => {
      const p = new URLSearchParams({ mode: historyMode });
      if (historyMode === "year" && historyYear) p.set("year", historyYear);
      if (historyMode === "month" && historyMonth) p.set("month", historyMonth);
      if (historyMode === "date" && historyDate) p.set("date", historyDate);
      return apiFetch<HistoryResponse>(`/api/accounts/history?${p.toString()}`);
    },
  });

  const refHistoryQ = useQuery({
    queryKey: ["accounts", "ref-history", historyRefId],
    enabled: Boolean(historyRefId),
    queryFn: () =>
      apiFetch<RefHistoryResponse>(`/api/accounts/references/${historyRefId}/history`),
  });

  // Sync default Asia/Dhaka date once loaded
  useEffect(() => {
    const today = optionsQ.data?.todayDhaka ?? overviewQ.data?.todayDhaka;
    if (!today) return;
    if (!selectedDate) setSelectedDate(today);
    if (!entryDate) setEntryDate(today);
    if (!colDate) setColDate(today);
    if (!expDate) setExpDate(today);
    if (!historyYear) setHistoryYear(today.slice(0, 4));
    if (!historyMonth) setHistoryMonth(today.slice(0, 7));
    if (!historyDate) setHistoryDate(today);
  }, [
    optionsQ.data?.todayDhaka,
    overviewQ.data?.todayDhaka,
    selectedDate,
    entryDate,
    colDate,
    expDate,
    historyYear,
    historyMonth,
    historyDate,
  ]);

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["accounts"] }),
      qc.invalidateQueries({ queryKey: ["hr"] }),
    ]);
  }

  const selectedMedType = useMemo(
    () => (optionsQ.data?.medicalTypes ?? []).find((m) => m.id === entryTypeId),
    [optionsQ.data?.medicalTypes, entryTypeId]
  );
  const previewEntryTotal = useMemo(() => {
    const count = Number(entryCount);
    if (!selectedMedType?.currentPrice || !Number.isFinite(count) || count <= 0) return null;
    return selectedMedType.currentPrice * count;
  }, [selectedMedType, entryCount]);

  function flash(tone: "success" | "danger", text: string) {
    setNotice({ tone, text });
  }

  // ---- Create Handlers ----
  async function handleAddEntry(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const count = Number(entryCount);
    if (!entryRefId || !entryTypeId) {
      flash("danger", "Select Reference and Medical Type.");
      return;
    }
    if (!Number.isInteger(count) || count <= 0) {
      flash("danger", "Total Passengers must be a positive whole number.");
      return;
    }
    setEntrySaving(true);
    try {
      await apiFetch("/api/accounts/entries", {
        method: "POST",
        body: JSON.stringify({
          businessDate: entryDate || undefined,
          referenceId: entryRefId,
          medicalTypeId: entryTypeId,
          passengerCount: count,
        }),
      });
      setEntryCount("1");
      await refreshAll();
      flash("success", "Saved! Totals updated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Could not save entry");
    } finally {
      setEntrySaving(false);
    }
  }

  async function handleAddCollection(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const amt = Number(colAmount);
    if (!colRefId) {
      flash("danger", "Select a Reference.");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Amount must be a positive number.");
      return;
    }
    setColSaving(true);
    try {
      await apiFetch("/api/accounts/collections", {
        method: "POST",
        body: JSON.stringify({
          paymentDate: colDate || undefined,
          referenceId: colRefId,
          amount: amt,
        }),
      });
      setColAmount("");
      await refreshAll();
      flash("success", "Cash collection saved! Cash & due updated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Could not save cash collection");
    } finally {
      setColSaving(false);
    }
  }

  async function handleAddExpense(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const finalDesc = expPreset === "OTHER" ? expCustomDesc.trim() : expPreset;
    const amt = Number(expAmount);
    if (!finalDesc) {
      flash("danger", "Enter an expense description.");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Amount must be a positive number.");
      return;
    }
    setExpSaving(true);
    try {
      await apiFetch("/api/accounts/expenses", {
        method: "POST",
        body: JSON.stringify({
          expenseDate: expDate || undefined,
          description: finalDesc,
          amount: amt,
        }),
      });
      setExpCustomDesc("");
      setExpAmount("");
      await refreshAll();
      flash("success", "Expense saved! Cash updated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Could not save expense");
    } finally {
      setExpSaving(false);
    }
  }

  // ---- Permanent Delete Handler (with Modal Confirmation) ----
  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setNotice(null);
    try {
      if (deleteTarget.kind === "ENTRY") {
        await apiFetch(`/api/accounts/entries/${deleteTarget.id}`, { method: "DELETE" });
      } else if (deleteTarget.kind === "COLLECTION") {
        await apiFetch(`/api/accounts/collections/${deleteTarget.id}`, { method: "DELETE" });
      } else {
        await apiFetch(`/api/accounts/expenses/${deleteTarget.id}`, { method: "DELETE" });
      }
      const wasHr = deleteTarget.isHrLinked;
      setDeleteTarget(null);
      await refreshAll();
      flash(
        "success",
        wasHr
          ? "Transaction deleted. Accounts recalculated and HR employee record updated."
          : "Transaction deleted and all Accounts totals recalculated."
      );
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  // ---- Edit Save Handlers ----
  async function handleSaveEntryEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    const count = Number(editingEntry.countText);
    if (!Number.isInteger(count) || count <= 0) {
      flash("danger", "Total Passengers must be a positive whole number.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/entries/${editingEntry.item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          businessDate: editingEntry.item.businessDate,
          referenceId: editingEntry.item.referenceId,
          medicalTypeId: editingEntry.item.medicalTypeId,
          passengerCount: count,
        }),
      });
      setEditingEntry(null);
      await refreshAll();
      flash("success", "Entry updated and totals recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleSaveColEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingCol) return;
    const amt = Number(editingCol.amountText);
    if (!Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Amount must be a positive number.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/collections/${editingCol.item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          paymentDate: editingCol.item.paymentDate,
          referenceId: editingCol.item.referenceId,
          amount: amt,
        }),
      });
      setEditingCol(null);
      await refreshAll();
      flash("success", "Cash collection updated and totals recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleSaveExpEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingExp) return;
    const amt = Number(editingExp.amountText);
    if (!editingExp.item.description.trim() || !Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Enter a description and positive amount.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/expenses/${editingExp.item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          expenseDate: editingExp.item.expenseDate,
          description: editingExp.item.description.trim(),
          amount: amt,
        }),
      });
      setEditingExp(null);
      await refreshAll();
      flash("success", "Expense updated and cash recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Update failed");
    }
  }

  const ov = overviewQ.data;
  const hist = historyTabQ.data;
  const refs = optionsQ.data?.references ?? [];
  const medTypes = optionsQ.data?.medicalTypes ?? [];

  const tabs: Array<{ id: AccountsTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: "OVERVIEW", label: "Overview", icon: LayoutDashboard },
    { id: "ADD", label: "Add Accounts", icon: PlusCircle },
    { id: "COLLECTION", label: "Cash Collection", icon: Banknote },
    { id: "EXPENSE", label: "Expenses", icon: Receipt },
    { id: "HISTORY", label: "History", icon: CalendarDays },
  ];

  const currentYearNum = Number((ov?.todayDhaka ?? "2026").slice(0, 4));
  const yearOptions = Array.from({ length: 6 }, (_, i) => String(currentYearNum - i));

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[24px] font-normal leading-8 tracking-tight text-ink">
          Accounts
        </h1>
        <Badge tone="neutral">
          Dhaka Date: {ov?.todayDhaka ? isoToShortDotDate(ov.todayDhaka) : "..."}
        </Badge>
      </div>

      {/* Unified 38px Responsive 5-Tab Bar */}
      <div className="grid grid-cols-2 gap-2 border-b border-subtle pb-3 sm:flex sm:flex-wrap">
        {tabs.map((t, idx) => {
          const Icon = t.icon;
          const active = tab === t.id;
          const spanLastOnMobile = idx === tabs.length - 1 ? "col-span-2 sm:col-span-1" : "";
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setNotice(null);
              }}
              className={`inline-flex h-[38px] items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors duration-100 ${spanLastOnMobile} ${
                active
                  ? "bg-accent text-accent-fg shadow-[0_1px_2px_rgba(0,65,162,0.18)]"
                  : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* ===================== 1. OVERVIEW (Clean White Cards + Semantic Accents) ===================== */}
      {tab === "OVERVIEW" && (
        <div className="space-y-5">
          {/* Date Selector Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface px-4 py-3 shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
            <span className="text-sm font-semibold text-ink">Showing Daily Overview For</span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm text-ink tabular-nums outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
              {ov && selectedDate !== ov.todayDhaka && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setSelectedDate(ov.todayDhaka)}
                >
                  Today
                </Button>
              )}
            </div>
          </div>

          {/* 3 Top Metric Cards with 4px Semantic Top Accent Bars */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* 1. Daily Passenger Collection (Medical Blue) */}
            <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
              <div className="h-1 w-full bg-accent" aria-hidden="true" />
              <div className="flex flex-1 flex-col justify-between p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold tracking-[0.01em] text-accent">
                      Daily Passenger Collection
                    </div>
                    <div className="mt-1.5 font-headline text-[30px] font-normal leading-9 tracking-tight text-accent tabular-nums">
                      {fmtMoney(ov?.daily.totalBilling ?? 0)}
                    </div>
                    <div className="mt-1 text-xs font-medium text-muted tabular-nums">
                      Total Passengers:{" "}
                      <strong className="font-semibold text-ink">
                        {ov?.daily.totalPassengers ?? 0}
                      </strong>
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface-alt text-accent">
                    <Calculator className="h-5 w-5" />
                  </div>
                </div>

                <div className="mt-4 space-y-1.5 border-t border-subtle pt-3 text-xs">
                  {(ov?.daily.passengersByType ?? []).length === 0 ? (
                    <div className="text-muted">No passenger entries today.</div>
                  ) : (
                    (ov?.daily.passengersByType ?? []).map((t) => (
                      <div
                        key={t.medicalTypeId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-subtle/60 bg-surface-alt px-3 py-1.5"
                      >
                        <span className="font-medium text-ink">{t.medicalTypeName}</span>
                        <span className="font-mono font-medium text-accent tabular-nums">
                          {t.passengers} pax &middot; {fmtMoney(t.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* 2. Today Cash Collection (Clinical Green) */}
            <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
              <div className="h-1 w-full bg-success" aria-hidden="true" />
              <div className="flex flex-1 flex-col justify-between p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold tracking-[0.01em] text-success">
                      Today Cash Collection
                    </div>
                    <div className="mt-1.5 font-headline text-[30px] font-normal leading-9 tracking-tight text-success tabular-nums">
                      {fmtMoney(ov?.daily.totalCollection ?? 0)}
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface-alt text-success">
                    <Wallet className="h-5 w-5" />
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-lg border border-subtle bg-surface-alt px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-muted">Total Cash Now</span>
                  <strong className="font-mono text-sm font-semibold text-success tabular-nums">
                    {fmtMoney(ov?.totalCashInHand ?? 0)}
                  </strong>
                </div>
              </div>
            </div>

            {/* 3. Today Expense (Clinical Red) */}
            <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
              <div className="h-1 w-full bg-danger" aria-hidden="true" />
              <div className="flex flex-1 flex-col justify-between p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold tracking-[0.01em] text-danger">
                      Today Expense
                    </div>
                    <div className="mt-1.5 font-headline text-[30px] font-normal leading-9 tracking-tight text-danger tabular-nums">
                      {fmtMoney(ov?.daily.totalExpense ?? 0)}
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface-alt text-danger">
                    <Receipt className="h-5 w-5" />
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-lg border border-subtle bg-surface-alt px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-muted">Total Ref Due</span>
                  <strong className="font-mono text-sm font-semibold text-danger tabular-nums">
                    {fmtMoney(ov?.totalReferenceDue ?? 0)}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* Reference Cards Grid */}
          <div className="space-y-3">
            <h2 className="font-headline text-[18px] font-normal leading-6 text-ink">
              References
            </h2>
            {(ov?.references ?? []).length === 0 ? (
              <Card className="text-center text-sm text-muted">
                No references added yet (add in Admin Control).
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(ov?.references ?? []).map((r) => (
                  <div
                    key={r.referenceId}
                    className="flex flex-col justify-between rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)] transition-colors duration-100 hover:border-accent/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink">{r.name}</div>
                        {r.phone && (
                          <div className="mt-0.5 font-mono text-xs text-muted tabular-nums">
                            {r.phone}
                          </div>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setHistoryRefId(r.referenceId)}
                        className="shrink-0"
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>History</span>
                      </Button>
                    </div>

                    <div className="mt-3.5 grid grid-cols-2 gap-2.5 text-center">
                      <div className="rounded-lg border border-subtle bg-surface-alt p-2.5">
                        <div className="text-xs font-medium text-muted">Today Pax</div>
                        <div className="mt-0.5 font-headline text-[20px] font-normal leading-7 text-ink tabular-nums">
                          {r.todayPassengers ?? 0}
                        </div>
                      </div>
                      <div className="rounded-lg border border-subtle bg-surface-alt p-2.5">
                        <div className="text-xs font-medium text-muted">Today Cash</div>
                        <div className="mt-1 font-mono text-sm font-semibold text-success tabular-nums">
                          {fmtMoney(r.todayCollection ?? 0)}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`mt-3 flex items-center justify-between rounded-lg border px-3.5 py-2.5 ${
                        r.due > 0
                          ? "border-danger/30 bg-danger-soft text-danger-soft-fg"
                          : "border-success/30 bg-success-soft text-success-soft-fg"
                      }`}
                    >
                      <span className="text-xs font-semibold tracking-[0.01em]">Total Due</span>
                      <strong className="font-mono text-sm font-bold tabular-nums">
                        {fmtMoney(r.due)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== 2. ADD ACCOUNTS ===================== */}
      {tab === "ADD" && (
        <div className="space-y-4">
          {canManage && (
            <Card>
              <form onSubmit={handleAddEntry} className="grid gap-3 md:grid-cols-5 md:items-end">
                <Input
                  label="Date"
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  required
                />
                <Select
                  label="Reference"
                  value={entryRefId}
                  onChange={(e) => setEntryRefId(e.target.value)}
                  required
                >
                  <option value="">-- Select --</option>
                  {refs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
                <Select
                  label="Medical Type"
                  value={entryTypeId}
                  onChange={(e) => setEntryTypeId(e.target.value)}
                  required
                >
                  <option value="">-- Select --</option>
                  {medTypes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.currentPrice !== null ? fmtMoney(m.currentPrice) : "No price"})
                    </option>
                  ))}
                </Select>
                <Input
                  label="Total Passengers"
                  type="text"
                  inputMode="numeric"
                  value={entryCount}
                  onChange={(e) => setEntryCount(sanitizeWholePositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder="e.g. 5"
                  className="font-mono font-medium tabular-nums"
                  required
                />
                <Button type="submit" disabled={entrySaving} className="w-full">
                  {entrySaving
                    ? "Saving..."
                    : previewEntryTotal !== null
                      ? `Save (${fmtMoney(previewEntryTotal)})`
                      : "Save"}
                </Button>
              </form>
            </Card>
          )}

          <Card title="Account Entries" noPadding className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-subtle bg-surface-alt">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Date
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Reference
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Medical Type
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Passengers
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Amount
                    </th>
                    {canManage && (
                      <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                        Action
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70 text-sm">
                  {(entriesQ.data?.entries ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                        No entries yet.
                      </td>
                    </tr>
                  )}
                  {(entriesQ.data?.entries ?? []).map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors duration-100 hover:bg-surface-alt/70"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                        {isoToShortDotDate(row.businessDate)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{row.referenceName}</td>
                      <td className="px-4 py-3 text-ink">{row.medicalTypeName}</td>
                      <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-ink tabular-nums">
                        {row.passengerCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-accent tabular-nums">
                        {fmtMoney(row.totalAmount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label="Edit entry"
                              onClick={() =>
                                setEditingEntry({
                                  item: { ...row },
                                  countText: String(row.passengerCount),
                                })
                              }
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              aria-label="Delete entry"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "ENTRY",
                                  id: row.id,
                                  date: row.businessDate,
                                  title: `${row.referenceName} — ${row.medicalTypeName}`,
                                  subtitle: `${row.passengerCount} passenger(s)`,
                                  amount: row.totalAmount,
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Transaction Cards (< md) */}
          <div className="space-y-3 md:hidden">
            {(entriesQ.data?.entries ?? []).length === 0 && (
              <Card className="text-center text-sm text-muted">No entries yet.</Card>
            )}
            {(entriesQ.data?.entries ?? []).map((row) => (
              <div
                key={row.id}
                className="space-y-2.5 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-ink">
                      {row.referenceName}
                    </div>
                    <div className="text-xs text-muted">
                      {row.medicalTypeName} &middot; {row.passengerCount} pax
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-sm font-semibold text-accent tabular-nums">
                      {fmtMoney(row.totalAmount)}
                    </div>
                    <div className="font-mono text-xs text-muted tabular-nums">
                      {isoToShortDotDate(row.businessDate)}
                    </div>
                  </div>
                </div>
                {canManage && (
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setEditingEntry({
                          item: { ...row },
                          countText: String(row.passengerCount),
                        })
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "ENTRY",
                          id: row.id,
                          date: row.businessDate,
                          title: `${row.referenceName} — ${row.medicalTypeName}`,
                          subtitle: `${row.passengerCount} passenger(s)`,
                          amount: row.totalAmount,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================== 3. CASH COLLECTION ===================== */}
      {tab === "COLLECTION" && (
        <div className="space-y-4">
          {canManage && (
            <Card>
              <form
                onSubmit={handleAddCollection}
                className="grid gap-3 md:grid-cols-4 md:items-end"
              >
                <Input
                  label="Date"
                  type="date"
                  value={colDate}
                  onChange={(e) => setColDate(e.target.value)}
                  required
                />
                <Select
                  label="Reference"
                  value={colRefId}
                  onChange={(e) => setColRefId(e.target.value)}
                  required
                >
                  <option value="">-- Select --</option>
                  {refs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} (Due: {fmtMoney(r.currentDue)})
                    </option>
                  ))}
                </Select>
                <Input
                  label="Cash Amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 5000"
                  value={colAmount}
                  onChange={(e) => setColAmount(sanitizeDecimalPositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  className="font-mono font-medium tabular-nums"
                  required
                />
                <Button
                  type="submit"
                  variant="success"
                  disabled={colSaving}
                  className="w-full"
                >
                  {colSaving ? "Saving..." : "Save Cash"}
                </Button>
              </form>
            </Card>
          )}

          <Card title="Cash Collection History" noPadding className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-subtle bg-surface-alt">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Date
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Reference
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Amount
                    </th>
                    {canManage && (
                      <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                        Action
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70 text-sm">
                  {(collectionsQ.data?.collections ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted">
                        No cash collections yet.
                      </td>
                    </tr>
                  )}
                  {(collectionsQ.data?.collections ?? []).map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors duration-100 hover:bg-surface-alt/70"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                        {isoToShortDotDate(row.paymentDate)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{row.referenceName}</td>
                      <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-success tabular-nums">
                        {fmtMoney(row.amount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label="Edit collection"
                              onClick={() =>
                                setEditingCol({
                                  item: { ...row },
                                  amountText: String(row.amount),
                                })
                              }
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              aria-label="Delete collection"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "COLLECTION",
                                  id: row.id,
                                  date: row.paymentDate,
                                  title: `Cash Collection — ${row.referenceName}`,
                                  subtitle: "Cash received from reference",
                                  amount: row.amount,
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="space-y-3 md:hidden">
            {(collectionsQ.data?.collections ?? []).length === 0 && (
              <Card className="text-center text-sm text-muted">No cash collections yet.</Card>
            )}
            {(collectionsQ.data?.collections ?? []).map((row) => (
              <div
                key={row.id}
                className="space-y-2.5 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="truncate text-sm font-semibold text-ink">{row.referenceName}</div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-sm font-semibold text-success tabular-nums">
                      {fmtMoney(row.amount)}
                    </div>
                    <div className="font-mono text-xs text-muted tabular-nums">
                      {isoToShortDotDate(row.paymentDate)}
                    </div>
                  </div>
                </div>
                {canManage && (
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setEditingCol({
                          item: { ...row },
                          amountText: String(row.amount),
                        })
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "COLLECTION",
                          id: row.id,
                          date: row.paymentDate,
                          title: `Cash Collection — ${row.referenceName}`,
                          subtitle: "Cash received from reference",
                          amount: row.amount,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================== 4. EXPENSES (Presets + Other) ===================== */}
      {tab === "EXPENSE" && (
        <div className="space-y-4">
          {canManage && (
            <Card>
              <form
                onSubmit={handleAddExpense}
                className="grid gap-3 md:grid-cols-4 md:items-end"
              >
                <Input
                  label="Date"
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  required
                />
                <Select
                  label="Expense Type"
                  value={expPreset}
                  onChange={(e) => setExpPreset(e.target.value)}
                >
                  {EXPENSE_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                  <option value="OTHER">Other (Write Manually)</option>
                </Select>
                <Input
                  label="Amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 500"
                  value={expAmount}
                  onChange={(e) => setExpAmount(sanitizeDecimalPositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  className="font-mono font-medium tabular-nums"
                  required
                />
                <Button
                  type="submit"
                  variant="danger"
                  disabled={expSaving}
                  className="w-full"
                >
                  {expSaving ? "Saving..." : "Save Expense"}
                </Button>

                {expPreset === "OTHER" && (
                  <div className="md:col-span-4">
                    <Input
                      label="Custom Expense Description *"
                      placeholder="Write expense reason..."
                      value={expCustomDesc}
                      onChange={(e) => setExpCustomDesc(e.target.value)}
                      required
                    />
                  </div>
                )}
              </form>
            </Card>
          )}

          <Card title="Expense History" noPadding className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-subtle bg-surface-alt">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Date
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Description
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Amount
                    </th>
                    {canManage && (
                      <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                        Action
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70 text-sm">
                  {(expensesQ.data?.expenses ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted">
                        No expenses yet.
                      </td>
                    </tr>
                  )}
                  {(expensesQ.data?.expenses ?? []).map((row) => {
                    const isHr = row.sourceType !== "MANUAL";
                    return (
                      <tr
                        key={row.id}
                        className="transition-colors duration-100 hover:bg-surface-alt/70"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                          {isoToShortDotDate(row.expenseDate)}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          <span>{row.description}</span>
                          {isHr && (
                            <span className="ml-2 inline-block align-middle">
                              <Badge tone="neutral">
                                {row.sourceType === "HR_ADVANCE" ? "HR Advance" : "HR Salary"}
                              </Badge>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-danger tabular-nums">
                          {fmtMoney(row.amount)}
                        </td>
                        {canManage && (
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                title={isHr ? "Edit on HR page" : "Edit expense"}
                                onClick={() =>
                                  isHr
                                    ? navigate("/hr")
                                    : setEditingExp({
                                        item: { ...row },
                                        amountText: String(row.amount),
                                      })
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "EXPENSE",
                                    id: row.id,
                                    date: row.expenseDate,
                                    title: row.description,
                                    subtitle: isHr
                                      ? row.sourceType === "HR_ADVANCE"
                                        ? "HR Advance expense"
                                        : "HR Salary expense"
                                      : "Manual expense",
                                    amount: row.amount,
                                    isHrLinked: isHr,
                                  })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="space-y-3 md:hidden">
            {(expensesQ.data?.expenses ?? []).length === 0 && (
              <Card className="text-center text-sm text-muted">No expenses yet.</Card>
            )}
            {(expensesQ.data?.expenses ?? []).map((row) => {
              const isHr = row.sourceType !== "MANUAL";
              return (
                <div
                  key={row.id}
                  className="space-y-2.5 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">{row.description}</div>
                      {isHr && (
                        <div className="mt-1">
                          <Badge tone="neutral">
                            {row.sourceType === "HR_ADVANCE" ? "HR Advance" : "HR Salary"}
                          </Badge>
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm font-semibold text-danger tabular-nums">
                        {fmtMoney(row.amount)}
                      </div>
                      <div className="font-mono text-xs text-muted tabular-nums">
                        {isoToShortDotDate(row.expenseDate)}
                      </div>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          isHr
                            ? navigate("/hr")
                            : setEditingExp({
                                item: { ...row },
                                amountText: String(row.amount),
                              })
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          setDeleteTarget({
                            kind: "EXPENSE",
                            id: row.id,
                            date: row.expenseDate,
                            title: row.description,
                            subtitle: isHr ? "HR-linked expense" : "Manual expense",
                            amount: row.amount,
                            isHrLinked: isHr,
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== 5. HISTORY (Year / Month / Date + Profit) ===================== */}
      {tab === "HISTORY" && (
        <div className="space-y-5">
          {/* Live All-Time Summary Strip */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
              <div className="h-1 w-full bg-accent" aria-hidden="true" />
              <div className="p-4">
                <div className="text-xs font-semibold tracking-[0.01em] text-accent">
                  Total Passengers
                </div>
                <div className="mt-1 font-headline text-[28px] font-normal leading-8 text-accent tabular-nums">
                  {hist?.overall.totalPassengers ?? 0}
                </div>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
              <div className="h-1 w-full bg-danger" aria-hidden="true" />
              <div className="p-4">
                <div className="text-xs font-semibold tracking-[0.01em] text-danger">Total Due</div>
                <div className="mt-1 font-headline text-[28px] font-normal leading-8 text-danger tabular-nums">
                  {fmtMoney(hist?.overall.totalDue ?? 0)}
                </div>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
              <div className="h-1 w-full bg-success" aria-hidden="true" />
              <div className="p-4">
                <div className="text-xs font-semibold tracking-[0.01em] text-success">
                  Total Cash Now
                </div>
                <div className="mt-1 font-headline text-[28px] font-normal leading-8 text-success tabular-nums">
                  {fmtMoney(hist?.overall.totalCashInHand ?? 0)}
                </div>
              </div>
            </div>
          </div>

          {/* Unified 38px Mode Selector: Year / Month / Date */}
          <div className="rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(["year", "month", "date"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setHistoryMode(m)}
                    className={`inline-flex h-[38px] items-center justify-center rounded-lg px-4 text-sm font-semibold capitalize transition-colors duration-100 ${
                      historyMode === m
                        ? "bg-accent text-accent-fg shadow-[0_1px_2px_rgba(0,65,162,0.18)]"
                        : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {historyMode === "year" && (
                  <select
                    value={historyYear}
                    onChange={(e) => setHistoryYear(e.target.value)}
                    className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm font-medium text-ink tabular-nums outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                )}
                {historyMode === "month" && (
                  <input
                    type="month"
                    value={historyMonth}
                    onChange={(e) => setHistoryMonth(e.target.value)}
                    className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm font-medium text-ink tabular-nums outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20"
                  />
                )}
                {historyMode === "date" && (
                  <input
                    type="date"
                    value={historyDate}
                    onChange={(e) => setHistoryDate(e.target.value)}
                    className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm font-medium text-ink tabular-nums outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20"
                  />
                )}
              </div>
            </div>
          </div>

          {hist && (
            <>
              {/* Period KPIs + Profit */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
                  <div className="h-1 w-full bg-[#0B57D0]" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-semibold text-muted">
                      Passengers ({hist.label})
                    </div>
                    <div className="mt-1 font-headline text-[24px] font-normal leading-8 text-ink tabular-nums">
                      {hist.period.totalPassengers}
                    </div>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
                  <div className="h-1 w-full bg-accent" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-semibold text-accent">Expected Bill</div>
                    <div className="mt-1 font-headline text-[24px] font-normal leading-8 text-accent tabular-nums">
                      {fmtMoney(hist.period.totalBilling)}
                    </div>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
                  <div className="h-1 w-full bg-success" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-semibold text-success">Cash Collected</div>
                    <div className="mt-1 font-headline text-[24px] font-normal leading-8 text-success tabular-nums">
                      {fmtMoney(hist.period.totalCollection)}
                    </div>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
                  <div className="h-1 w-full bg-danger" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-semibold text-danger">Expense</div>
                    <div className="mt-1 font-headline text-[24px] font-normal leading-8 text-danger tabular-nums">
                      {fmtMoney(hist.period.totalExpense)}
                    </div>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(25,27,35,0.04)]">
                  <div className="h-1 w-full bg-teal" aria-hidden="true" />
                  <div className="p-4">
                    <div className="flex items-center gap-1 text-xs font-semibold text-teal">
                      <TrendingUp className="h-3.5 w-3.5" />
                      <span>Profit (Cash)</span>
                    </div>
                    <div
                      className={`mt-1 font-headline text-[24px] font-normal leading-8 tabular-nums ${
                        hist.period.profit >= 0 ? "text-teal" : "text-danger"
                      }`}
                    >
                      {fmtMoney(hist.period.profit)}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted tabular-nums">
                      Expected: {fmtMoney(hist.period.expectedProfit)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Period Reference Summary */}
              <Card title={`Reference Details (${hist.label})`} noPadding>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="border-b border-subtle bg-surface-alt">
                      <tr>
                        <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                          Reference
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                          Pax
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                          Bill
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                          Collected
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                          Current Due
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle/70 text-sm">
                      {hist.references.map((r) => (
                        <tr
                          key={r.referenceId}
                          className="transition-colors duration-100 hover:bg-surface-alt/70"
                        >
                          <td className="px-4 py-3 font-medium text-ink">{r.name}</td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-ink tabular-nums">
                            {r.passengers}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] text-accent tabular-nums">
                            {fmtMoney(r.billing)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] text-success tabular-nums">
                            {fmtMoney(r.collection)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono text-[13px] font-bold tabular-nums ${
                              r.currentDue > 0 ? "text-danger" : "text-success"
                            }`}
                          >
                            {fmtMoney(r.currentDue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Period Expenses List */}
              <Card title={`Expenses (${hist.label})`} noPadding>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="border-b border-subtle bg-surface-alt">
                      <tr>
                        <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                          Date
                        </th>
                        <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                          Description
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                          Amount
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle/70 text-sm">
                      {hist.expenses.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-8 text-center text-sm text-muted">
                            No expenses recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        hist.expenses.map((ex) => (
                          <tr
                            key={ex.id}
                            className="transition-colors duration-100 hover:bg-surface-alt/70"
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                              {isoToShortDotDate(ex.expenseDate)}
                            </td>
                            <td className="px-4 py-3 font-medium text-ink">{ex.description}</td>
                            <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-danger tabular-nums">
                              {fmtMoney(ex.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ===================== Permanent Delete Confirmation Modal ===================== */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Transaction Permanently?"
        onClose={() => !deleting && setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger-soft-fg">
              <div className="font-semibold">{deleteTarget.title}</div>
              <div className="mt-1 text-xs opacity-90">
                {isoToShortDotDate(deleteTarget.date)} &middot; {deleteTarget.subtitle}
              </div>
              <div className="mt-2 font-mono text-base font-bold tabular-nums">
                {fmtMoney(deleteTarget.amount)}
              </div>
            </div>
            <p className="text-xs text-muted">
              {deleteTarget.isHrLinked
                ? "Deleting this HR-linked expense will permanently remove it, recalculate all Accounts totals, and revert the linked salary/advance inside the HR module."
                : "This transaction will be permanently deleted and all Accounts totals (Cash, Due, Overview, and History) will recalculate immediately."}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
              >
                <Trash2 className="h-4 w-4" />
                <span>{deleting ? "Deleting..." : "Delete Permanently"}</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== Reference History Modal ===================== */}
      <Modal
        open={Boolean(historyRefId)}
        title={`History: ${refHistoryQ.data?.reference.name ?? "..."}`}
        onClose={() => setHistoryRefId(null)}
      >
        {refHistoryQ.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
              <div className="rounded-lg border border-subtle bg-surface-alt p-2.5">
                <div className="text-muted">Total Bill</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                  {fmtMoney(refHistoryQ.data.summary.totalBill)}
                </div>
              </div>
              <div className="rounded-lg border border-subtle bg-surface-alt p-2.5">
                <div className="text-muted">Total Paid</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-success tabular-nums">
                  {fmtMoney(refHistoryQ.data.summary.totalPaid)}
                </div>
              </div>
              <div className="rounded-lg border border-danger/25 bg-danger-soft p-2.5 text-danger-soft-fg">
                <div>Due</div>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                  {fmtMoney(refHistoryQ.data.summary.due)}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold tracking-[0.01em] text-muted">
                Cash Collections
              </div>
              {refHistoryQ.data.collections.length === 0 ? (
                <div className="text-xs text-muted">No collections recorded.</div>
              ) : (
                <div className="max-h-40 divide-y divide-subtle/70 overflow-y-auto rounded-lg border border-subtle text-xs">
                  {refHistoryQ.data.collections.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2">
                      <span className="font-mono text-muted tabular-nums">
                        {isoToShortDotDate(c.paymentDate)}
                      </span>
                      <span className="font-mono font-semibold text-success tabular-nums">
                        {fmtMoney(c.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold tracking-[0.01em] text-muted">
                Account Entries
              </div>
              {refHistoryQ.data.entries.length === 0 ? (
                <div className="text-xs text-muted">No entries recorded.</div>
              ) : (
                <div className="max-h-40 divide-y divide-subtle/70 overflow-y-auto rounded-lg border border-subtle text-xs">
                  {refHistoryQ.data.entries.map((en) => (
                    <div key={en.id} className="flex items-center justify-between px-3 py-2">
                      <span className="text-ink">
                        <span className="font-mono text-muted tabular-nums">
                          {isoToShortDotDate(en.businessDate)}
                        </span>{" "}
                        &middot; {en.medicalTypeName} ({en.passengerCount} pax)
                      </span>
                      <span className="font-mono font-semibold text-accent tabular-nums">
                        {fmtMoney(en.totalAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== Edit Entry Modal ===================== */}
      <Modal
        open={Boolean(editingEntry)}
        title="Edit Account Entry"
        onClose={() => setEditingEntry(null)}
      >
        {editingEntry && (
          <form onSubmit={handleSaveEntryEdit} className="space-y-3.5">
            <Input
              label="Date"
              type="date"
              value={editingEntry.item.businessDate}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  item: { ...editingEntry.item, businessDate: e.target.value },
                })
              }
              required
            />
            <Select
              label="Reference"
              value={editingEntry.item.referenceId}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  item: { ...editingEntry.item, referenceId: e.target.value },
                })
              }
              required
            >
              {refs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Select
              label="Medical Type"
              value={editingEntry.item.medicalTypeId}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  item: { ...editingEntry.item, medicalTypeId: e.target.value },
                })
              }
              required
            >
              {medTypes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
            <Input
              label="Total Passengers"
              type="text"
              inputMode="numeric"
              value={editingEntry.countText}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  countText: sanitizeWholePositive(e.target.value),
                })
              }
              onWheel={(e) => e.currentTarget.blur()}
              className="font-mono font-medium tabular-nums"
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingEntry(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ===================== Edit Cash Collection Modal ===================== */}
      <Modal
        open={Boolean(editingCol)}
        title="Edit Cash Collection"
        onClose={() => setEditingCol(null)}
      >
        {editingCol && (
          <form onSubmit={handleSaveColEdit} className="space-y-3.5">
            <Input
              label="Date"
              type="date"
              value={editingCol.item.paymentDate}
              onChange={(e) =>
                setEditingCol({
                  ...editingCol,
                  item: { ...editingCol.item, paymentDate: e.target.value },
                })
              }
              required
            />
            <Select
              label="Reference"
              value={editingCol.item.referenceId}
              onChange={(e) =>
                setEditingCol({
                  ...editingCol,
                  item: { ...editingCol.item, referenceId: e.target.value },
                })
              }
              required
            >
              {refs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Input
              label="Cash Amount"
              type="text"
              inputMode="decimal"
              value={editingCol.amountText}
              onChange={(e) =>
                setEditingCol({
                  ...editingCol,
                  amountText: sanitizeDecimalPositive(e.target.value),
                })
              }
              onWheel={(e) => e.currentTarget.blur()}
              className="font-mono font-medium tabular-nums"
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingCol(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ===================== Edit Expense Modal ===================== */}
      <Modal
        open={Boolean(editingExp)}
        title="Edit Expense"
        onClose={() => setEditingExp(null)}
      >
        {editingExp && (
          <form onSubmit={handleSaveExpEdit} className="space-y-3.5">
            <Input
              label="Date"
              type="date"
              value={editingExp.item.expenseDate}
              onChange={(e) =>
                setEditingExp({
                  ...editingExp,
                  item: { ...editingExp.item, expenseDate: e.target.value },
                })
              }
              required
            />
            <Input
              label="Description"
              value={editingExp.item.description}
              onChange={(e) =>
                setEditingExp({
                  ...editingExp,
                  item: { ...editingExp.item, description: e.target.value },
                })
              }
              required
            />
            <Input
              label="Amount"
              type="text"
              inputMode="decimal"
              value={editingExp.amountText}
              onChange={(e) =>
                setEditingExp({
                  ...editingExp,
                  amountText: sanitizeDecimalPositive(e.target.value),
                })
              }
              onWheel={(e) => e.currentTarget.blur()}
              className="font-mono font-medium tabular-nums"
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingExp(null)}>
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
